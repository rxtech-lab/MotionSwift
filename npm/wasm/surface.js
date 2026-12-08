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

function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r || 0, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }
}

function drawFitted(ctx, source, sw, sh, x, y, w, h, fit = 'cover') {
  if (!sw || !sh || !w || !h) return;
  if (fit === 'fill') {
    ctx.drawImage(source, x, y, w, h);
    return;
  }
  const sourceRatio = sw / sh;
  const targetRatio = w / h;
  if (fit === 'contain') {
    let dw = w, dh = h;
    if (sourceRatio > targetRatio) dh = w / sourceRatio;
    else dw = h * sourceRatio;
    ctx.drawImage(source, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    return;
  }
  let sx = 0, sy = 0, cw = sw, ch = sh;
  if (sourceRatio > targetRatio) {
    cw = sh * targetRatio;
    sx = (sw - cw) / 2;
  } else {
    ch = sw / targetRatio;
    sy = (sh - ch) / 2;
  }
  ctx.drawImage(source, sx, sy, cw, ch, x, y, w, h);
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
  const images = new Map();
  let font, masksReady = false, disposed = false, serial = 0, queue = Promise.resolve();
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = height;
  const ctx = scratch.getContext('2d', {willReadFrequently:true});
  const rgb = value => Number.parseInt(value.slice(1), 16);

  async function resolveImage(layer) {
    const key = layer.assetId ? 'asset:' + layer.assetId : 'src:' + layer.src;
    let entry = images.get(key);
    if (entry) return entry.img;
    let url = layer.src;
    let revoke = false;
    if (layer.assetId) {
      const blob = await options.resolveAsset?.(layer.assetId);
      if (!blob) throw Error('Missing image ' + (layer.asset?.name || layer.assetId));
      if (disposed) return null;
      url = URL.createObjectURL(blob);
      revoke = true;
    }
    if (!url) throw Error('Missing image source');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    entry = {img, url, revoke};
    images.set(key, entry);
    try {
      await until(img, 'load', () => { img.src = url; }, layer.name || key, decoder.signal);
    } catch (error) {
      images.delete(key);
      if (revoke) URL.revokeObjectURL(url);
      throw error;
    }
    return img;
  }

  function applyShapeFill(layer) {
    if (layer.gradient && Array.isArray(layer.gradient.colors) && layer.gradient.colors.length >= 2) {
      const {type = 'linear', colors, angle = 135} = layer.gradient;
      let grad;
      if (type === 'radial') {
        const cx = layer.x + (layer.width || 0) / 2;
        const cy = layer.y + (layer.height || 0) / 2;
        const r = Math.max(layer.width || 1, layer.height || 1) / 2;
        grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      } else {
        const rad = (angle * Math.PI) / 180;
        const cx = layer.x + (layer.width || 0) / 2;
        const cy = layer.y + (layer.height || 0) / 2;
        const dx = Math.cos(rad) * (layer.width || 0) / 2;
        const dy = Math.sin(rad) * (layer.height || 0) / 2;
        grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
      }
      colors.forEach((stop, index) => {
        if (Array.isArray(stop)) grad.addColorStop(stop[0], stop[1]);
        else grad.addColorStop(index / (colors.length - 1), stop);
      });
      return grad;
    }
    return layer.color;
  }

  // Keep adjacent Canvas2D layers on the scratch surface until a native draw
  // needs their pixels underneath it, or the frame is ready to present.
  let spritesPending = false;
  function flushSprites() {
    if (!spritesPending) return;
    const bytes = ctx.getImageData(0, 0, width, height).data;
    new Uint8Array(wasm.memory.buffer, wasm.ms_upload(handle), bytes.length).set(bytes);
    wasm.ms_composite(handle);
    spritesPending = false;
  }

  async function sprite(layer) {
    const opacity = layer.opacity ?? 1;
    if (opacity <= 0.001) return;
    if (!spritesPending) ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = Math.min(1, Math.max(0, opacity));
    if (Array.isArray(layer.clipRect) && layer.clipRect.length === 4) {
      ctx.beginPath();
      ctx.rect(layer.clipRect[0], layer.clipRect[1], layer.clipRect[2], layer.clipRect[3]);
      ctx.clip();
    }
    const scale = layer.scale ?? 1;
    const rotation = layer.rotation ?? 0;
    if (scale !== 1 || rotation !== 0) {
      const ox = layer.originX ?? ((layer.x ?? 0) + (layer.width ?? 0) / 2);
      const oy = layer.originY ?? ((layer.y ?? 0) + (layer.height ?? (layer.fontSize ?? 0)) / 2);
      ctx.translate(ox, oy);
      if (rotation) ctx.rotate(rotation);
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.translate(-ox, -oy);
    }

    if (layer.kind === 'shape' && layer.points?.length) {
      ctx.beginPath();
      layer.points.forEach(([x,y],i) => {
        if (i === 0) ctx.moveTo(layer.x+x,layer.y+y);
        else ctx.lineTo(layer.x+x,layer.y+y);
      });
      ctx.closePath();
      ctx.fillStyle = applyShapeFill(layer);
      ctx.fill();
      if (layer.stroke) {
        ctx.strokeStyle = layer.stroke;
        ctx.lineWidth = layer.strokeWidth ?? 2;
        ctx.stroke();
      }
    } else if (layer.kind === 'shape') {
      if ((layer.width ?? 0) > 0 && (layer.height ?? 0) > 0) {
        roundedRectPath(ctx, layer.x, layer.y, layer.width, layer.height, layer.radius ?? 0);
        if (layer.color || layer.gradient) {
          ctx.fillStyle = applyShapeFill(layer);
          ctx.fill();
        }
        if (layer.stroke) {
          ctx.strokeStyle = layer.stroke;
          ctx.lineWidth = layer.strokeWidth ?? 2;
          ctx.stroke();
        }
      }
    } else if (layer.kind === 'text') {
      if (!layer.font && !font) {
        const url = new URL('PressStart2P-Regular.ttf', base);
        font = new FontFace('MotionSwift Studio Title', 'url(' + JSON.stringify(url.href) + ')');
        try { await font.load(); } catch { throw Error('Could not load font ' + url.pathname); }
        if (disposed) return;
        document.fonts.add(font);
      }
      if (!layer.font && layer.fontSize === 32 && opacity >= 0.999 && scale === 1 && !rotation && !layer.clipRect && !layer.align && /^[\x20-\x7e]*$/.test(layer.text)) {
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
        flushSprites();
        let x = Math.round(layer.x);
        for (const character of layer.text) {
          wasm.ms_glyph(handle,character.charCodeAt(0),x,Math.round(layer.y),rgb(layer.color));
          x += 32;
        }
        return;
      }
      ctx.font = layer.font ?? layer.fontSize + 'px "MotionSwift Studio Title"';
      ctx.fillStyle = layer.color;
      ctx.textAlign = layer.align || 'left';
      const ascent = ctx.measureText('Hg').fontBoundingBoxAscent;
      if (layer.maxWidth > 0) ctx.fillText(layer.text, layer.x, layer.y + ascent, layer.maxWidth);
      else ctx.fillText(layer.text, layer.x, layer.y + ascent);
    } else if (layer.kind === 'image') {
      const img = await resolveImage(layer);
      if (!img || disposed) return;
      const w = layer.width ?? width, h = layer.height ?? height;
      if (layer.radius > 0) {
        roundedRectPath(ctx, layer.x ?? 0, layer.y ?? 0, w, h, layer.radius);
        ctx.clip();
      }
      drawFitted(ctx, img, img.naturalWidth || img.width, img.naturalHeight || img.height,
        layer.x ?? 0, layer.y ?? 0, w, h, layer.fit ?? 'cover');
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
      const duration = Math.max(0.01, video.duration || 0.01);
      const time = layer.loop && duration > 0.05
        ? (layer.time % duration)
        : Math.min(layer.time, Math.max(0, duration - 0.001));
      if (Math.abs(video.currentTime - time) > 0.0001) {
        await until(video, 'seeked', () => { video.currentTime = time; }, asset.name, decoder.signal);
      }
      const w = layer.width ?? width, h = layer.height ?? height;
      if (layer.radius > 0) {
        roundedRectPath(ctx, layer.x ?? 0, layer.y ?? 0, w, h, layer.radius);
        ctx.clip();
      }
      drawFitted(ctx, video, video.videoWidth || w, video.videoHeight || h,
        layer.x ?? 0, layer.y ?? 0, w, h, layer.fit ?? 'fill');
    }
    spritesPending = true;
  }

  function isFastRect(layer) {
    return layer.kind === 'shape' && !layer.points?.length && !layer.gradient && !layer.stroke &&
      (layer.opacity ?? 1) >= 0.999 && (layer.scale ?? 1) === 1 && !layer.rotation && !layer.clipRect;
  }

  async function draw(canvas, number, token) {
    if (token !== serial || disposed) return false;
    const snapshot = await sample(number);
    if (token !== serial || disposed) return false;
    spritesPending = false;
    if (options.transparentBackground) wasm.ms_clear_transparent(handle);
    else wasm.ms_clear(handle, rgb(snapshot.background));
    for (const layer of snapshot.layers) {
      if (isFastRect(layer)) {
        flushSprites();
        wasm.ms_rect(handle, layer.x, layer.y, layer.width, layer.height, layer.radius ?? 0, rgb(layer.color));
      } else {
        ctx.save();
        try { await sprite(layer); }
        finally { ctx.restore(); }
      }
      if (token !== serial || disposed) return false;
    }
    flushSprites();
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
    for (const {revoke, url} of images.values()) {
      if (revoke) URL.revokeObjectURL(url);
    }
    images.clear();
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
