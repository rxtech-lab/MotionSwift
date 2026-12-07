function sampleComposition(composition, frame) {
  __ms_prepare(composition, frame);
  __ms_reload();
  __ms_begin(composition, frame, '{}');
  if (!__ms_step() || !__ms_step()) throw Error('The browser catalog requires synchronous compositions');
  __ms_invalidate();
  const tree = new Map();
  for (const [op, path, value] of __ms_commit()) {
    if (op === 'create') tree.set(path, {...value, children: []});
    if (op === 'children') tree.get(path).children = value.map(id => tree.get(id));
  }
  const config = JSON.parse(__ms_catalog()).find(item => item.id === composition);
  const root = tree.get('0').children[0];
  const layers = root.children.map(node => {
    const s = node.style;
    if (node.type !== 'div' || !node.source || node.children.some(child => child.type !== '#text')) {
      throw Error('Unsupported browser layer in ' + composition);
    }
    const center = s.position !== 'absolute' && root.style.alignItems === 'center' && root.style.justifyContent === 'center';
    return {
      source: globalThis.__ms_layerIds?.[node.source] ?? node.source,
      stamp: node.source,
      kind: node.children.length ? 'text' : 'shape',
      x: center ? (config.width - s.width) / 2 : s.left,
      y: center ? (config.height - s.height) / 2 : s.top,
      width: s.width, height: s.height, radius: s.borderRadius ?? 0,
      color: s.color ?? s.backgroundColor, centered: center,
      text: node.children.length ? node.children.map(child => child.text).join('') : undefined,
      fontSize: s.fontSize,
    };
  });
  return {background: root.style.backgroundColor, layers};
}

self.onmessage = ({data}) => {
  try {
    const frames = data.frames.map(frame => sampleComposition(data.composition, frame));
    self.postMessage({id: data.id, frames});
  } catch (error) {
    self.postMessage({id: data.id, error: String(error.message)});
  }
};
