let cameraKeys;
let camera;
let cameraPath;

function sampleShowcaseCamera(frame, sourceKeys, track) {
  let keys = sourceKeys;
  if (cameraKeys.length) {
    const byFrame = new Map(sourceKeys.map(key => [key.frame, key]));
    for (const key of cameraKeys) byFrame.set(key.frame, key);
    keys = [...byFrame.values()].sort((a,b) => a.frame - b.frame);
  }
  const frames = keys.map(key => key.frame);
  const value = pick => track(frame, frames, keys.map(pick));
  camera = {frame, position:[0,1,2].map(axis => value(key => key.position[axis])),
    target:[0,1,2].map(axis => value(key => key.target[axis])),
    fov:value(key => key.fov), roll:value(key => key.roll ?? 0)};
  cameraPath = keys;
  return keys;
}

// This sampler runs in the isolated MotionRuntime worker, also used to prepare the editor templates.
function showcaseFrame(composition, frame, editedKeys = []) {
  cameraKeys = editedKeys;
  camera = null;
  cameraPath = null;
  __ms_prepare(composition, frame);
  __ms_reload();
  __ms_begin(composition, frame, '{}');
  if (!__ms_step() || !__ms_step()) throw Error('Showcase frame did not settle');
  __ms_invalidate();
  const nodes = new Map();
  for (const [op, path, value] of __ms_commit()) {
    if (op === 'create') nodes.set(path, {path, ...value, children: []});
    if (op === 'children') nodes.get(path).children = value.map(id => nodes.get(id));
  }
  return {tree:nodes.get('0').children[0], camera, cameraPath};
}

function threeCanvas(node) {
  if (!node || node.type === 'ms-three') return node;
  for (const child of node.children) {
    const result = threeCanvas(child);
    if (result) return result;
  }
}

self.onmessage = ({data: {composition, frame, cameraKeys, output, includeCameraPath}}) => {
  try {
    const {tree,camera,cameraPath} = showcaseFrame(composition, frame, cameraKeys);
    const three = threeCanvas(tree);
    if (output === 'scene3d') self.postMessage({frame,scene:three?.scene});
    else {
      // The rig applies one easing function to all coordinates, so its spatial path joins its keys.
      const path = includeCameraPath ? cameraPath?.map(({position}) => [position[0],position[2]]) : undefined;
      self.postMessage({frame,tree,camera,path,hasThree:!!three});
    }
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
