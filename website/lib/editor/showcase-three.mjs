import {
  ACESFilmicToneMapping, AmbientLight, Color, DirectionalLight, Fog, FogExp2, Group, HemisphereLight, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, MeshPhongMaterial, MeshPhysicalMaterial, MeshStandardMaterial,
  NoToneMapping, PerspectiveCamera, PointLight, Scene, SpotLight, WebGLRenderer,
} from 'three';
import {makeGeometry} from './showcase-geometry.mjs';

const objectTypes = {
  group:Group, mesh:Mesh, ambient:AmbientLight, directional:DirectionalLight,
  hemisphere:HemisphereLight, point:PointLight, spot:SpotLight,
};
const materials = {
  basic:MeshBasicMaterial, lambert:MeshLambertMaterial, phong:MeshPhongMaterial,
  physical:MeshPhysicalMaterial, standard:MeshStandardMaterial,
};

function setProperties(target, properties) {
  for (const [key,value] of Object.entries(properties)) {
    if (!(key in target)) continue;
    // The MotionRuntime already emits colors in Three.js's linear working space.
    if (target[key]?.isColor) target[key].fromArray(value);
    else target[key] = value;
  }
}

function makeMaterial({type,...properties}) {
  const Material = materials[type];
  if (!Material) throw Error(`Unsupported Studio material ${type}`);
  const material = new Material();
  setProperties(material, properties);
  return material;
}

function syncObjects(parent, nodes, resource) {
  if (parent.children.length !== nodes.length || nodes.some(({kind},index) =>
    parent.children[index].constructor !== objectTypes[kind])) parent.clear();

  nodes.forEach((node,index) => {
    const Type = objectTypes[node.kind];
    if (!Type) throw Error(`Unsupported Studio 3D object ${node.kind}`);
    const geometry = node.geometry && resource(node.geometry, makeGeometry);
    const material = node.material && resource(node.material, makeMaterial);
    let object = parent.children[index];
    if (!object) {
      object = geometry ? new Mesh(geometry, material) : new Type();
      parent.add(object);
    }
    if (geometry) {
      object.geometry = geometry;
      object.material = material;
    }
    if (node.light) setProperties(object, node.light);
    object.position.fromArray(node.position);
    object.quaternion.fromArray(node.quaternion);
    object.scale.fromArray(node.scale);
    object.renderOrder = node.renderOrder;
    object.visible = node.visible;
    if (node.children.length || object.children.length) syncObjects(object, node.children, resource);
  });
}

export function createShowcaseThreeRenderer({transparentBackground=false} = {}) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {alpha:true, antialias:true});
  if (!context) throw Error('This browser could not start WebGL 2 for the 3D scene.');
  const renderer = new WebGLRenderer({canvas, context, alpha:true});
  const stage = new Scene();
  const camera = new PerspectiveCamera();
  const resources = new Map();
  let generation = 0;

  function resource(description, create) {
    const key = JSON.stringify(description);
    if (!resources.has(key)) resources.set(key, {value:create(description)});
    const entry = resources.get(key);
    entry.generation = generation;
    return entry.value;
  }

  return {
    render(serialized) {
      if (context.isContextLost()) throw Error('The WebGL context for the 3D scene was lost.');
      const {width,height,flat,background,fog,camera:view,objects} = JSON.parse(serialized);
      if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
      renderer.toneMapping = flat ? NoToneMapping : ACESFilmicToneMapping;
      stage.background = !transparentBackground && background ? new Color().fromArray(background) : null;
      stage.fog = fog && (fog.type === 'linear'
        ? new Fog(new Color().fromArray(fog.color), fog.near, fog.far)
        : new FogExp2(new Color().fromArray(fog.color), fog.density));
      const {fov,near,far,zoom,aspect,position,quaternion} = view;
      Object.assign(camera, {fov,near,far,zoom,aspect:aspect ?? width / height});
      camera.position.fromArray(position);
      camera.quaternion.fromArray(quaternion);
      camera.updateProjectionMatrix();

      generation++;
      syncObjects(stage, objects, resource);
      renderer.render(stage, camera);
      for (const [key,entry] of resources) {
        if (entry.generation === generation) continue;
        entry.value.dispose();
        resources.delete(key);
      }
      return canvas;
    },
    topViewObjects() {
      const points = [];
      stage.traverseVisible(object => {
        if (object.isMesh && object.material.visible) {
          const transform = object.matrixWorld.elements;
          points.push([transform[12],transform[14]]);
        }
      });
      return points;
    },
    release() {
      for (const {value} of resources.values()) value.dispose();
      resources.clear();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
