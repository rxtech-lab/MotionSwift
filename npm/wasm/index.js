import {frameWorker} from './worker.js';
import {openSurface} from './surface.js';
import {catalog} from './catalog.js';
import {assetBase} from './asset-base.js';

export {catalog};
export {assetBase};
export {compileFiles,loadFiles} from './files.js';
export const totalFrames = project => project.scenes.reduce((sum, scene) => sum + scene.duration, 0);

const clamp01 = value => Math.min(1, Math.max(0, value));
const lerp = (a, b, t) => a + (b - a) * t;
// Quintic smootherstep delivers Apple Keynote-style gentle acceleration and settling.
const easeApple = t => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
const easeOutExpo = t => {
  const x = clamp01(t);
  return x >= 1 ? 1 : 1 - 2 ** (-10 * x);
};
const easeOutBack = t => {
  const x = clamp01(t);
  const c1 = 1.15;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
};

function parseHex(hex) {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
}

function blendHex(from, to, weight) {
  const a = parseHex(from), b = parseHex(to);
  if (!a || !b) return weight < 0.5 ? (from || '#000000') : (to || '#000000');
  const w = clamp01(weight);
  return '#' + a.map((channel, i) => Math.round(lerp(channel, b[i], w)).toString(16).padStart(2, '0')).join('');
}

function replaceFontSize(font, size) {
  if (!font || !Number.isFinite(size)) return font;
  return font.replace(/\b\d+(?:\.\d+)?px\b/, Math.max(1, Math.round(size * 10) / 10) + 'px');
}

function interpolateLayer(from, to, e) {
  const layer = {...to};
  layer.x = lerp(from.x ?? 0, to.x ?? 0, e);
  layer.y = lerp(from.y ?? 0, to.y ?? 0, e);
  if (from.width !== undefined && to.width !== undefined) layer.width = lerp(from.width, to.width, e);
  if (from.height !== undefined && to.height !== undefined) layer.height = lerp(from.height, to.height, e);
  if (from.radius !== undefined && to.radius !== undefined) layer.radius = lerp(from.radius, to.radius, e);
  if (from.color && to.color) layer.color = blendHex(from.color, to.color, e);
  if (from.stroke && to.stroke) layer.stroke = blendHex(from.stroke, to.stroke, e);
  if (from.fontSize !== undefined && to.fontSize !== undefined) {
    layer.fontSize = lerp(from.fontSize, to.fontSize, e);
    if (to.font) layer.font = replaceFontSize(to.font, layer.fontSize);
  }
  if (from.maxWidth !== undefined && to.maxWidth !== undefined) layer.maxWidth = lerp(from.maxWidth, to.maxWidth, e);
  const fromOpacity = from.opacity ?? 1, toOpacity = to.opacity ?? 1;
  layer.opacity = lerp(fromOpacity, toOpacity, e);
  const fromScale = from.scale ?? 1, toScale = to.scale ?? 1;
  if (fromScale !== 1 || toScale !== 1) layer.scale = lerp(fromScale, toScale, e);
  if (Array.isArray(from.points) && Array.isArray(to.points) && from.points.length === to.points.length) {
    layer.points = to.points.map(([tx, ty], i) => [lerp(from.points[i][0], tx, e), lerp(from.points[i][1], ty, e)]);
  }
  return layer;
}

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
  for (let index = 0; index < project.scenes.length; index++) {
    const scene = project.scenes[index];
    if (frame < start + scene.duration) return {scene, local:frame - start, start, index};
    start += scene.duration;
  }
  throw RangeError('Frame outside project');
}

export async function loadProject(initial, options = {}) {
  const base = new URL(options.assetBase ?? assetBase, document.baseURI);
  const {width, height} = initial;
  let project = initial, worker, disposed = false;

  async function evaluateScene(scene, local) {
    const visible = scene.layers.filter(layer => layer.from <= local && local < layer.from + layer.duration);
    const frames = [...new Set(visible.filter(l => l.source).map(l => local - l.from))];
    let sampled = [];
    if (frames.length) {
      worker ??= frameWorker(new URL('runtime.js', base));
      sampled = await worker.request({composition:scene.composition, frames});
    }
    const layers = visible.map(item => {
      const age = local - item.from;
      const layer = {...item};
      if (layer.source) {
        const source = sampled[frames.indexOf(age)].layers.find(l => l.source === layer.source || l.stamp === layer.source);
        if (!source) throw Error('Missing composition layer ' + layer.name);
        for (const key of Object.keys(layer.expressions)) layer[key] = source[key];
      }
      if (layer.entrance === 'rise') {
        const remaining = Math.max(0, 1 - age / 15);
        layer.y += 48 * remaining ** 2;
      } else if (layer.entrance === 'grow-up' || layer.entrance === 'grow-right' || layer.entrance === 'expand') {
        const scale = 1 - Math.max(0, 1 - age / (project.fps * .95)) ** 3;
        if (layer.entrance === 'grow-up') {
          layer.y += layer.height * (1 - scale);
          layer.height *= scale;
        } else if (layer.entrance === 'grow-right') layer.width *= scale;
        else if (layer.points) layer.points = layer.points.map(([x, y]) => [x * scale, y * scale]);
      } else if (layer.entrance === 'scale-pop') {
        const p = clamp01(age / 14);
        layer.scale = (layer.scale ?? 1) * lerp(0.86, 1, easeOutBack(p));
        layer.opacity = (layer.opacity ?? 1) * clamp01(p * 1.7);
      } else if (layer.entrance === 'slide-right') {
        const p = clamp01(age / 14);
        layer.x -= 36 * (1 - easeOutExpo(p));
        layer.opacity = (layer.opacity ?? 1) * clamp01(p * 1.7);
      } else if (layer.entrance === 'fade') {
        layer.opacity = (layer.opacity ?? 1) * easeApple(age / 12);
      } else if (layer.entrance === 'count-up' && Number.isFinite(layer.countTo)) {
        const p = easeOutExpo(clamp01(age / Math.max(1, project.fps * 0.9)));
        const current = p >= 0.999 ? layer.countTo : Math.round(layer.countTo * p);
        layer.text = (layer.countPrefix ?? '') + current.toLocaleString(layer.countLocale || 'en-US') + (layer.countSuffix ?? '');
        const remaining = Math.max(0, 1 - age / 14);
        layer.y += 28 * remaining ** 2;
      }
      if (layer.kind === 'video') {
        layer.asset = project.assets?.find(asset => asset.id === layer.assetId);
        layer.time = age / project.fps;
      } else if (layer.kind === 'image' && layer.assetId) {
        layer.asset = project.assets?.find(asset => asset.id === layer.assetId);
      }
      return layer;
    });
    return {background:scene.background, layers};
  }

  function composeTransition(prevSnap, nextSnap, transition, local) {
    const duration = Math.max(1, Math.round(transition.duration ?? Math.round(project.fps * 0.55)));
    const t = clamp01((local + 1) / (duration + 1));
    const e = easeApple(t);
    const background = blendHex(prevSnap.background, nextSnap.background, e);
    const type = transition.type || 'magic-move';
    const isTransient = layer => /^(Highlight|Fade|Tail) /.test(layer.name);
    const prevLayers = prevSnap.layers.filter(layer => !isTransient(layer));
    const nextLayers = nextSnap.layers;
    const cx = width / 2, cy = height / 2;

    if (type === 'magic-move') {
      const prevByMagic = new Map();
      for (const layer of prevLayers) if (layer.magicId) prevByMagic.set(layer.magicId, layer);
      const nextByMagic = new Map();
      for (const layer of nextLayers) if (layer.magicId) nextByMagic.set(layer.magicId, layer);
      const out = [];
      // Unmatched outgoing layers gently drift and dissolve in the first 65% of the move.
      const exitP = clamp01(t / 0.65);
      if (exitP < 1) {
        const exitEase = easeApple(exitP);
        for (const layer of prevLayers) {
          if (layer.magicId && nextByMagic.has(layer.magicId)) continue;
          out.push({
            ...layer,
            y: (layer.y ?? 0) - 18 * exitEase,
            opacity: (layer.opacity ?? 1) * (1 - exitEase),
            scale: (layer.scale ?? 1) * lerp(1, 0.96, exitEase),
          });
        }
      }
      // Next scene layers: matched magicId layers glide/morph; unmatched enter smoothly.
      const enterP = clamp01((t - 0.22) / 0.78);
      const enterEase = easeApple(enterP);
      const enterRise = 22 * (1 - easeOutExpo(enterP));
      for (const layer of nextLayers) {
        if (layer.magicId && prevByMagic.has(layer.magicId)) {
          const from = prevByMagic.get(layer.magicId);
          if (from.kind === 'text' && layer.kind === 'text' && from.text !== layer.text) {
            const morphedFrom = interpolateLayer(from, {...layer, text:from.text, font:from.font}, e);
            const morphedTo = interpolateLayer(from, layer, e);
            if (e < 0.85) out.push({...morphedFrom, opacity:(from.opacity ?? 1) * (1 - easeApple(clamp01(t / 0.72)))});
            if (e > 0.15) out.push({...morphedTo, opacity:(layer.opacity ?? 1) * easeApple(clamp01((t - 0.18) / 0.82))});
          } else {
            out.push(interpolateLayer(from, layer, e));
          }
        } else if (enterP > 0) {
          out.push({
            ...layer,
            y: (layer.y ?? 0) + enterRise,
            opacity: (layer.opacity ?? 1) * enterEase,
          });
        }
      }
      return {background, layers:out};
    }

    if (type === 'zoom-through') {
      const out = [];
      const exitA = 1 - easeApple(clamp01(t * 1.45));
      if (exitA > 0.01) {
        const outScale = lerp(1, 1.09, e);
        for (const layer of prevLayers) {
          out.push({...layer, scale:(layer.scale ?? 1) * outScale, originX:cx, originY:cy, opacity:(layer.opacity ?? 1) * exitA});
        }
      }
      const enterA = easeApple(clamp01((t - 0.14) / 0.86));
      if (enterA > 0.01) {
        const inScale = lerp(0.90, 1, easeOutExpo(clamp01((t - 0.08) / 0.92)));
        for (const layer of nextLayers) {
          out.push({...layer, scale:(layer.scale ?? 1) * inScale, originX:cx, originY:cy, opacity:(layer.opacity ?? 1) * enterA});
        }
      }
      return {background, layers:out};
    }

    if (type === 'slide-up' || type === 'slide-left') {
      const vertical = type === 'slide-up';
      const out = [];
      const exitA = 1 - e;
      if (exitA > 0.01) {
        const outScale = lerp(1, 0.94, e);
        const dx = vertical ? 0 : -width * 0.28 * e;
        const dy = vertical ? -height * 0.22 * e : 0;
        for (const layer of prevLayers) {
          out.push({...layer, x:(layer.x ?? 0) + dx, y:(layer.y ?? 0) + dy, scale:(layer.scale ?? 1) * outScale,
            originX:cx, originY:cy, opacity:(layer.opacity ?? 1) * exitA});
        }
      }
      const slide = 1 - easeOutExpo(t);
      const enterA = clamp01(t * 1.85);
      const dx = vertical ? 0 : width * 0.42 * slide;
      const dy = vertical ? height * 0.42 * slide : 0;
      for (const layer of nextLayers) {
        out.push({...layer, x:(layer.x ?? 0) + dx, y:(layer.y ?? 0) + dy, opacity:(layer.opacity ?? 1) * enterA});
      }
      return {background, layers:out};
    }

    if (type === 'wipe-reveal') {
      const wipeX = width * easeOutExpo(t);
      const out = [];
      const exitA = 1 - easeApple(clamp01(t * 1.35));
      if (exitA > 0.01) {
        for (const layer of prevLayers) {
          out.push({...layer, clipRect:[wipeX, 0, Math.max(0, width - wipeX), height], opacity:(layer.opacity ?? 1) * exitA});
        }
      }
      for (const layer of nextLayers) {
        out.push({...layer, clipRect:[0, 0, wipeX, height]});
      }
      if (transition.accent && wipeX > 2 && wipeX < width - 2) {
        out.push({kind:'shape', name:'Wipe gleam', x:wipeX - 3, y:0, width:4, height, radius:0,
          color:transition.accent, opacity:1 - t * 0.7});
      }
      return {background, layers:out};
    }

    // Default: smooth crossfade
    const out = [];
    if (1 - e > 0.01) {
      for (const layer of prevLayers) out.push({...layer, opacity:(layer.opacity ?? 1) * (1 - e)});
    }
    if (e > 0.01) {
      for (const layer of nextLayers) out.push({...layer, opacity:(layer.opacity ?? 1) * e});
    }
    return {background, layers:out};
  }

  async function sample(number) {
    const {scene, local, index} = sceneAt(project, number);
    const transition = index > 0 ? scene.transition : null;
    const transitionDuration = transition ? Math.min(Math.floor(scene.duration / 2), Math.max(1, Math.round(transition.duration ?? Math.round(project.fps * 0.55)))) : 0;
    if (transition && transition.type !== 'none' && local < transitionDuration) {
      const prev = project.scenes[index - 1];
      const [prevSnap, nextSnap] = await Promise.all([
        evaluateScene(prev, Math.max(0, prev.duration - 1)),
        evaluateScene(scene, local),
      ]);
      return composeTransition(prevSnap, nextSnap, {...transition, duration:transitionDuration}, local);
    }
    return evaluateScene(scene, local);
  }

  const surface = await openSurface(initial, options, base, sample);
  function release() {
    disposed = true;
    worker?.release();
    surface.release();
    options.signal?.removeEventListener('abort', release);
  }
  if (options.signal?.aborted) { release(); throw Error('Renderer released'); }
  options.signal?.addEventListener('abort', release, {once:true});
  return {
    applyRevision(next) {
      if (disposed || next.id !== project.id || next.width !== width || next.height !== height || next.revision < project.revision) {
        throw Error('Revision does not belong to this renderer');
      }
      surface.invalidate();
      project = next;
    },
    async renderFrame(canvas, number) { return Boolean(await surface.renderFrame(canvas, number)); },
    release,
  };
}
