function base64ToBlob(base64, mimeType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], {type: mimeType});
}

async function postMedia(path, payload, signal) {
  const response = await fetch('/api/v1/' + path, {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID()},
    body: JSON.stringify(payload),
    signal,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(Error(data.message || 'Flowcy media generation failed'), {detail: data, status: response.status});
  }
  return data;
}

export async function listMediaModels(signal) {
  const response = await fetch('/api/v1/agent/models?label=all', {cache: 'no-store', signal});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) return {all: [], image: [], video: [], audio: [], chat: []};
  const all = Array.isArray(data.models) ? data.models : [];
  const byLabel = label => all.filter(item => Array.isArray(item.labels) && item.labels.includes(label));
  return {
    all,
    image: byLabel('image'),
    video: byLabel('video'),
    audio: byLabel('audio'),
    chat: byLabel('chat'),
  };
}

export async function generateFlowcyImage({prompt, model, aspectRatio = '16:9', size, quality, signal}) {
  let targetModel = model;
  if (!targetModel) {
    const catalog = await listMediaModels(signal);
    targetModel = catalog.image[0]?.id || 'bytedance/seedream-5.0-lite';
  }
  const body = {
    model: targetModel,
    prompt,
    n: 1,
    aspect_ratio: aspectRatio,
    ...(size ? {size} : {}),
    ...(quality ? {quality} : {}),
  };
  const data = await postMedia('ai/images', body, signal);
  const first = data.images?.[0];
  if (!first?.b64_json) throw Error('Flowcy did not return an image.');
  const mimeType = first.mime_type || 'image/png';
  const blob = base64ToBlob(first.b64_json, mimeType);
  return {blob, mimeType, model: targetModel};
}

function escapeXml(value) {
  return String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

export async function generateFlowcyAudio({text, model, voice, signal}) {
  let targetModel = model;
  if (!targetModel) {
    const catalog = await listMediaModels(signal);
    targetModel = catalog.audio[0]?.id || 'elevenlabs/eleven-v4';
  }
  let body;
  if (targetModel.startsWith('gemini')) {
    body = {
      provider: 'gemini',
      model: targetModel,
      transcript: `Narrator: ${text}`,
      speakers: [{name: 'Narrator', voice: voice || 'Kore'}],
    };
  } else if (targetModel.startsWith('azure')) {
    const azureVoice = voice || 'en-US-AvaMultilingualNeural';
    body = {
      provider: 'azure',
      model: targetModel,
      ssml: `<speak version="1.0" xml:lang="en-US"><voice name="${escapeXml(azureVoice)}">${escapeXml(text)}</voice></speak>`,
      format: 'audio-24khz-96kbitrate-mono-mp3',
    };
  } else {
    body = {
      provider: 'gateway',
      model: targetModel,
      text,
      ...(voice ? {voice} : {}),
    };
  }
  const data = await postMedia('ai/speech', body, signal);
  if (!data.audio_base64) throw Error('Flowcy did not return audio data.');
  const mimeType = data.mime_type || 'audio/mpeg';
  const blob = base64ToBlob(data.audio_base64, mimeType);
  return {blob, mimeType, durationSeconds: data.duration_seconds, model: targetModel};
}

export async function generateFlowcyVideo({prompt, model, aspectRatio = '16:9', durationSeconds = 5, resolution, onStatus, signal}) {
  let targetModel = model;
  if (!targetModel) {
    const catalog = await listMediaModels(signal);
    targetModel = catalog.video[0]?.id || 'gemini-omni-1.2-flash';
  }
  onStatus?.('Submitting video job…');
  const submitted = await postMedia('ai/videos', {
    model: targetModel,
    prompt,
    aspect_ratio: aspectRatio,
    duration_seconds: durationSeconds,
    ...(resolution ? {resolution} : {}),
  }, signal);
  const jobId = submitted.job_id;
  if (!jobId) throw Error('Flowcy did not return a video job ID.');

  // Poll Flowcy job until completed or failed (up to 4 minutes).
  const deadline = Date.now() + 240_000;
  let status = submitted.status || 'queued';
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    if (status === 'completed' || status === 'succeeded' || status === 'done') break;
    if (status === 'failed' || status === 'cancelled' || status === 'error') {
      throw Error('Flowcy video generation failed.');
    }
    onStatus?.(`Generating video (${status})…`);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, 2500);
      const onAbort = () => {
        clearTimeout(timer);
        reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, {once: true});
    });
    const poll = await fetch('/api/v1/jobs/' + encodeURIComponent(jobId), {cache: 'no-store', signal});
    const pollData = await poll.json().catch(() => ({}));
    if (!poll.ok) throw Object.assign(Error(pollData.message || 'Could not poll video job'), {detail: pollData});
    status = pollData.status || status;
    if (status === 'failed' || status === 'cancelled' || status === 'error') {
      throw Error(pollData.error || 'Flowcy video generation failed.');
    }
    if (pollData.result_url || pollData.result_urls?.length) {
      status = 'completed';
      break;
    }
  }
  if (!['completed','succeeded','done'].includes(status)) throw Error('Video generation timed out.');
  onStatus?.('Downloading generated video…');
  const download = await fetch('/api/v1/jobs/' + encodeURIComponent(jobId) + '?download=1', {cache: 'no-store', signal});
  if (!download.ok) throw Error('Could not download generated video.');
  const blob = await download.blob();
  return {blob, mimeType: blob.type || 'video/mp4', jobId, model: targetModel};
}
