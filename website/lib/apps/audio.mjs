const sampleRate = 48000;
const maxBytes = 15_000_000;

export async function loadMusic(url,signal) {
  try {
    const response = await fetch(url,{signal,cache:'no-store'});
    if (!response.ok || Number(response.headers.get('content-length')) > maxBytes) throw Error();
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > maxBytes) throw Error();
    signal.throwIfAborted();
    const context = new OfflineAudioContext(2,1,sampleRate);
    const buffer = await context.decodeAudioData(bytes);
    signal.throwIfAborted();
    return buffer;
  } catch {
    signal.throwIfAborted();
    throw Error('The soundtrack could not be loaded or decoded.');
  }
}

// Both preview and export play this zero-based mix. Clip positions and fades are
// expressed in timeline seconds, while the buffer length follows the output frames.
export async function scheduleMusic(buffer,music,duration,signal) {
  signal.throwIfAborted();
  const length = Math.round(duration*sampleRate);
  const context = new OfflineAudioContext(2,length,sampleRate);
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.connect(gain).connect(context.destination);
  const end = Math.min(duration,music.start + Math.max(0,Math.min(buffer.duration,music.trimEnd) - music.trimStart));
  const clipLength = end-music.start;
  if (clipLength > 0) {
    const fadeIn = Math.min(music.fadeIn,clipLength);
    const fadeOut = Math.min(music.fadeOut,clipLength);
    const envelope = new Float32Array(Math.max(2,Math.ceil(clipLength*200)+1));
    for (let i=0;i<envelope.length;i++) {
      const elapsed = i/(envelope.length-1)*clipLength;
      envelope[i] = Math.min(1,fadeIn ? elapsed/fadeIn : 1,fadeOut ? (clipLength-elapsed)/fadeOut : 1);
    }
    gain.gain.setValueCurveAtTime(envelope,music.start,clipLength);
    source.start(music.start,music.trimStart,clipLength);
  }
  const mixed = await context.startRendering();
  signal.throwIfAborted();
  return mixed;
}
