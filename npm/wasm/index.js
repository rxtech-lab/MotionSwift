import {catalog} from './catalog.js';
import meta from './package.json' with {type:'json'};

export {catalog};
export const assetBase = '/motionswift/' + meta.version + '/';
export const totalFrames = project => project.scenes.reduce((sum, scene) => sum + scene.duration, 0);

export function createProject(example = 'Blank', id = crypto.randomUUID()) {
  if (!Object.hasOwn(catalog, example)) throw Error('Unknown example');
  const template = catalog[example];
  return {version:1, id, name: example === 'Blank' ? 'Untitled project' : example + ' study',
    width:template.width, height:template.height, fps:template.fps, revision:0, playhead:0, assets:[],
    scenes:[{id:crypto.randomUUID(), name:example === 'Blank' ? 'Scene 1' : example, composition:example,
      background:template.background, duration:template.duration, layers:structuredClone(template.layers).map(layer =>
        ({...layer, id:crypto.randomUUID(), from:0, duration:template.duration}))}]};
}

export function sceneAt(project, frame) {
  if (!Number.isInteger(frame) || frame < 0) throw RangeError('Invalid frame');
  let start = 0;
  for (const scene of project.scenes) {
    if (frame < start + scene.duration) return {scene, local:frame - start, start};
    start += scene.duration;
  }
  throw RangeError('Frame outside project');
}

function frameWorker(url) {
  const worker = new Worker(url);
  const requests = new Map();
  let next = 0, failure;
  function stop(reason) {
    failure = Error(reason);
    worker.terminate();
    for (const wait of requests.values()) wait.reject(failure);
    requests.clear();
  }
  worker.onerror = () => stop('Could not load MotionRuntime worker ' + url);
  worker.onmessage = ({data}) => {
    const wait = requests.get(data.id);
    if (!wait) return;
    requests.delete(data.id);
    if (data.error) wait.reject(Error(data.error));
    else wait.resolve(data.frames);
  };
  return {
    sample(composition, frames) {
      if (failure) return Promise.reject(failure);
      return new Promise((resolve, reject) => {
        const id = next++;
        requests.set(id, {resolve, reject});
        worker.postMessage({id, composition, frames});
      });
    },
    release() { stop('Renderer released'); },
  };
}

function until(element, event, action, name, signal) {
  return new Promise((resolve, reject) => {
    const finish = error => {
      clearTimeout(timer);
      element.removeEventListener(event, ready);
      element.removeEventListener('error', failed);
      signal.removeEventListener('abort', failed);
      if (error) reject(error);
      else resolve();
    };
    const ready = () => finish();
    const failed = () => finish(Error('Could not decode media ' + name));
    const timer = setTimeout(failed, 15000);
    element.addEventListener(event, ready);
    element.addEventListener('error', failed);
    signal.addEventListener('abort', failed, {once:true});
    if (signal.aborted) return failed();
    try { action(); } catch { failed(); }
  });
}

export async function loadProject(initial, options = {}) {
  const base = new URL(options.assetBase ?? assetBase, document.baseURI);
  const binary = new URL('renderer.wasm', base);
  let wasm;
  try {
    const response = await fetch(binary, {signal:options.signal});
    if (!response.ok) throw Error('HTTP ' + response.status);
    wasm = (await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
  } catch (error) { throw Error('Could not load ' + binary.pathname + ' (' + error.message + ')'); }
  const {width, height} = initial;
  const handle = wasm.ms_surface(width, height);
  if (!handle) throw Error('Unsupported preview dimensions');
  const decoder = new AbortController();
  const media = new Map();
  let worker, font, masksReady = false, disposed = false, serial = 0, queue = Promise.resolve(), project = initial;
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext('2d', {willReadFrequently:true});
  const rgb = value => Number.parseInt(value.slice(1), 16);

  async function sprite(layer, local) {
    ctx.clearRect(0, 0, width, height);
    if (layer.kind === 'text') {
      if (!font) {
        const url = new URL('PressStart2P-Regular.ttf', base);
        font = new FontFace('MotionSwift Studio Title', 'url(' + JSON.stringify(url.href) + ')');
        try { await font.load(); } catch { throw Error('Could not load font ' + url.pathname); }
        if (disposed) return;
        document.fonts.add(font);
      }
      if (layer.fontSize === 32 && /^[\x20-\x7e]*$/.test(layer.text)) {
        if (!masksReady) {
          const url = new URL('PressStart2P-32.mask',base);
          try {
            const response = await fetch(url,{signal:decoder.signal});
            if (!response.ok) throw Error();
            const packed = new Uint8Array(await response.arrayBuffer());
            if (disposed) return;
            const address = wasm.ms_font_masks(handle);
            const masks = new Uint8Array(wasm.memory.buffer,address,95*34*34);
            let offset = 0;
            for (let i=0;i<packed.length;i+=2) {
              const end = offset + packed[i];
              if (!packed[i] || i+1>=packed.length || end>masks.length) throw Error();
              masks.fill(packed[i+1],offset,end);
              offset=end;
            }
            if (offset!==masks.length) throw Error();
            masksReady=true;
          } catch { throw Error('Could not load font masks ' + url.pathname); }
        }
        let x = Math.round(layer.x);
        for (const character of layer.text) {
          wasm.ms_glyph(handle,character.charCodeAt(0),x,Math.round(layer.y),rgb(layer.color));
          x += 32;
        }
        return;
      }
      ctx.font = layer.fontSize + 'px "MotionSwift Studio Title"';
      ctx.fillStyle = layer.color;
      const ascent = ctx.measureText('Hg').fontBoundingBoxAscent;
      ctx.fillText(layer.text, layer.x, layer.y + ascent);
    } else {
      const asset = project.assets.find(a => a.id === layer.assetId);
      if (!asset) throw Error('Missing media ' + layer.assetId);
      let entry = media.get(asset.id);
      if (!entry) {
        const blob = await options.resolveAsset?.(asset.id);
        if (!blob) throw Error('Missing media ' + asset.name);
        if (disposed) return;
        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'auto';
        entry = {video, url:URL.createObjectURL(blob)};
        media.set(asset.id, entry);
        await until(video, 'loadeddata', () => { video.src = entry.url; }, asset.name, decoder.signal);
      }
      const {video} = entry;
      const time = Math.min(local / project.fps, Math.max(0, video.duration - 0.001));
      if (Math.abs(video.currentTime - time) > 0.0001) {
        await until(video, 'seeked', () => { video.currentTime = time; }, asset.name, decoder.signal);
      }
      ctx.drawImage(video, layer.x, layer.y, layer.width, layer.height);
    }
    if (disposed) return;
    const bytes = ctx.getImageData(0, 0, width, height).data;
    new Uint8Array(wasm.memory.buffer, wasm.ms_upload(handle), bytes.length).set(bytes);
    wasm.ms_composite(handle);
  }

  async function draw(canvas, number, token) {
    if (token !== serial || disposed) return false;
    const {scene, local} = sceneAt(project, number);
    const visible = scene.layers.filter(layer => layer.from <= local && local < layer.from + layer.duration);
    const frames = [...new Set(visible.filter(l => l.source).map(l => local - l.from))];
    let sampled = [];
    if (frames.length) {
      worker ??= frameWorker(new URL('runtime.js', base));
      sampled = await worker.sample(scene.composition, frames);
    }
    if (token !== serial || disposed) return false;
    wasm.ms_clear(handle, rgb(scene.background));
    for (const item of visible) {
      const age = local - item.from;
      const layer = {...item};
      if (layer.source) {
        const source = sampled[frames.indexOf(age)].layers.find(l => l.source === layer.source || l.stamp === layer.source);
        if (!source) throw Error('Missing composition layer ' + layer.name);
        for (const key of Object.keys(layer.expressions)) layer[key] = source[key];
      }
      if (layer.entrance === 'rise') layer.y += 48 * Math.max(0, 1 - age / 15) ** 2;
      if (layer.kind === 'shape') wasm.ms_rect(handle, layer.x, layer.y, layer.width, layer.height, layer.radius, rgb(layer.color));
      else await sprite(layer, age);
      if (token !== serial || disposed) return false;
    }
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const pixels = new Uint8ClampedArray(wasm.memory.buffer, wasm.ms_pixels(handle), width * height * 4);
    canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
    return true;
  }
  const release = () => {
    if (disposed) return;
    disposed = true;
    serial++;
    decoder.abort();
    worker?.release();
    if (font) document.fonts.delete(font);
    for (const {video, url} of media.values()) {
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
    media.clear();
    wasm.ms_release(handle);
    options.signal?.removeEventListener('abort', release);
  };
  if (options.signal?.aborted) { release(); throw Error('Renderer released'); }
  options.signal?.addEventListener('abort', release, {once:true});
  return {
    applyRevision(next) {
      if (disposed || next.id !== project.id || next.width !== width || next.height !== height || next.revision < project.revision) {
        throw Error('Revision does not belong to this renderer');
      }
      serial++;
      project = next;
    },
    renderFrame(canvas, number) {
      const token = ++serial;
      const result = queue.then(() => draw(canvas, number, token));
      queue = result.catch(() => {});
      return result;
    },
    release,
  };
}
