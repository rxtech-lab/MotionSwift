import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {BufferSource,Input,MP4,WEBM} from 'mediabunny';

const mediaFiles = new Map([
  ['editor/export-video.mjs','lib/editor/export-video.mjs'],
  ['apps/audio.mjs','lib/apps/audio.mjs'],
  ['mediabunny.mjs','node_modules/mediabunny/dist/bundles/mediabunny.mjs'],
]);
const fps = 24;
const points = [0.125,4.5,215/fps];

function audioFixture() {
  const wav = Buffer.alloc(44+48000*2*9);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length-8,4);
  wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);
  wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(48000,24);
  wav.writeUInt32LE(96000,28);
  wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);
  wav.write('data',36);
  wav.writeUInt32LE(wav.length-44,40);
  for (const time of points) {
    for (let i=0;i<1200;i++) {
      wav.writeInt16LE(Math.round(29000*Math.sin(i*.14)),44+2*(Math.round(time*48000)+i));
    }
  }
  return wav;
}

async function inspectMovie(bytes,fps,width,height,temp,extension) {
  const filename = path.join(temp,'sync'+extension);
  writeFileSync(filename,bytes);
  const input = new Input({formats:[MP4,WEBM],source:new BufferSource(bytes)});
  try {
    const video = await input.getPrimaryVideoTrack();
    const audio = await input.getPrimaryAudioTrack();
    assert.equal(await video.getDisplayWidth(),width);
    assert.equal(await video.getDisplayHeight(),height);
    assert.equal((await video.computePacketStats()).packetCount,9*fps);
    const videoCodec = await video.getCodec();
    const audioCodec = await audio.getCodec();
    if (extension === '.mp4') {
      assert.equal(videoCodec,'avc');
      assert.equal(audioCodec,'aac');
    } else {
      assert.ok(['vp9','vp8'].includes(videoCodec));
      assert.equal(audioCodec,'opus');
    }
    const trackEndDelta = Math.abs(await video.computeDuration()-await audio.computeDuration());
    assert.ok(trackEndDelta <= 1/fps);
    const values = execFileSync('ffmpeg',['-v','error','-i',filename,'-map','0:v:0','-vf','scale=1:1,format=gray',
      '-fps_mode','passthrough','-f','rawvideo','-']);
    const videoTimes = [...values.entries()].filter(([,luma]) => luma>170).map(([i]) => i/fps);
    assert.equal(videoTimes.length,points.length);
    const pcm = execFileSync('ffmpeg',['-v','error','-i',filename,'-map','0:a:0','-ac','1','-ar','48000','-f','s16le','-'],
      {maxBuffer:2_000_000});
    const flashes = [];
    for (const [i,time] of points.entries()) {
      const center = Math.round(time*48000);
      let first = null;
      for (let sample=Math.max(0,center-2000);sample<Math.min(pcm.length/2,center+1800);sample++) {
        if (Math.abs(pcm.readInt16LE(sample*2)) > 6000) {
          first = sample/48000;
          break;
        }
      }
      assert.ok(first !== null,'Missing decoded click near '+time);
      const delta = Math.abs(first-videoTimes[i]);
      assert.ok(delta <= 1/fps,'Flash and click disagree near '+time);
      flashes.push({videoSeconds:videoTimes[i],audioSeconds:first,deltaSeconds:delta});
    }
    return {extension,videoCodec,audioCodec,width,height,fps,trackEndDeltaSeconds:trackEndDelta,flashes};
  } finally {
    input.dispose();
  }
}

export async function appAudioChecks(page,site,temp) {
  const prefix = '/test-app-export/';
  await page.route('**'+prefix+'**',route => {
    const file = new URL(route.request().url()).pathname.slice(prefix.length);
    const local = mediaFiles.get(file);
    if (local) return route.fulfill({contentType:'text/javascript',body:readFileSync(local)});
    if (file === 'clicks.wav') return route.fulfill({contentType:'audio/wav',body:audioFixture()});
    if (file === 'loading.wav') return new Promise(resolve => setTimeout(() => {
      route.fulfill({contentType:'audio/wav',body:audioFixture()}).then(resolve,resolve);
    },200));
    return route.fulfill({contentType:'text/html',body:`<!doctype html><script type="importmap">
      {"imports":{"mediabunny":"${prefix}mediabunny.mjs"}}</script>`});
  });
  await page.goto(site+prefix);
  const results = await page.evaluate(async ({prefix,points,fps}) => {
    const {exportVideo} = await import(prefix+'editor/export-video.mjs');
    const canVideo = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    const canAudio = AudioEncoder.isConfigSupported.bind(AudioEncoder);
    async function render({width,height},mode) {
      const job = new AbortController();
      const soundtrack = {url:prefix+(mode === 'loading' ? 'loading.wav' : 'clicks.wav'),start:0,
        trimStart:0,trimEnd:9,fadeIn:0,fadeOut:0};
      let drawn = 0;
      const rendering = exportVideo({name:'Sync check',width,height,frames:270,fps:30},{
        width,height,fps,signal:job.signal,soundtrack,onProgress:()=>{},
        renderFrame(canvas,frame) {
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = points.some(time => Math.floor(time*30) === frame || time > 8.95 && frame === 269) ? 'white' : 'black';
          ctx.fillRect(0,0,width,height);
          if (mode === 'encoding' && ++drawn === 5) job.abort();
        },
      });
      if (mode === 'loading') setTimeout(()=>job.abort(),25);
      try {
        const output = await rendering;
        return {extension:output.extension,bytes:[...new Uint8Array(await output.blob.arrayBuffer())]};
      } catch (error) {
        return {error:error.message,aborted:job.signal.aborted,drawn};
      }
    }
    const landscape = {width:320,height:180};
    const portrait = {width:180,height:320};
    const normal = await render(landscape);
    VideoEncoder.isConfigSupported = config => config.codec.startsWith('avc')
      ? Promise.resolve({supported:false,config}) : canVideo(config);
    const webm = await render(portrait);
    const beforeEncoding = await render(landscape,'loading');
    const duringEncoding = await render(portrait,'encoding');
    AudioEncoder.isConfigSupported = canAudio;
    VideoEncoder.isConfigSupported = canVideo;
    const retry = await render(landscape);
    return {normal,webm,beforeEncoding,duringEncoding,retry};
  },{prefix,points,fps});
  await page.reload();
  const unsupported = await page.evaluate(async prefix => {
    const {exportVideo} = await import(prefix+'editor/export-video.mjs');
    AudioEncoder.isConfigSupported = async config => ({supported:false,config});
    try {
      await exportVideo({name:'Invalid codec',width:180,height:320,fps:30,frames:270},{
        width:180,height:320,fps:24,signal:new AbortController().signal,onProgress:()=>{},renderFrame:()=>{},
        soundtrack:{url:prefix+'clicks.wav',start:0,trimStart:0,trimEnd:9,fadeIn:0,fadeOut:0},
      });
      return '';
    } catch (error) {return error.message;}
  },prefix);
  assert.ok(results.normal.bytes,JSON.stringify(results.normal));
  assert.equal(results.normal.extension,'.mp4','The Chrome timing check requires H.264 and AAC support.');
  assert.equal(results.webm.extension,'.webm',JSON.stringify(results.webm.error));
  assert.equal(results.beforeEncoding.aborted,true);
  assert.equal(results.beforeEncoding.drawn,0);
  assert.equal(results.duringEncoding.aborted,true,JSON.stringify(results.duringEncoding).slice(0,400));
  assert.equal(results.duringEncoding.drawn,5);
  assert.match(unsupported,/cannot encode the video and soundtrack/);
  assert.ok(results.retry.bytes);
  const evidence = [
    await inspectMovie(Buffer.from(results.normal.bytes),fps,320,180,temp,results.normal.extension),
    await inspectMovie(Buffer.from(results.webm.bytes),fps,180,320,temp,results.webm.extension),
  ];
  const directory = path.resolve('test-results/apps');
  mkdirSync(directory,{recursive:true});
  writeFileSync(path.join(directory,'decoded-timing.json'),JSON.stringify({oneFrameSeconds:1/fps,formats:evidence},null,2)+'\n');
  for (const format of evidence) {
    const delta = Math.max(...format.flashes.map(item => item.deltaSeconds));
    console.log(format.extension+' '+format.videoCodec+'/'+format.audioCodec+
      ' maximum flash/click delta '+(1000*delta).toFixed(2)+' ms, track-end delta '+(1000*format.trackEndDeltaSeconds).toFixed(2)+' ms.');
  }
}
