import {assetBase} from './asset-base.js';
import {createFileLayout} from './file-layout.js';
import {openSurface} from './surface.js';
import {frameWorker,isolatedFrameWorker} from './worker.js';

const sourceFile = /\.(?:[cm]?[jt]s|[jt]sx)$/;
function resolveEntry(files, entry) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) throw TypeError('Expected a filename-to-source map');
  const paths = Object.keys(files);
  for (const path of paths) {
    if (typeof files[path] !== 'string') throw TypeError('Expected source text for ' + path);
    if (path.includes('\\') || path.split('/').some(part => ['', '.', '..'].includes(part))) {
      throw Error('Expected a project-relative filename: ' + path);
    }
  }
  if (entry !== undefined) {
    if (!Object.hasOwn(files, entry)) throw Error('Entry not found: ' + entry);
    return entry;
  }
  const sources = paths.filter(path => sourceFile.test(path) && !/\.d\.[cm]?ts$/.test(path));
  const indexes = sources.filter(path => /^index\.[^.]+$/.test(path));
  if (indexes.length === 1) return indexes[0];
  if (sources.length === 1) return sources[0];
  throw Error('Pass entry to select a source file or provide one root index file');
}

export async function compileFiles(files, options = {}) {
  const entry = resolveEntry(files, options.entry);
  const {signal} = options;
  signal?.throwIfAborted();
  const base = new URL(options.assetBase ?? assetBase, document.baseURI);
  const url = new URL('files-worker.js', base);
  const worker = options.isolated ? await isolatedFrameWorker(url,signal) : frameWorker(url);
  function release() {
    signal?.removeEventListener('abort', release);
    worker.release();
  }
  signal?.addEventListener('abort', release, {once:true});
  try {
    signal?.throwIfAborted();
    const compositions = await worker.request({files, entry});
    if (!compositions.length) throw Error('Entry registered no compositions: ' + entry);
    const composition = options.composition === undefined ? compositions[0] : compositions.find(item => item.id === options.composition);
    if (!composition) throw Error('Unknown composition: ' + options.composition);
    const {width, height, fps, durationInFrames} = composition;
    if (![width, height, durationInFrames].every(n => Number.isSafeInteger(n) && n > 0) ||
        width * height > 4194304 || !Number.isFinite(fps) || fps <= 0) throw Error('Invalid composition dimensions or timing: ' + composition.id);

    function sampleFrame(frame) {
      if (!Number.isInteger(frame) || frame < 0 || frame >= durationInFrames) throw RangeError('Frame outside composition: ' + frame);
      return worker.request({composition:composition.id, frame});
    }
    signal?.throwIfAborted();
    return {composition, compositions, sampleFrame, release};
  } catch (error) {
    release();
    throw error;
  }
}

export async function loadFiles(files, options = {}) {
  const compiled = await compileFiles(files, options);
  const {composition,compositions} = compiled;
  const {signal} = options;
  const base = new URL(options.assetBase ?? assetBase, document.baseURI);
  let surface, layout;
  function release() {
    signal?.removeEventListener('abort', release);
    compiled.release();
    surface?.release();
    layout?.release();
  }
  signal?.addEventListener('abort', release, {once:true});
  try {
    surface = await openSurface(composition, options, base, async frame => ({
      frame, background:'#000000', layers:layout.layout(await compiled.sampleFrame(frame)),
    }));
    signal?.throwIfAborted();
    layout = createFileLayout(composition);
    return {composition, compositions, renderFrame:surface.renderFrame, release};
  } catch (error) {
    release();
    throw error;
  }
}
