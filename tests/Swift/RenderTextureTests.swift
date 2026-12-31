import Foundation
import MotionCore
import MotionRender
import MotionRuntime
import MotionSwiftUI
import Testing

// One camera, an intermediate pass and a display. An asymmetric feed detects flipped UVs.
// The same renderer is reused while seeking so a stale render target cannot pass.
private let fixture = """
  import React from 'react';
  import {AbsoluteFill, Composition, registerRoot, useCurrentFrame} from 'remotion';
  import {ThreeCanvas, RenderTexture} from '@remotion/three';
  const camera = {position: [0, 0, 1] as [number, number, number], fov: 90};
  const Scene = () => {
    const frame = useCurrentFrame();
    const uniforms = {uFeed: {value:'relay'}, uCrop: {value:[0,0,1,1]}, uPower: {value:frame === 2 ? 0.25 : 1}};
    return <AbsoluteFill><ThreeCanvas width={32} height={32} flat camera={camera}>
      <RenderTexture name="shot" width={16} height={16} camera={camera}>
        <color attach="background" args={['#0000ff']}/>
        <mesh position={[0,0.5,0]}><planeGeometry args={[2,1]}/>
          <meshBasicMaterial color={frame === 1 ? '#00ff00' : '#ff0000'}/>
        </mesh>
      </RenderTexture>
      <RenderTexture name="relay" width={32} height={32} camera={camera}>
        <mesh><planeGeometry args={[2,2]}/><meshBasicMaterial map="shot"/></mesh>
      </RenderTexture>
      <mesh><planeGeometry args={[2,2]}/>MATERIAL</mesh>
    </ThreeCanvas></AbsoluteFill>;
  };
  registerRoot(() => <Composition id="Display" component={Scene} width={32} height={32} fps={30} durationInFrames={3}/>);
  """

private let monitor = """
  <meshStandardMaterial color="black" roughness={0.09} emissiveShader={{uniforms, fragmentShader: \u{60}
    uniform sampler2D uFeed; uniform vec4 uCrop; uniform float uPower;
    void main() {
      totalEmissiveRadiance = min(texture2D(uFeed, uCrop.xy + vAt * uCrop.zw).rgb, vec3(30.0)) * uPower;
    }\u{60}}}/>
  """

@MainActor
private func scenes(_ material: String) async throws -> [Scene3D] {
  let player = MotionPlayer(configuration: .init(scale: 1))
  let source = fixture.replacingOccurrences(of: "MATERIAL", with: material)
  await player.load(.files(["index.tsx": source], entry: "index.tsx"))
  let bundle = try #require(player.bundle)
  let composition = try #require(player.composition)
  let runtime = try Runtime(bundle: bundle)
  return try [0, 1, 2, 0].map { frame in
    let root = try runtime.frame(composition: composition, number: frame)
    return try #require(root.children.first?.children.first?.scene)
  }
}

private func rgb(_ image: Scene3DImage, row: Int) -> [UInt8] {
  let offset = (row * image.width + 16) * 4
  return Array(image.pixels[offset..<(offset + 3)])
}

@Test @MainActor
func renderTextureLiveMonitorAndSeeking() async throws {
  let frames = try await scenes(monitor)
  #expect(frames[0].textures?.map(\.name) == ["shot", "relay"])
  let renderer = try SceneRenderer3D()
  let images = try frames.map { try renderer.render($0, devicePixelRatio: 1) }
  #expect(rgb(images[0], row: 6) == [255, 0, 0])
  #expect(rgb(images[0], row: 25) == [0, 0, 255])
  #expect(rgb(images[1], row: 6) == [0, 255, 0])
  #expect(rgb(images[2], row: 6) == [137, 0, 0])
  #expect(images[0].pixels == images[3].pixels)
}

@Test @MainActor
func renderTextureShaderMaterialAndEmissiveMap() async throws {
  let shader = """
    <shaderMaterial uniforms={uniforms}
      vertexShader="varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }"
      fragmentShader={\u{60}
        precision highp float;
        varying vec2 vUv; uniform sampler2D uFeed; uniform float uPower;
        void main(){
          vec3 c = texture2D(uFeed, vUv).bgr;
          gl_FragColor = vec4(c * uPower, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }\u{60}}/>
    """
  let renderer = try SceneRenderer3D()
  let frames = try await scenes(shader)
  let image = try renderer.render(frames[2], devicePixelRatio: 1)
  #expect(rgb(image, row: 6) == [0, 0, 137])
  #expect(rgb(image, row: 25) == [137, 0, 0])
  let mapped = try await scenes(#"<meshPhongMaterial emissive="white" emissiveMap="relay"/>"#)
  let lit = try renderer.render(mapped[0], devicePixelRatio: 1)
  #expect(rgb(lit, row: 6) == [255, 0, 0])
}

@Test @MainActor
func renderTextureRejectsInvalidPassesAndShaders() async throws {
  var scene = try await scenes(monitor)[0]
  let passes = try #require(scene.textures)
  scene.textures = [passes[1], passes[0]]
  #expect(throws: MotionError.self) { try scene.validate() }
  scene.textures = passes + passes
  #expect(throws: MotionError.self) { try scene.validate() }
  let renderer = try SceneRenderer3D()
  for fragment in [
    "void main(){while(true){} gl_FragColor=vec4(1.0);}",
    "void main(){gl_FragColor=vec4(1.0); } #include <metal_stdlib>",
    "uniform vec3 uPower; void main(){gl_FragColor=vec4(uPower,1.0);}",
    "uniform sampler2D missing; void main(){gl_FragColor=texture2D(missing,vec2(0.5));}"
  ] {
    let invalid = try await scenes("<shaderMaterial uniforms={uniforms} fragmentShader=\"\(fragment)\"/>")
    #expect(throws: MotionError.self) { try renderer.render(invalid[0], devicePixelRatio: 1) }
  }
}
