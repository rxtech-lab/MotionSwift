export const showcaseRuntime = '/examples/showcase-runtime.js';

export function visible(layer, frame) {
  return layer && frame >= layer.from && frame < layer.from + layer.duration;
}

export function withCameraKey(keys = [], frame, pose) {
  const next = keys.filter(key => key.frame !== frame);
  if (pose) next.push({...pose, frame});
  return next;
}

export function showcasePosition(layer, frame) {
  const age = frame - layer.from;
  const rise = layer.entrance === 'rise' ? 48 * Math.max(0, 1 - age / 15) ** 2 : 0;
  return {x:layer.x, y:layer.y + rise};
}

function offset(layer, frame) {
  const {x,y} = showcasePosition(layer, frame);
  return {translate:`${x}px ${y}px`};
}

export function editedShowcaseTree(tree, scene, frame) {
  const layers = new Map(scene.layers.map(layer => [layer.id, layer]));

  function edit(node, parentStamp) {
    const binding = scene.bindings[node.path];
    const stamp = node.source || parentStamp;
    const bound = binding && binding.stamp === stamp;
    const layer = bound && layers.get(binding.id);
    if (bound && !visible(layer, frame)) return null;

    if (node.type === '#text') {
      const text = layer && layer.text !== layer.originalText ? layer.text : node.text;
      const leaf = {...node, text, layerId:layer?.id};
      if (!layer || (!layer.x && !layer.y && layer.entrance !== 'rise')) return leaf;
      return {...node, type:'span', style:{display:'inline-block', ...offset(layer, frame)}, children:[leaf]};
    }

    const overrides = node.source ? scene.styleOverrides?.[node.source] : undefined;
    const style = layer || overrides ? {...node.style, ...(layer && offset(layer, frame))} : node.style;
    if (overrides) {
      for (const [key, value] of Object.entries(overrides)) {
        if (value === null) delete style[key];
        else style[key] = value;
      }
    }
    if (node.type === 'ms-svg') {
      return {...node, type:'img', style, src:'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(node.src)};
    }
    return {...node, style, children:node.children.map(child => edit(child, stamp)).filter(Boolean)};
  }

  return edit(tree, null);
}

function maskShowcaseTree(node, textIds, showBase) {
  if (node.type === '#text') {
    if (!node.layerId) return node;
    const showText = textIds.has(node.layerId);
    const leaf = showText ? node : {...node, layerId:undefined};
    if (showText === showBase) return leaf;
    return {...leaf, type:'span', style:{visibility:showText?'visible':'hidden'}, children:[leaf]};
  }
  const style = showBase ? node.style : {...node.style, visibility:'hidden'};
  return {...node, style, children:node.children.map(child=>maskShowcaseTree(child,textIds,showBase))};
}

export function showcasePaintLayers(scene, frame, tree) {
  const sourceOrder = new Map(Object.values(scene.bindings).map(({id},index)=>[id,index]));
  const entries = [];
  let group;
  for (const layer of scene.layers) {
    if (!visible(layer,frame)) continue;
    if (layer.kind === 'composition') {
      if (!tree) continue;
      group = {layer, textIds:new Set(), last:-1};
      entries.push(group);
    } else if (layer.binding) {
      if (!tree) continue;
      const index = sourceOrder.get(layer.id);
      if (!group || index <= group.last) {
        group = {layer, textIds:new Set()};
        entries.push(group);
      }
      group.textIds.add(layer.id);
      group.last = index;
    } else {
      entries.push({layer});
      group = null;
    }
  }
  const composition = tree && editedShowcaseTree(tree,scene,frame);
  // Keep the source layout when a text layer must paint on either side of another layer.
  const split = entries.some(({layer,textIds})=>textIds && layer.kind !== 'composition');
  return entries.map(({layer,textIds})=>({layer, tree:textIds && composition && (split
    ? maskShowcaseTree(composition,textIds,layer.kind === 'composition') : composition)}));
}
