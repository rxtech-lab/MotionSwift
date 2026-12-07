// Bundled with the portable compiler, vendor modules and MotionRuntime in a dedicated worker.
function openFiles(files, entry) {
  const {modules} = JSON.parse(MotionPortable.compile(JSON.stringify({
    files, entry, stamp: true, vendor: vendorSpecifiers,
  })));
  definitions = Object.fromEntries(Object.entries(modules).map(([path, {code, dependencies}]) => [
    path, [new Function('module', 'exports', 'require', code), dependencies],
  ]));
  __ms_ids.entry = entry;
  __ms_resetModules();
  __ms_start();
  return JSON.parse(__ms_catalog());
}

function sampleTree(composition, frame) {
  __ms_prepare(composition, frame);
  __ms_reload();
  __ms_begin(composition, frame, '{}');
  if (!__ms_step() || !__ms_step()) throw Error('Browser rendering requires a synchronous composition');
  __ms_invalidate();
  const tree = new Map();
  for (const [op, path, value] of __ms_commit()) {
    if (op === 'create') tree.set(path, {path, ...value, children: []});
    if (op === 'children') tree.get(path).children = value.map(id => tree.get(id));
  }
  return tree.get('0').children;
}

self.onmessage = ({data}) => {
  try {
    const result = data.files ? openFiles(data.files, data.entry) : sampleTree(data.composition, data.frame);
    self.postMessage({id: data.id, result});
  } catch (error) {
    self.postMessage({id: data.id, error: String(error.message ?? error)});
  }
};
