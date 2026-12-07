// This sampler runs in the isolated MotionRuntime worker, also used to prepare the editor templates.
function showcaseFrame(composition, frame) {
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
  return nodes.get('0').children[0];
}

self.onmessage = ({data: {composition, frame}}) => {
  try {
    self.postMessage({frame, tree: showcaseFrame(composition, frame)});
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
