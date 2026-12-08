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

export async function openSurface({width, height}, options, base, sample) {
  const binary = new URL('renderer.wasm', base);
  let wasm;
  try {
    const response = await fetch(binary, {signal:options.signal});
    if (!response.ok) throw Error('HTTP ' + response.status);
    wasm = (await WebAssembly.instantiate(await response.arrayBuffer())).instance.exports;
  } catch (error) { throw Error('Could not load ' + binary.pathname + ' (' + error.message + ')'); }
  const handle = wasm.ms_surface(width, height);
  if (!handle) throw Error('Unsupported preview dimensions');
  const decoder = new AbortController();
  const media = new Map();
  let font, masksReady = false, disposed = false, serial = 0, queue = Promise.resolve();
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext('2d', {willReadFrequently:true});
  const rgb = value => Number.parseInt(value.slice(1), 16);

  async function sprite(layer) {
    ctx.clearRect(0, 0, width, height);
    if (layer.kind === 'shape' && layer.points?.length) {
      ctx.beginPath();
      layer.points.forEach(([x,y],i) => {
        if (i === 0) ctx.moveTo(layer.x+x,layer.y+y);
        else ctx.lineTo(layer.x+x,layer.y+y);
      });
      ctx.closePath();
      ctx.fillStyle = layer.color;
      ctx.fill();
      if (layer.stroke) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = layer.strokeWidth ?? 2;
        ctx.stroke();
      }
    } else if (layer.kind === 'text') {
      if (!layer.font && !font) {
        const url = new URL('PressStart2P-Regular.ttf', base);
        font = new FontFace('MotionSwift Studio Title', 'url(' + JSON.stringify(url.href) + ')');
        try { await font.load(); } catch { throw Error('Could not load font ' + url.pathname); }
        if (disposed) return;
        document.fonts.add(font);
      }
      if (!layer.font && layer.fontSize === 32 && /^[\x20-\x7e]*$/.test(layer.text)) {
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
      ctx.font = layer.font ?? layer.fontSize + 'px "MotionSwift Studio Title"';
      ctx.fillStyle = layer.color;
      const ascent = ctx.measureText('Hg').fontBoundingBoxAscent;
      if (layer.maxWidth > 0) ctx.fillText(layer.text, layer.x, layer.y + ascent,layer.maxWidth);
      else ctx.fillText(layer.text, layer.x, layer.y + ascent);
    } else {
      const asset = layer.asset;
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
      const time = Math.min(layer.time, Math.max(0, video.duration - 0.001));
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
    const snapshot = await sample(number);
    if (token !== serial || disposed) return false;
    if (options.transparentBackground) wasm.ms_clear_transparent(handle);
    else wasm.ms_clear(handle, rgb(snapshot.background));
    for (const layer of snapshot.layers) {
      if (layer.kind === 'shape' && !layer.points?.length) wasm.ms_rect(handle, layer.x, layer.y, layer.width, layer.height, layer.radius, rgb(layer.color));
      else await sprite(layer);
      if (token !== serial || disposed) return false;
    }
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const pixels = new Uint8ClampedArray(wasm.memory.buffer, wasm.ms_pixels(handle), width * height * 4);
    canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
    return snapshot;
  }
  const release = () => {
    if (disposed) return;
    disposed = true;
    serial++;
    decoder.abort();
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
    invalidate() { serial++; },
    renderFrame(canvas, number) {
      const token = ++serial;
      const result = queue.then(() => draw(canvas, number, token));
      queue = result.catch(() => {});
      return result;
    },
    release,
  };
}
