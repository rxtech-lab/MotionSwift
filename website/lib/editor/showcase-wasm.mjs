import {Matrix3, Matrix4, PerspectiveCamera, Quaternion, Vector3} from 'three';
import {makeGeometry} from './showcase-geometry.mjs';

const materials = {basic:0, lambert:1, phong:2, standard:3, physical:3};
const lights = {directional:0, hemisphere:1, point:2, spot:3};
const black = [0,0,0];
const frameWords = 17;
const lightWords = 17;
const objectWords = 41;
const objectFlags = 39;
const srgb = linear => 255 * (linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1/2.4) - 0.055);

export async function openShowcaseWasm({width,height,binary}) {
  const response = await fetch(binary);
  if (!response.ok) throw Error(`Could not load the WASM renderer (${response.status})`);
  const {instance:{exports:wasm}} = await WebAssembly.instantiate(await response.arrayBuffer());
  const handle = wasm.ms_surface(width,height);
  if (!handle) throw Error('Unsupported preview dimensions');

  const geometryIds = new Map();
  const camera = new PerspectiveCamera();
  const normal = new Matrix3();
  const position = new Vector3();
  const scale = new Vector3();
  const rotation = new Quaternion();
  const scratch = new Matrix4();
  const identity = new Matrix4();

  function geometryId(description) {
    const key = JSON.stringify(description);
    if (geometryIds.has(key)) return geometryIds.get(key);
    const geometry = makeGeometry(description);
    const {array:positions,count} = geometry.getAttribute('position');
    const {array:normals} = geometry.getAttribute('normal');
    const indices = geometry.getIndex()?.array;
    const id = wasm.ms_3d_geometry(handle,count,indices?.length ?? 0);
    if (id < 0) throw Error('Unsupported mesh size');
    const vertices = new Float32Array(wasm.memory.buffer,wasm.ms_3d_vertices(handle,id),count*6);
    for (let index=0;index<count;index++) {
      const from = index*3;
      vertices.set(positions.subarray(from,from+3),index*6);
      vertices.set(normals.subarray(from,from+3),index*6+3);
    }
    if (indices) new Uint32Array(wasm.memory.buffer,wasm.ms_3d_indices(handle,id),indices.length).set(indices);
    geometry.dispose();
    geometryIds.set(key,id);
    return id;
  }

  function prepareScene(scene) {
    const {camera:view,objects} = scene;
    Object.assign(camera, {fov:view.fov,near:view.near,far:view.far,zoom:view.zoom,aspect:view.aspect ?? width/height});
    camera.position.fromArray(view.position);
    camera.quaternion.fromArray(view.quaternion);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const inverse = camera.matrixWorldInverse;
    const frameLights = [];
    const meshes = [];
    const ambient = [0,0,0];

    function visit(node,parent) {
      if (!node.visible) return;
      scratch.compose(position.fromArray(node.position),rotation.fromArray(node.quaternion),scale.fromArray(node.scale));
      const world = new Matrix4().multiplyMatrices(parent,scratch);
      const modelView = new Matrix4().multiplyMatrices(inverse,world);
      if (node.geometry && node.material?.visible) meshes.push({node,modelView,depth:modelView.elements[14]});
      if (node.light) {
        const light = node.light;
        const color = light.color.map(value => value*light.intensity);
        if (node.kind === 'ambient') color.forEach((value,index) => {ambient[index] += value;});
        else {
          const direction = position.setFromMatrixPosition(world).transformDirection(inverse).toArray();
          const at = position.setFromMatrixPosition(modelView).toArray();
          frameLights.push(lights[node.kind],...direction,...at,...color,
            ...light.groundColor.map(value => value*light.intensity),light.distance,light.decay,
            Math.cos(light.angle),Math.cos(light.angle*(1-light.penumbra)));
        }
      }
      for (const child of node.children) visit(child,world);
    }
    for (const object of objects) visit(object,identity);
    return {ambient,frameLights,meshes};
  }

  // The dedicated worker owns this surface for its entire lifetime.
  return function render(serialized) {
    const scene = JSON.parse(serialized);
    const {ambient,frameLights,meshes} = prepareScene(scene);
    const [r,g,b] = (scene.background ?? black).map(value => Math.round(srgb(value)));
    const pointer = wasm.ms_3d_begin(handle,(r<<16) | (g<<8) | b,frameLights.length/lightWords);
    if (!pointer) throw Error('Unsupported scene lighting');
    const p = camera.projectionMatrix.elements;
    const fog = scene.fog;
    // Projection, camera planes, ambient light, fog, tone mapping, and 17 floats per light.
    new Float32Array(wasm.memory.buffer,pointer,frameWords+frameLights.length).set([
      p[0],p[5],p[8],p[9],camera.near,camera.far,...ambient,...(fog?.color ?? black).map(srgb),
      fog?.near ?? 0,fog?.far ?? 0,fog?.density ?? 0,fog ? (fog.type === 'exp2' ? 2 : 1) : 0,Number(!scene.flat), ...frameLights,
    ]);

    const opaque = meshes.filter(({node}) => !node.material.transparent);
    const transparent = meshes.filter(({node}) => node.material.transparent);
    opaque.sort((a,b) => a.node.renderOrder-b.node.renderOrder || b.depth-a.depth);
    transparent.sort((a,b) => a.node.renderOrder-b.node.renderOrder || a.depth-b.depth);
    for (const {node,modelView} of [...opaque,...transparent]) {
      const geometry = geometryId(node.geometry);
      const material = node.material;
      const flags = (material.flatShading ? 4 : 0) | (material.depthTest ? 8 : 0) | (material.depthWrite ? 16 : 0) |
        (material.toneMapped ? 32 : 0) | (material.fog ? 64 : 0);
      const data = new Float32Array(wasm.memory.buffer,wasm.ms_3d_object(handle),objectWords);
      data.set([
        ...modelView.elements,...normal.getNormalMatrix(modelView).elements,...material.color,
        ...material.emissive.map(value => value*material.emissiveIntensity),...material.specular,
        material.transparent ? material.opacity : 1,material.roughness,material.metalness,material.shininess,
        material.ior,flags|material.side,materials[material.type],
      ]);
      if (material.transparent && material.side === 2) {
        // Draw glass back faces first so front faces blend over them and keep depth testing.
        data[objectFlags] = flags|1;
        wasm.ms_3d_draw(handle,geometry);
        // Drawing can grow WASM memory while transforming vertices.
        new Float32Array(wasm.memory.buffer,wasm.ms_3d_object(handle),objectWords)[objectFlags] = flags;
      }
      wasm.ms_3d_draw(handle,geometry);
    }
    return new Uint8ClampedArray(wasm.memory.buffer,wasm.ms_pixels(handle),width*height*4);
  };
}
