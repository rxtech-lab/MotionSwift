import {RenderTexture, ThreeCanvas} from '@remotion/three';

export const Display = () => {
  const uniforms = {feed: {value: 'camera'}};
  return <ThreeCanvas width={128} height={72}>
    <RenderTexture name="camera" width={64} height={36} camera={{position: [0, 0, 2]}}>
      <color attach="background" args={['red']} />
    </RenderTexture>
    <mesh>
      <planeGeometry />
      <meshBasicMaterial map="camera" />
    </mesh>
    <mesh>
      <planeGeometry />
      <meshStandardMaterial emissiveShader={{uniforms, fragmentShader:
        'uniform sampler2D feed; void main(){totalEmissiveRadiance=texture2D(feed,vAt).rgb;}'}} />
    </mesh>
    <mesh>
      <planeGeometry />
      <shaderMaterial uniforms={uniforms} fragmentShader={
        'varying vec2 vUv; uniform sampler2D feed; void main(){gl_FragColor=texture2D(feed,vUv);}'} />
    </mesh>
  </ThreeCanvas>;
};
