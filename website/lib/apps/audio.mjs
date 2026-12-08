const sampleRate = 48000;
const maxBytes = 25_000_000;

export async function loadMusic(source,signal) {
  try {
    let bytes;
    if (source instanceof Blob) {
      if (source.size > maxBytes) throw Error();
      bytes = await source.arrayBuffer();
    } else {
      const response = await fetch(source,{signal,cache:'no-store'});
      if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) throw Error();
      bytes = await response.arrayBuffer();
      if (bytes.byteLength > maxBytes) throw Error();
    }
    signal?.throwIfAborted();
    const context = new OfflineAudioContext(2,1,sampleRate);
    const buffer = await context.decodeAudioData(bytes);
    signal?.throwIfAborted();
    return buffer;
  } catch {
    signal?.throwIfAborted();
    throw Error('The soundtrack could not be loaded or decoded.');
  }
}

function applyEnvelope(gain,start,clipLength,fadeIn,fadeOut,level=1) {
  const envelope = new Float32Array(Math.max(2,Math.ceil(clipLength*200)+1));
  for (let i=0;i<envelope.length;i++) {
    const elapsed = i/(envelope.length-1)*clipLength;
    envelope[i] = level*Math.min(1,fadeIn ? elapsed/fadeIn : 1,fadeOut ? (clipLength-elapsed)/fadeOut : 1);
  }
  gain.gain.setValueCurveAtTime(envelope,start,clipLength);
}

// Both preview and export play this zero-based mix. Clip positions and fades are
// expressed in timeline seconds, while the buffer length follows the output frames.
export async function scheduleMusic(buffer,music,duration,signal) {
  signal?.throwIfAborted();
  const length = Math.max(1,Math.round(duration*sampleRate));
  const context = new OfflineAudioContext(2,length,sampleRate);
  let overlayBuffer = null;
  if (music.overlayBlob || music.overlayUrl) {
    overlayBuffer = await loadMusic(music.overlayBlob || music.overlayUrl,signal);
  }
  const start = music.start ?? 0;
  const trimStart = music.trimStart ?? 0;
  const trimEnd = music.trimEnd ?? buffer.duration;
  const end = Math.min(duration,start + Math.max(0,Math.min(buffer.duration,trimEnd) - trimStart));
  const clipLength = end-start;
  if (clipLength > 0) {
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.connect(gain).connect(context.destination);
    const fadeIn = Math.min(music.fadeIn ?? .08,clipLength);
    const fadeOut = Math.min(music.fadeOut ?? .6,clipLength);
    // Gently duck background music while a generated voiceover plays, then swell back up.
    if (overlayBuffer) {
      const voiceStart = Math.min(duration,music.overlayStart ?? 0.35);
      const voiceEnd = Math.min(duration,voiceStart + overlayBuffer.duration);
      const envelope = new Float32Array(Math.max(2,Math.ceil(clipLength*200)+1));
      for (let i=0;i<envelope.length;i++) {
        const elapsed = i/(envelope.length-1)*clipLength;
        const t = start+elapsed;
        const baseFade = Math.min(1,fadeIn ? elapsed/fadeIn : 1,fadeOut ? (clipLength-elapsed)/fadeOut : 1);
        let duck = 1;
        if (t >= voiceStart-0.25 && t <= voiceEnd+0.45) {
          if (t < voiceStart) duck = 1 - 0.76*(t-(voiceStart-0.25))/0.25;
          else if (t > voiceEnd) duck = 0.24 + 0.76*(t-voiceEnd)/0.45;
          else duck = 0.24;
        }
        envelope[i] = baseFade*duck;
      }
      gain.gain.setValueCurveAtTime(envelope,start,clipLength);
    } else {
      applyEnvelope(gain,start,clipLength,fadeIn,fadeOut,1);
    }
    source.start(start,trimStart,clipLength);
  }
  if (overlayBuffer) {
    const voiceStart = Math.min(duration,music.overlayStart ?? 0.35);
    const voiceLen = Math.min(duration-voiceStart,overlayBuffer.duration);
    if (voiceLen > 0) {
      const voiceSource = context.createBufferSource();
      const voiceGain = context.createGain();
      voiceSource.buffer = overlayBuffer;
      voiceSource.connect(voiceGain).connect(context.destination);
      applyEnvelope(voiceGain,voiceStart,voiceLen,Math.min(.04,voiceLen),Math.min(.12,voiceLen),1);
      voiceSource.start(voiceStart,0,voiceLen);
    }
  }
  const mixed = await context.startRendering();
  signal?.throwIfAborted();
  return mixed;
}
