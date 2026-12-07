'use client';
import {useEffect,useRef,useState} from 'react';
import {assetBase} from '@motionswift/wasm';
import {showcaseRuntime} from '@/lib/editor/showcase-frame.mjs';

export function CrystalOrbitPreview({example,copy}) {
  const {id,width,height,fps,durationInFrames,poster} = example;
  const canvas = useRef(null);
  const [visible,setVisible] = useState(false);
  const [status,setStatus] = useState('loading');
  const [frameRate,setFrameRate] = useState(null);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) {
      setFrameRate(null);
      return;
    }
    const target = canvas.current;
    const motion = matchMedia('(prefers-reduced-motion: no-preference)');
    const sampler = new Worker(showcaseRuntime);
    const raster = new Worker(new URL('../../lib/editor/showcase-wasm-worker.mjs', import.meta.url), {type:'module'});
    let animation = null, drawing = false, ready = false, started = null, displayed = null;
    let measuredAt = null, framesDrawn = 0;
    setStatus(current => current === 'error' ? 'loading' : current);

    function schedule() {
      if (ready && !drawing && animation === null && !document.hidden) animation = requestAnimationFrame(draw);
    }

    function draw(now) {
      animation = null;
      if (document.hidden) return;
      started ??= now;
      const frame = motion.matches ? Math.floor((now-started)*fps/1000) % durationInFrames : 0;
      if (frame === displayed) {
        if (motion.matches) schedule();
        return;
      }
      drawing = true;
      sampler.postMessage({composition:id,frame,output:'scene3d'});
    }

    function resetPlayback() {
      started = null;
      measuredAt = null;
      framesDrawn = 0;
      setFrameRate(null);
      schedule();
    }

    function measureFrame() {
      const now = performance.now();
      if (measuredAt === null) {
        measuredAt = now;
        return;
      }
      framesDrawn++;
      const elapsed = now - measuredAt;
      if (elapsed >= 1000) {
        setFrameRate(1000*framesDrawn/elapsed);
        measuredAt = now;
        framesDrawn = 0;
      }
    }

    function fail() {
      ready = false;
      if (animation !== null) cancelAnimationFrame(animation);
      sampler.terminate();
      raster.terminate();
      setStatus('error');
      setFrameRate(null);
    }

    sampler.onmessage = ({data}) => {
      if (!data.scene) return fail();
      raster.postMessage(data);
    };
    raster.onmessage = ({data}) => {
      if (data.error) return fail();
      if (data.ready) ready = true;
      else {
        target.getContext('2d').putImageData(new ImageData(data.pixels,width,height),0,0);
        if (displayed === null) setStatus('ready');
        displayed = data.frame;
        target.dataset.frame = String(displayed);
        if (motion.matches && !document.hidden) measureFrame();
        drawing = false;
      }
      if (motion.matches || displayed !== 0) schedule();
    };
    sampler.onerror = fail;
    raster.onerror = fail;
    document.addEventListener('visibilitychange',resetPlayback);
    motion.addEventListener('change',resetPlayback);
    const binary = new URL('renderer.wasm', new URL(assetBase, document.baseURI)).href;
    raster.postMessage({binary,width,height});
    return () => {
      if (animation !== null) cancelAnimationFrame(animation);
      document.removeEventListener('visibilitychange',resetPlayback);
      motion.removeEventListener('change',resetPlayback);
      sampler.terminate();
      raster.terminate();
    };
  }, [visible,id,width,height,fps,durationInFrames]);

  return <figure className="relative aspect-video w-full overflow-hidden bg-black" aria-busy={status === 'loading'}>
    {status !== 'ready' && <img src={poster} alt="" loading="lazy" className="absolute inset-0 size-full object-cover"/>}
    <canvas ref={canvas} width={width} height={height} role="img" aria-label={copy.crystalPreview}
      className={'relative block size-full '+(status === 'ready' ? '' : 'opacity-0')}/>
    {status === 'ready' && <output aria-label={copy.heroFrameRate} aria-live="off"
      className="pointer-events-none absolute end-2 top-2 rounded-md bg-black/75 px-2 py-1 font-mono text-xs text-white tabular-nums">
      {frameRate === null ? '—' : frameRate.toFixed(1)} fps
    </output>}
    {status === 'error' && <p role="status" className="absolute inset-x-3 bottom-3 rounded-lg bg-black/85 p-2 text-sm text-white">
      {copy.crystalError}
    </p>}
  </figure>;
}
