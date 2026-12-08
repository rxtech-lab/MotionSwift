import {AudioBufferSource,BufferTarget,CanvasSource,Mp4OutputFormat,Output,QUALITY_HIGH,WebMOutputFormat,
  canEncodeAudio,canEncodeVideo} from 'mediabunny';
import {loadMusic,scheduleMusic} from '../apps/audio.mjs';

function canvasOf(width,height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

async function* encodings(width,height,fps,mix,alpha) {
  const video = {width,height,frameRate:fps,quality:QUALITY_HIGH,alpha};
  const audio = mix && {numberOfChannels:mix.numberOfChannels,sampleRate:mix.sampleRate,quality:QUALITY_HIGH};
  const webm = [['vp9','opus',WebMOutputFormat],['vp8','opus',WebMOutputFormat]];
  const candidates = alpha === 'keep' ? webm : [['avc','aac',Mp4OutputFormat],...webm];
  for (const [codec,audioCodec,Format] of candidates) {
    if (await canEncodeVideo(codec,video) && (!audio || await canEncodeAudio(audioCodec,audio))) {
      yield {codec,audioCodec,format:codec === 'avc' ? new Format({fastStart:false}) : new Format()};
    }
  }
}

class EncoderStartError extends Error {}

export async function exportVideo(project,{width,height,fps,resolveAsset,signal,onProgress,soundtrack,renderFrame,transparentBackground=false}) {
  const wasm = renderFrame ? null : await import('@motionswift/wasm');
  const frames = renderFrame ? project.frames : wasm.totalFrames(project);
  if (!frames) throw Error('Add a scene before exporting a video.');
  const frameCount = Math.ceil(frames*fps/project.fps);
  const audioSource = soundtrack?.blob || soundtrack?.url;
  const mix = soundtrack && audioSource ? await scheduleMusic(await loadMusic(audioSource,signal),soundtrack,frameCount/fps,signal) : null;
  const alpha = transparentBackground ? 'keep' : 'discard';
  for await (const settings of encodings(width,height,fps,mix,alpha)) {
    signal.throwIfAborted();
    try {
      return await writeVideo(project,{width,height,fps,frames,frameCount,resolveAsset,signal,onProgress,renderFrame,wasm,mix,
        alpha,transparentBackground,...settings});
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof EncoderStartError)) throw error;
    }
  }
  signal.throwIfAborted();
  if (transparentBackground) throw new DOMException('This browser cannot encode transparent WebM at these settings.', 'NotSupportedError');
  throw Error(mix ? 'This browser cannot encode the video and soundtrack together at these settings. Try a smaller resolution or another browser.'
    : 'This browser cannot encode video at this resolution and frame rate. Try smaller settings or another browser.');
}

async function writeVideo(project,{width,height,fps,frames,frameCount,resolveAsset,signal,onProgress,renderFrame,wasm,mix,codec,audioCodec,format,
  alpha,transparentBackground}) {
  const canvas = canvasOf(width,height);
  const context = canvas.getContext('2d',{alpha:transparentBackground});
  const preview = canvasOf(project.width,project.height);
  const previewContext = transparentBackground && preview.getContext('2d');
  const target = new BufferTarget();
  const output = new Output({format,target});
  let firstPacketHasAlpha;
  const source = new CanvasSource(canvas,{codec,quality:QUALITY_HIGH,alpha,
    onEncodedPacket: transparentBackground ? ({sideData}) => {
      firstPacketHasAlpha ??= Boolean(sideData.alpha?.byteLength);
    } : undefined});
  output.addVideoTrack(source,{frameRate:fps});
  const audio = mix && new AudioBufferSource({codec:audioCodec,quality:QUALITY_HIGH},{startTimestamp:0});
  if (audio) output.addAudioTrack(audio);

  let native, showcase, cancellation, audioJob, audioError;
  const cancel = () => cancellation ??= output.cancel().catch(() => {});
  signal.addEventListener('abort',cancel,{once:true});
  try {
    try {await output.start();}
    catch (error) {throw new EncoderStartError('Could not start the encoder.',{cause:error});}
    if (audio) {
      audioJob = audio.add(mix).then(() => audio.close()).catch(error => {
        audioError = error;
        cancel();
      });
    }
    let previous = -1;
    let lastUpdate = performance.now();
    for (let frame = 0; frame < frameCount; frame++) {
      signal.throwIfAborted();
      if (audioError) throw frame ? audioError : new EncoderStartError('Could not start the audio encoder.',{cause:audioError});
      // Sample the project at the output timestamp so changing frame rate preserves motion speed.
      const input = renderFrame && frame === frameCount-1 ? frames-1
        : Math.min(frames-1,Math.floor(frame*project.fps/fps));
      if (input !== previous) {
        if (previewContext) previewContext.clearRect(0,0,preview.width,preview.height);
        if (renderFrame) await renderFrame(preview,input);
        else {
          const {scene,local} = wasm.sceneAt(project,input);
          if (scene.bindings) {
            if (!showcase) {
              const {showcaseExportRenderer} = await import('./showcase-export.mjs');
              showcase = showcaseExportRenderer(project,resolveAsset,signal,transparentBackground);
            }
            await showcase.renderFrame(preview,scene,local);
          } else {
            native ??= await wasm.loadProject(project,{signal,resolveAsset,transparentBackground});
            if (!await native.renderFrame(preview,input)) throw Error('Could not render frame '+(input+1));
          }
        }
        signal.throwIfAborted();
        if (transparentBackground) context.clearRect(0,0,width,height);
        context.drawImage(preview,0,0,width,height);
        previous = input;
      }
      try {await source.add(frame/fps,1/fps);}
      catch (error) {
        if (frame) throw error;
        throw new EncoderStartError('Could not start the video encoder.',{cause:audioError ?? error});
      }
      signal.throwIfAborted();
      if (performance.now()-lastUpdate >= 75 || frame+1 === frameCount) {
        lastUpdate = performance.now();
        onProgress(frame+1,frameCount);
        await new Promise(resolve => setTimeout(resolve,0));
      }
    }
    source.close();
    await audioJob;
    if (audioError) throw audioError;
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    // WebM marks the track as transparent only if its first packet contains alpha data.
    if (transparentBackground && !firstPacketHasAlpha) throw new EncoderStartError('Could not encode an alpha channel.');
    return {blob:new Blob([target.buffer],{type:format.mimeType}),extension:format.fileExtension};
  } finally {
    signal.removeEventListener('abort',cancel);
    native?.release();
    showcase?.release();
    if (output.state !== 'finalized') await cancel();
    await audioJob;
  }
}
