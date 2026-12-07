import {loadProject,sceneAt,totalFrames} from '@motionswift/wasm';
import {BufferTarget,CanvasSource,Mp4OutputFormat,Output,QUALITY_HIGH,WebMOutputFormat,canEncodeVideo} from 'mediabunny';
import {showcaseExportRenderer} from './showcase-export.mjs';

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function encoding(width, height, fps) {
  const options = {width, height, frameRate:fps, quality:QUALITY_HIGH};
  if (await canEncodeVideo('avc', options)) return {codec:'avc', format:new Mp4OutputFormat({fastStart:false})};
  for (const codec of ['vp9','vp8']) {
    if (await canEncodeVideo(codec, options)) return {codec, format:new WebMOutputFormat()};
  }
  throw Error('This browser cannot encode video at this resolution and frame rate. Try smaller settings or another browser.');
}

export async function exportVideo(project, {width,height,fps,resolveAsset,signal,onProgress}) {
  const frames = totalFrames(project);
  if (!frames) throw Error('Add a scene before exporting a video.');
  const frameCount = Math.ceil(frames * fps / project.fps);
  const {codec,format} = await encoding(width, height, fps);
  signal.throwIfAborted();

  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d', {alpha:false});
  const preview = canvasOf(project.width, project.height);
  const target = new BufferTarget();
  const output = new Output({format,target});
  const source = new CanvasSource(canvas, {codec,quality:QUALITY_HIGH});
  output.addVideoTrack(source, {frameRate:fps});

  let native, showcase, cancellation;
  const cancel = () => cancellation ??= output.cancel().catch(() => {});
  signal.addEventListener('abort', cancel, {once:true});
  try {
    await output.start();
    let previous = -1;
    let lastUpdate = performance.now();
    for (let frame = 0; frame < frameCount; frame++) {
      signal.throwIfAborted();
      // Read the project's frame at this output timestamp, keeping the timeline speed.
      const input = Math.min(frames - 1, Math.floor(frame * project.fps / fps));
      if (input !== previous) {
        const {scene,local} = sceneAt(project, input);
        if (scene.bindings) {
          showcase ??= showcaseExportRenderer(project, resolveAsset, signal);
          await showcase.renderFrame(preview, scene, local);
        } else {
          native ??= await loadProject(project, {signal,resolveAsset});
          if (!await native.renderFrame(preview, input)) throw Error('Could not render frame ' + (input + 1));
        }
        signal.throwIfAborted();
        context.drawImage(preview, 0, 0, width, height);
        previous = input;
      }
      await source.add(frame / fps, 1 / fps);
      signal.throwIfAborted();
      if (performance.now() - lastUpdate >= 75 || frame + 1 === frameCount) {
        lastUpdate = performance.now();
        onProgress(frame + 1, frameCount);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    return {blob:new Blob([target.buffer], {type:format.mimeType}), extension:format.fileExtension};
  } finally {
    signal.removeEventListener('abort', cancel);
    native?.release();
    showcase?.release();
    if (output.state !== 'finalized') await cancel();
  }
}
