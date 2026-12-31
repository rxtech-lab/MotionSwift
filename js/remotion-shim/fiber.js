// React Three Fiber subset and @remotion/three's <ThreeCanvas>. R3F intrinsic elements (<mesh>,
// <boxGeometry>, <meshStandardMaterial>, lights…) are committed as ordinary host nodes; the canvas
// serializes them into one scene description that the native Metal renderer draws. Defaults and
// math follow three.js r187 + R3F 8 (ACES filmic tone mapping, sRGB output, color management).
'use strict';
const React = require('react');
const THREE = require('./three');
const threeEdit = require('./three-edit');

const ThreeContext = React.createContext(null);

function useThree(selector = state => state) {
  const state = React.useContext(ThreeContext);
  if (!state) throw Error('useThree must be used inside <ThreeCanvas>');
  return selector(state);
}
function useFrame() {
  throw Error('useFrame is not supported: derive animation from useCurrentFrame() so every frame renders independently');
}
function useLoader(loader, input) {
  if (!loader || loader.__msLoader !== 'usd') {
    throw Error('useLoader supports USDLoader/USDZLoader from three/addons/loaders in MotionSwift');
  }
  const load = src => {
    if (typeof src !== 'string' || !src) throw Error('useLoader requires a URL string');
    return modelObject(src);
  };
  return Array.isArray(input) ? input.map(load) : load(input);
}
function modelObject(src) {
  return {isObject3D: true, isGroup: true, __msModel: src, clone() { return modelObject(src); }};
}
function unsupported(name) { return () => { throw Error(name + ' is not supported in MotionSwift; use <ThreeCanvas> from @remotion/three'); }; }

// MARK: Scene serialization

const finite = (value, name) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error(name + ' must be a finite number');
  return value;
};
const toArray = value => value && typeof value.toArray === 'function' ? value.toArray() : value;
function vector(value, name, scalar) {
  value = toArray(value);
  if (typeof value === 'number' && scalar) return [finite(value, name), value, value];
  if (!Array.isArray(value) || value.length < 3) throw Error(name + ' must be [x, y, z]');
  return [finite(value[0], name), finite(value[1], name), finite(value[2], name)];
}
const colors = new Map();
function color(value, name) {
  if (Array.isArray(value)) return vector(value, name);
  // Resolved colors are read-only. Never retain a mutable THREE.Color supplied by a project.
  const constant = typeof value === 'number' || typeof value === 'string';
  if (constant && colors.has(value)) return colors.get(value);
  const result = vector(new THREE.Color().set(value), name);
  if (constant && colors.size < 1024) colors.set(value, result);
  return result;
}

const TRANSFORM = new Set(['position', 'rotation', 'scale', 'quaternion']);
const IGNORED = new Set(['children', 'key', 'ref', 'name', 'userData', 'castShadow', 'receiveShadow', 'frustumCulled',
  'dispose', 'attach', 'data-ms-src', 'data-ms-timeline', 'raycast']);
function setRotation(rotation, raw) {
  const value = toArray(raw);
  if (!Array.isArray(value) || value.length < 3) throw Error('rotation must be [x, y, z] or an Euler');
  return rotation.set(finite(value[0], 'rotation'), finite(value[1], 'rotation'), finite(value[2], 'rotation'), value[3] || 'XYZ');
}
function quaternionValues(raw) {
  const value = toArray(raw);
  if (!Array.isArray(value) || value.length !== 4) throw Error('quaternion must be [x, y, z, w]');
  return value.map(v => finite(v, 'quaternion'));
}
function transform(props, kind) {
  // Only pierced props (rotation-x etc.) need live, linked Euler and quaternion objects.
  // Keep their original property-order semantics, including mixed Euler/quaternion writes.
  const raised = kind === 'directional' || kind === 'spot' || kind === 'hemisphere';
  if ((props.rotation === undefined || props.quaternion === undefined) &&
      !Object.keys(props).some(key => /^(position|rotation|scale|quaternion)-/.test(key))) {
    const position = props.position === undefined ? [0, raised ? 1 : 0, 0] : vector(props.position, 'position', true);
    const scale = props.scale === undefined ? [1, 1, 1] : vector(props.scale, 'scale', true);
    let quaternion = [0, 0, 0, 1];
    if (props.quaternion !== undefined) {
      quaternion = quaternionValues(props.quaternion);
    } else if (props.rotation !== undefined) {
      const euler = setRotation(new THREE.Euler(), props.rotation);
      quaternion = new THREE.Quaternion().setFromEuler(euler).toArray();
    }
    return {position, quaternion, scale};
  }
  const position = new THREE.Vector3(), scale = new THREE.Vector3(1, 1, 1), rotation = new THREE.Euler(),
    quaternion = new THREE.Quaternion();
  rotation._onChange(() => quaternion.setFromEuler(rotation, false));
  quaternion._onChange(() => rotation.setFromQuaternion(quaternion, undefined, false));
  if (raised) position.set(0, 1, 0);
  const targets = {position, scale, rotation, quaternion};
  for (const [key, raw] of Object.entries(props)) {
    const pierced = /^(position|rotation|scale|quaternion)-(x|y|z|w)$/.exec(key);
    if (pierced) { targets[pierced[1]][pierced[2]] = finite(raw, key); continue; }
    if (!TRANSFORM.has(key) || raw === undefined) continue;
    if (key === 'rotation') setRotation(rotation, raw);
    else if (key === 'quaternion') quaternion.set(...quaternionValues(raw));
    else targets[key].set(...vector(raw, key, true));
  }
  return {position: position.toArray(), quaternion: quaternion.toArray(), scale: scale.toArray()};
}

const GEOMETRIES = {
  boxGeometry: 'box', sphereGeometry: 'sphere', planeGeometry: 'plane', cylinderGeometry: 'cylinder',
  coneGeometry: 'cone', torusGeometry: 'torus', torusKnotGeometry: 'torusKnot', circleGeometry: 'circle',
  ringGeometry: 'ring', icosahedronGeometry: 'icosahedron', octahedronGeometry: 'octahedron',
  tetrahedronGeometry: 'tetrahedron', dodecahedronGeometry: 'dodecahedron',
};
const MATERIALS = {
  meshBasicMaterial: 'basic', meshLambertMaterial: 'lambert', meshPhongMaterial: 'phong',
  meshStandardMaterial: 'standard', meshPhysicalMaterial: 'physical', meshNormalMaterial: 'normal', shaderMaterial: 'shader',
};
const LIGHTS = {ambientLight: 'ambient', hemisphereLight: 'hemisphere', directionalLight: 'directional',
  pointLight: 'point', spotLight: 'spot'};

function geometry(node) {
  const props = node.props;
  for (const key of Object.keys(props)) if (key !== 'args' && !IGNORED.has(key)) throw Error(`<${node.type}> property ${key} is not supported`);
  const args = (props.args || []).map((value, index) => typeof value === 'boolean' ? (value ? 1 : 0) : finite(value, `${node.type} args[${index}]`));
  return {type: GEOMETRIES[node.type], args};
}

const MATERIAL_PROPS = new Set(['color', 'emissive', 'emissiveIntensity', 'roughness', 'metalness', 'opacity', 'transparent',
  'side', 'flatShading', 'specular', 'shininess', 'toneMapped', 'depthTest', 'depthWrite', 'fog', 'ior', 'visible', 'args']);
function textureName(value) {
  if (typeof value !== 'string' || !/^[A-Za-z_][A-Za-z0-9_.-]{0,95}$/.test(value)) {
    throw Error('Texture must name a <RenderTexture> in this canvas');
  }
  return value;
}

function shader(props) {
  const {vertexShader, fragmentShader, uniforms = {}} = props;
  if (typeof fragmentShader !== 'string' || (vertexShader != null && typeof vertexShader !== 'string')) {
    throw Error('shaderMaterial requires GLSL source strings');
  }
  const values = Object.entries(uniforms).map(([name, uniform]) => {
    const value = toArray(uniform?.value);
    if (typeof value === 'string') return [name, textureName(value)];
    if (Array.isArray(value) && value.length >= 2 && value.length <= 4) return [name, value.map(n => finite(n, name))];
    return [name, finite(value, name)];
  });
  return {vertexShader, fragmentShader, uniforms: Object.fromEntries(values)};
}

// Repeated meshes share a resolved material. Key by primitive values and linear RGB,
// never by a project's mutable Color, uniform object or constructor arguments.
const materialCache = new Map();
function material(node) {
  if (node.type === 'shaderMaterial' || node.props.emissiveShader || node.props.args) return resolveMaterial(node);
  const keys = [node.type];
  for (const key of Object.keys(node.props)) {
    if (IGNORED.has(key)) continue;
    const value = node.props[key];
    if (typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) keys.push(key, value);
    else if (value instanceof THREE.Color && (key === 'color' || key === 'emissive' || key === 'specular')) {
      keys.push(key, [finite(value.r, key), finite(value.g, key), finite(value.b, key)]);
    } else return resolveMaterial(node);
  }
  const id = JSON.stringify(keys);
  const cached = materialCache.get(id);
  if (cached) return cached;
  const result = resolveMaterial(node);
  if (id.length <= 1024) {
    if (materialCache.size >= 1024) materialCache.delete(materialCache.keys().next().value);
    materialCache.set(id, result);
  }
  return result;
}
function resolveMaterial(node) {
  const type = MATERIALS[node.type];
  const lit = ['lambert', 'phong', 'standard', 'physical'].includes(type);
  const props = node.props.args?.[0] ? {...node.props.args[0], ...node.props} : node.props;
  for (const key of Object.keys(props)) {
    const value = props[key];
    if (IGNORED.has(key)) continue;
    if (key === 'wireframe' || key === 'vertexColors') { if (value) throw Error(`${node.type}.${key} is not supported`); continue; }
    if (type === 'shader') {
      if (['vertexShader', 'fragmentShader', 'uniforms', 'side', 'visible', 'transparent', 'depthTest', 'depthWrite', 'toneMapped', 'args'].includes(key)) continue;
      throw Error('shaderMaterial property ' + key + ' is not supported');
    }
    if (lit && key === 'emissiveShader') {
      if (value?.vertexShader != null) throw Error('emissiveShader only supports a fragment shader');
      continue;
    }
    if (((key === 'map' && (lit || type === 'basic')) || (key === 'emissiveMap' && lit)) &&
        (value == null || typeof value === 'string')) continue;
    if (!MATERIAL_PROPS.has(key)) throw Error(`${node.type} property ${key} is not supported`);
  }
  const bool = (key, fallback) => props[key] === undefined ? fallback : !!props[key];
  const num = (key, fallback) => props[key] === undefined ? fallback : finite(props[key], `${node.type}.${key}`);
  const side = num('side', 0);
  if (![0, 1, 2].includes(side)) throw Error('material side must be FrontSide, BackSide or DoubleSide');
  return {
    ...(type === 'shader' ? {shader: shader(props)} : props.emissiveShader ? {shader: shader(props.emissiveShader)} : {}),
    ...(props.map != null ? {map: textureName(props.map)} : {}),
    ...(props.emissiveMap != null ? {emissiveMap: textureName(props.emissiveMap)} : {}),
    type, color: color(props.color ?? 0xffffff, 'color'), emissive: color(props.emissive ?? 0x000000, 'emissive'),
    emissiveIntensity: num('emissiveIntensity', 1), roughness: num('roughness', 1), metalness: num('metalness', 0),
    opacity: num('opacity', 1), transparent: bool('transparent', false), side, flatShading: bool('flatShading', false),
    specular: color(props.specular ?? 0x111111, 'specular'), shininess: num('shininess', 30),
    toneMapped: bool('toneMapped', true), depthTest: bool('depthTest', true), depthWrite: bool('depthWrite', true),
    fog: type !== 'normal' && bool('fog', true), ior: num('ior', 1.5), visible: bool('visible', true),
  };
}

const LIGHT_ARGS = {
  ambient: ['color', 'intensity'], directional: ['color', 'intensity'], point: ['color', 'intensity', 'distance', 'decay'],
  spot: ['color', 'intensity', 'distance', 'angle', 'penumbra', 'decay'], hemisphere: ['color', 'groundColor', 'intensity'],
};
const LIGHT_PROPS = new Set(['color', 'groundColor', 'intensity', 'distance', 'decay', 'angle', 'penumbra', 'visible', 'args']);
function light(node, kind) {
  const props = {};
  (node.props.args || []).forEach((value, index) => { if (value !== undefined) props[LIGHT_ARGS[kind][index]] = value; });
  for (const [key, value] of Object.entries(node.props)) {
    if (key === 'args' || TRANSFORM.has(key) || /^(position|rotation|scale|quaternion)-/.test(key) || IGNORED.has(key) || key.startsWith('shadow')) continue;
    if (key === 'target') throw Error('Light targets are not supported; directional and spot lights aim at the origin');
    if (!LIGHT_PROPS.has(key)) throw Error(`<${node.type}> property ${key} is not supported`);
    props[key] = value;
  }
  const num = (key, fallback) => props[key] === undefined ? fallback : finite(props[key], `${node.type}.${key}`);
  return {
    color: color(props.color ?? 0xffffff, 'color'), groundColor: color(props.groundColor ?? 0xffffff, 'groundColor'),
    intensity: num('intensity', 1), distance: num('distance', 0), decay: num('decay', 2),
    angle: num('angle', Math.PI / 3), penumbra: num('penumbra', 0),
  };
}

const OBJECT_PROPS = new Set(['visible', 'renderOrder']);
function objectProps(node, allowed = OBJECT_PROPS) {
  for (const key of Object.keys(node.props)) {
    if (IGNORED.has(key) || TRANSFORM.has(key) || allowed.has(key) || /^(position|rotation|scale|quaternion)-[xyzw]$/.test(key)) continue;
    if (key.startsWith('on') && typeof node.props[key] === 'function') continue;
    throw Error(`<${node.type}> property ${key} is not supported in ThreeCanvas`);
  }
}

function serializeObject(node, scene) {
  if (node.type === '#text') throw Error('Text is not allowed inside <ThreeCanvas>');
  const props = node.props;
  if (node.type === 'color' && props.attach === 'background') { scene.background = color(props.args?.[0] ?? props.color, 'background'); return null; }
  if ((node.type === 'fog' || node.type === 'fogExp2') && props.attach === 'fog') {
    const [value, a, b] = props.args || [];
    scene.fog = node.type === 'fog'
      ? {type: 'linear', color: color(value, 'fog color'), near: finite(a ?? 1, 'fog near'), far: finite(b ?? 1000, 'fog far'), density: 0}
      : {type: 'exp2', color: color(value, 'fog color'), near: 0, far: 0, density: finite(a ?? 0.00025, 'fog density')};
    return null;
  }
  if (GEOMETRIES[node.type] || MATERIALS[node.type]) throw Error(`<${node.type}> must be a direct child of <mesh>`);
  let kind;
  if (node.type === 'group' || node.type === 'object3D') {
    objectProps(node);
    kind = 'group';
  } else if (node.type === 'mesh') {
    objectProps(node);
    kind = 'mesh';
  } else if (node.type === 'primitive') {
    if (typeof props.object?.__msModel !== 'string') throw Error('<primitive> supports objects returned by useLoader(USDLoader, url)');
    objectProps(node, new Set(['object', 'visible', 'renderOrder']));
    kind = 'model';
  } else if (LIGHTS[node.type]) {
    kind = LIGHTS[node.type];
  } else {
    if (node.type === 'perspectiveCamera' || node.type === 'orthographicCamera') {
      throw Error(`<${node.type}> is not supported; aim the default camera with useThree(state => state.camera)`);
    }
    throw Error(`<${node.type}> is not supported inside <ThreeCanvas>`);
  }

  const result = transform(props, kind);
  result.kind = kind;
  result.visible = props.visible === undefined || !!props.visible;
  result.renderOrder = props.renderOrder === undefined ? 0 : finite(props.renderOrder, 'renderOrder');
  if (typeof props['data-ms-src'] === 'string') result.source = props['data-ms-src'];
  result.children = [];
  for (const child of node.children) {
    if (kind === 'mesh' && GEOMETRIES[child.type]) result.geometry = geometry(child);
    else if (kind === 'mesh' && MATERIALS[child.type]) result.material = material(child);
    else {
      const value = serializeObject(child, scene);
      if (value) result.children.push(value);
    }
  }
  if (kind === 'mesh') {
    if (!result.geometry) throw Error('<mesh> requires a geometry child such as <boxGeometry>');
    result.material ??= material({type: 'meshBasicMaterial', props: {}});
  } else if (kind === 'model') result.src = props.object.__msModel;
  else if (LIGHTS[node.type]) result.light = light(node, kind);
  return result;
}

// Editor camera keyframes are authored on <ThreeCanvas camera>; they take over from code that aims
// the camera in effects (camera rigs), so the timeline is the single source of the shot.
function applyEditorCamera(camera, options) {
  if (!options || options instanceof THREE.PerspectiveCamera) return;
  if (options.position) camera.position.set(...vector(options.position, 'camera.position'));
  if (options.rotation) { const r = toArray(options.rotation); camera.rotation.set(r[0], r[1], r[2], r[3] || 'XYZ'); }
  else if (options.quaternion) camera.quaternion.set(...toArray(options.quaternion));
  for (const key of ['fov', 'zoom', 'near', 'far']) if (options[key] !== undefined) camera[key] = finite(options[key], 'camera.' + key);
}

function serialize(state, node, editorCamera = null, raw = false) {
  applyEditorCamera(state.camera, editorCamera);
  const scene = {background: null, fog: null};
  const objects = [], textures = [];
  for (const child of node.children) {
    if (child.type === 'ms-three' && child.props.__msTexture != null) {
      const name = textureName(child.props.__msTexture);
      if (textures.some(t => t.name === name)) throw Error('Duplicate RenderTexture: ' + name);
      const result = child.props.__msScene(child, true);
      const pass = typeof result === 'string' ? JSON.parse(result) : result;
      if (pass.textures) throw Error('Declare RenderTexture passes as siblings inside ThreeCanvas');
      textures.push({name, scene: pass});
      continue;
    }
    const value = serializeObject(child, scene);
    if (value) objects.push(value);
  }
  const camera = state.camera;
  const position = vector(camera.position, 'camera.position');
  const quaternion = camera.quaternion.toArray().map(v => finite(v, 'camera.quaternion'));
  const euler = new THREE.Euler().setFromQuaternion(camera.quaternion, 'XYZ', false);
  const editor = [];
  function collect(node) {
    const source = node.props['data-ms-src'];
    if (source && threeEdit.isThree(node.type)) editor.push({source, type: node.type, properties: threeEdit.values(node.type, node.props)});
    node.children.forEach(collect);
  }
  if (node.props['data-ms-src']) {
    node.children.forEach(collect);
    editor.push({source: node.props['data-ms-src'], type: 'ThreeCanvas',
      properties: {cameraPositionX: position[0], cameraPositionY: position[1], cameraPositionZ: position[2],
        cameraRotationX: euler.x, cameraRotationY: euler.y, cameraRotationZ: euler.z,
        cameraFov: camera.fov, cameraZoom: camera.zoom}});
  }
  const result = {
    width: state.size.width, height: state.size.height, dpr: state.dpr, flat: state.flat,
    background: scene.background, fog: scene.fog,
    camera: {fov: finite(camera.fov, 'camera.fov'), near: finite(camera.near, 'camera.near'), far: finite(camera.far, 'camera.far'),
      zoom: finite(camera.zoom, 'camera.zoom'), aspect: camera.manual ? finite(camera.aspect, 'camera.aspect') : null,
      position, quaternion},
    objects,
    ...(textures.length ? {textures} : {}),
    ...(editor.length ? {editor} : {}),
  };
  return raw ? result : JSON.stringify(result);
}

// MARK: <ThreeCanvas>

const CAMERA_OPTIONS = new Set(['fov', 'near', 'far', 'zoom', 'position', 'rotation', 'up', 'aspect', 'quaternion']);
function createCamera(options = {}, width, height) {
  if (options instanceof THREE.PerspectiveCamera) return options;
  const camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1000);
  camera.position.z = 5;
  for (const [key, value] of Object.entries(options)) {
    if (!CAMERA_OPTIONS.has(key)) throw Error('ThreeCanvas camera option ' + key + ' is not supported');
    if (key === 'rotation') { const r = toArray(value); camera.rotation.set(r[0], r[1], r[2], r[3] || 'XYZ'); }
    else if (key === 'quaternion') camera.quaternion.set(...toArray(value));
    else if (key === 'position' || key === 'up') camera[key].set(...vector(value, 'camera.' + key));
    else camera[key] = finite(value, 'camera.' + key);
  }
  if ('aspect' in options) camera.manual = true;
  if (!options.rotation && !options.quaternion) camera.lookAt(0, 0, 0);
  return camera;
}

function ThreeCanvas({width, height, style, children, camera, __msEditorCamera = false, __msTexture,
  flat = false, linear = false, legacy = false, dpr = [1, 2],
  shadows, orthographic, gl, scene, onCreated, frameloop, resize, events, raycaster, eventSource, eventPrefix,
  onPointerMissed, performance: _performance, ...rest}) {
  for (const [name, value] of [['width', width], ['height', height]]) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
      throw Error(`The "${name}" prop of the <ThreeCanvas /> component must be a positive number`);
    }
  }
  if (linear || legacy) throw Error('ThreeCanvas linear/legacy color management is not supported');
  if (shadows) throw Error('ThreeCanvas shadows are not supported by the native renderer yet');
  if (orthographic) throw Error('Orthographic ThreeCanvas cameras are not supported yet');
  if (scene) throw Error('The ThreeCanvas scene prop is not supported; use <color attach="background"> and <fog attach="fog">');
  for (const key of Object.keys(rest)) if (!IGNORED.has(key)) throw Error('ThreeCanvas property ' + key + ' is not supported');
  const dprRange = (Array.isArray(dpr) ? dpr : [dpr, dpr]).map(value => finite(value, 'dpr'));
  const state = React.useMemo(() => {
    const value = {size: {width, height, top: 0, left: 0}, flat: !!flat, dpr: dprRange,
      invalidate() {}, advance() {}, setSize() {}, setDpr() {}, setFrameloop() {}, gl: null, frameloop: 'never'};
    value.camera = createCamera(camera, width, height);
    value.scene = {isScene: true};
    value.viewport = {width, height, aspect: width / height, dpr: dprRange[0], factor: 1, distance: 0};
    value.set = partial => {
      const next = typeof partial === 'function' ? partial(value) : partial;
      if (next.camera && !(next.camera instanceof THREE.PerspectiveCamera)) throw Error('useThree().set supports PerspectiveCamera only');
      Object.assign(value, next);
    };
    value.get = () => value;
    return value;
  // Ordinary R3F cameras initialize once. Editor keyframes explicitly opt into camera updates.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [__msEditorCamera ? camera : null]);
  if (!state.camera.manual) state.camera.aspect = width / height;
  state.size = {width, height, top: 0, left: 0};
  React.useLayoutEffect(() => { if (onCreated) onCreated(state); }, []);
  return React.createElement('ms-three', {
    'data-ms-src': rest['data-ms-src'],
    style: {width, height, ...style},
    __msTexture,
    __msScene: (node, raw) => serialize(state, node, __msEditorCamera ? camera : null, raw),
  }, React.createElement(ThreeContext.Provider, {value: state}, children));
}

// Each pass owns a camera and a fiber context. Only the outer canvas becomes a layout node.
function RenderTexture({name, width, height, camera, children}) {
  if (!React.useContext(ThreeContext)) throw Error('RenderTexture requires a parent ThreeCanvas');
  if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 4096)) {
    throw Error('RenderTexture dimensions must be integers in 1...4096');
  }
  return React.createElement(ThreeCanvas, {width, height, camera, dpr: 1, flat: true, __msTexture: textureName(name)}, children);
}

// Stable across vendor minification; function names are not runtime identities.
ThreeCanvas.__msThreeCanvas = true;

module.exports = {
  ThreeCanvas, RenderTexture, useThree, useFrame, useLoader, Canvas: unsupported('Canvas'), extend: unsupported('extend'),
  createRoot: unsupported('createRoot'), useVideoTexture: unsupported('useVideoTexture'),
  useOffthreadVideoTexture: unsupported('useOffthreadVideoTexture'),
  // Exposed for tests: serialize a committed host subtree with a given canvas state.
  __serialize: serialize, __createCamera: createCamera,
};
