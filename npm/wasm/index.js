import {frameWorker} from './worker.js';
import {openSurface} from './surface.js';
import {catalog} from './catalog.js';
import {assetBase} from './asset-base.js';

export {catalog};
export {assetBase};
export {compileFiles,loadFiles} from './files.js';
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

export async function loadProject(initial, options = {}) {
  const base = new URL(options.assetBase ?? assetBase, document.baseURI);
  const {width, height} = initial;
  let project = initial, worker, disposed = false;
  async function sample(number) {
    const {scene, local} = sceneAt(project, number);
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
      if (layer.entrance === 'rise') layer.y += 48 * Math.max(0, 1 - age / 15) ** 2;
      if (layer.entrance === 'grow-up' || layer.entrance === 'grow-right' || layer.entrance === 'expand') {
        const scale = 1 - Math.max(0,1-age/(project.fps*.95))**3;
        if (layer.entrance === 'grow-up') {
          layer.y += layer.height*(1-scale);
          layer.height *= scale;
        } else if (layer.entrance === 'grow-right') layer.width *= scale;
        else if (layer.points) layer.points = layer.points.map(([x,y]) => [x*scale,y*scale]);
      }
      if (layer.kind === 'video') {
        layer.asset = project.assets.find(asset => asset.id === layer.assetId);
        layer.time = age / project.fps;
      }
      return layer;
    });
    return {background:scene.background, layers};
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
