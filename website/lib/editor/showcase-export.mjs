import {showcasePaintLayers,showcasePosition,showcaseRuntime,visible} from './showcase-frame.mjs';
import {openSceneSource} from './sources.mjs';

function waitFor(target, event, start, signal, errorMessage) {
  return new Promise((resolve, reject) => {
    const ready = value => finish(resolve, value);
    const failed = () => finish(reject, Error(errorMessage));
    const abort = () => finish(reject, signal.reason);
    const timer = setTimeout(failed, 15000);
    function finish(callback, value) {
      clearTimeout(timer);
      target.removeEventListener(event, ready);
      target.removeEventListener('error', failed);
      signal.removeEventListener('abort', abort);
      callback(value);
    }
    target.addEventListener(event, ready);
    target.addEventListener('error', failed);
    signal.addEventListener('abort', abort, {once:true});
    if (signal.aborted) return abort();
    try { start(); }
    catch (error) { finish(reject, error); }
  });
}

const unitless = new Set(['flex','flexGrow','flexShrink','fontWeight','lineHeight','opacity','zIndex']);
const svgNamespace = 'http://www.w3.org/2000/svg';

function threeImage(canvas) {
  // SVG images paint synchronously when the surrounding SVG composition is decoded in WebKit.
  const svg = document.createElementNS(svgNamespace, 'svg');
  const image = document.createElementNS(svgNamespace, 'image');
  svg.style.display = 'block';
  svg.setAttribute('viewBox', `0 0 ${canvas.width} ${canvas.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  image.setAttribute('width', canvas.width);
  image.setAttribute('height', canvas.height);
  image.setAttribute('href', canvas.toDataURL());
  svg.append(image);
  return svg;
}

function toDOM(node, renderThree) {
  if (node.type === '#text') return document.createTextNode(node.text);
  const element = node.type === 'ms-three' ? threeImage(renderThree(node.scene)) : document.createElement(node.type);
  for (const [key,value] of Object.entries(node.style ?? {})) {
    element.style[key] = typeof value === 'number' && !unitless.has(key) ? `${value}px` : value;
  }
  if (node.type === 'img') element.src = node.src;
  else if (node.type !== 'ms-three') element.append(...node.children.map(child => toDOM(child, renderThree)));
  return element;
}

function clearBackdrop(element, wrapped, width, height) {
  if (wrapped) {
    if (element.childNodes.length !== 1) return;
    element = element.firstElementChild;
  }
  const style = element?.style;
  if (style && ['100%',`${width}px`].includes(style.width) && ['100%',`${height}px`].includes(style.height)) {
    style.background = 'none';
  }
}

async function drawComposition(context, tree, width, height, renderThree, {transparentBackground,wrapped}) {
  if (!tree) return;
  const contents = document.createElement('div');
  Object.assign(contents.style, {position:'relative',width:'100%',height:'100%',color:'#000'});
  const element = toDOM(tree, renderThree);
  if (transparentBackground) clearBackdrop(element, wrapped, width, height);
  contents.append(element);
  const html = new XMLSerializer().serializeToString(contents);
  const svg = `<svg xmlns="${svgNamespace}" width="${width}" height="${height}">
    <style>foreignObject * { box-sizing:border-box; margin:0; padding:0; } img { display:block; }</style>
    <foreignObject width="100%" height="100%">${html}</foreignObject>
  </svg>`;
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();
  context.drawImage(image, 0, 0);
}

export function showcaseExportRenderer(project, resolveAsset, signal, transparentBackground) {
  const media = new Map();
  const sources = new Map();
  let worker, three;

  async function videoFrame(layer, time) {
    const asset = project.assets.find(item => item.id === layer.assetId);
    const name = asset?.name ?? layer.name;
    const error = 'Could not decode media ' + name;
    let entry = media.get(layer.assetId);
    if (!entry) {
      const blob = resolveAsset(layer.assetId);
      if (!blob) throw Error('Missing media ' + name);
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      entry = {video, url:URL.createObjectURL(blob)};
      media.set(layer.assetId, entry);
      await waitFor(video, 'loadeddata', () => {video.src = entry.url;}, signal, error);
    }
    const {video} = entry;
    const next = Math.min(time, Math.max(0, video.duration - 0.001));
    if (Math.abs(video.currentTime - next) > 0.0001) {
      await waitFor(video, 'seeked', () => {video.currentTime = next;}, signal, error);
    }
    return video;
  }

  return {
    async renderFrame(canvas, scene, frame) {
      const context = canvas.getContext('2d');
      if (!transparentBackground) {
        context.fillStyle = scene.background;
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      const base = scene.layers.find(layer => layer.kind === 'composition');
      let tree;
      if (visible(base,frame) && scene.source) {
        if (!sources.has(scene.id)) sources.set(scene.id,await openSceneSource(scene.source,signal));
        tree = await sources.get(scene.id).sample(frame-base.from);
      } else if (visible(base, frame)) {
        worker ??= new Worker(showcaseRuntime);
        const request = {composition:scene.composition, frame:frame-base.from, cameraKeys:base.cameraKeys};
        const {data} = await waitFor(worker, 'message', () => worker.postMessage(request), signal, 'Could not load the showcase renderer');
        if (data.error) throw Error(data.error);
        if (data.hasThree && !three) {
          const {createShowcaseThreeRenderer} = await import('./showcase-three.mjs');
          signal.throwIfAborted();
          three = createShowcaseThreeRenderer({transparentBackground});
        }
        tree = data.tree;
      }
      for (const {layer,tree:paint} of showcasePaintLayers(scene,frame,tree)) {
        if (layer.binding || layer.kind === 'composition') {
          await drawComposition(context, paint, canvas.width, canvas.height, three?.render,
            {transparentBackground,wrapped:!!scene.source});
          continue;
        }
        const {x,y} = showcasePosition(layer, frame);
        if (layer.kind === 'video') {
          const video = await videoFrame(layer, (frame-layer.from)/project.fps);
          context.drawImage(video, x, y, layer.width, layer.height);
        } else {
          context.font = `${layer.fontSize}px monospace`;
          context.textBaseline = 'top';
          context.fillStyle = layer.color;
          context.fillText(layer.text, x, y);
        }
      }
    },
    release() {
      worker?.terminate();
      three?.release();
      for (const source of sources.values()) source.release();
      for (const {video,url} of media.values()) {
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(url);
      }
      media.clear();
    },
  };
}
