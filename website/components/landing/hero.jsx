'use client';
import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {loadProject} from '@motionswift/wasm';
import {Pause, Play} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {FPS, HEIGHT, LOOP_FRAMES, WIDTH, captionFonts, heroFrame} from '@/compositions/hero-scene';
import {useTheme} from './theme';

const reducedMotionQuery = '(prefers-reduced-motion: reduce)';
const allowsMotion = () => !matchMedia(reducedMotionQuery).matches;
const serverAllowsMotion = () => false;

function watchMotion(onChange) {
  const query = matchMedia(reducedMotionQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function heroProject(revision, {background, shapes}) {
  const layers = shapes.map((shape, index) => ({
    ...shape, id: `shape-${index}`, name: `Shape ${index + 1}`,
    kind: 'shape', from: 0, duration: 1, expressions: {},
  }));
  return {
    version: 1, id: 'landing-hero', name: 'MotionSwift hero', width: WIDTH, height: HEIGHT,
    fps: FPS, revision, playhead: 0, assets: [],
    scenes: [{id: 'hero', name: 'Hero', composition: 'Blank', duration: 1, background, layers}],
  };
}

function drawCaptions(canvas, locale, {captionBox, captionLines}) {
  if (!captionLines.length) return;
  const {left, top, width, height} = captionBox;
  const context = canvas.getContext('2d');
  context.save();
  context.beginPath();
  context.rect(left, top, width, height);
  context.clip();
  context.font = `600 34px ${captionFonts[locale]}`;
  context.textBaseline = 'middle';
  for (const {caption, color, y} of captionLines) {
    context.fillStyle = color;
    context.fillText(caption, left, top + height / 2 + y, width);
  }
  context.restore();
}

function HeroCanvas({locale, copy}) {
  const theme = useTheme();
  const animate = useSyncExternalStore(watchMotion, allowsMotion, serverAllowsMotion);
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState(null);
  const [frameRate, setFrameRate] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const canvas = useRef(null);
  const scheduleFrame = useRef(null);
  const playback = useRef({theme, playing: false});
  const {heroCaptionCompatibility, heroCaptionEditor} = copy;

  useEffect(() => {
    playback.current = {theme, playing: animate && !paused};
    scheduleFrame.current?.();
  }, [theme, animate, paused]);

  useEffect(() => {
    const controller = new AbortController();
    const {signal} = controller;
    const target = canvas.current;
    const captions = [heroCaptionCompatibility, heroCaptionEditor];
    let renderer;
    let request = null;
    let inView = false;
    let drawing = false;
    let elapsed = 0;
    let previousTime = null;
    let paintedFrame = null;
    let paintedTheme;
    let revision = 0;
    let sampleStarted = null;
    let framesDrawn = 0;

    const canPlay = () => playback.current.playing && inView && !document.hidden;

    function schedule() {
      const playing = canPlay();
      if (!playing) {
        previousTime = null;
        if (sampleStarted !== null) {
          sampleStarted = null;
          framesDrawn = 0;
          setFrameRate(null);
        }
      }
      if (!renderer || signal.aborted || document.hidden || request !== null || drawing) return;
      if (playing || paintedFrame === null || paintedTheme !== playback.current.theme) {
        request = requestAnimationFrame(draw);
      }
    }

    function fail() {
      if (signal.aborted) return;
      controller.abort();
      setStatus('error');
      setFrameRate(null);
    }

    function measureFrame() {
      const now = performance.now();
      if (sampleStarted === null) {
        sampleStarted = now;
        return;
      }
      framesDrawn++;
      const duration = now - sampleStarted;
      if (duration < 1000) return;
      setFrameRate(framesDrawn * 1000 / duration);
      sampleStarted = now;
      framesDrawn = 0;
    }

    async function draw(now) {
      request = null;
      if (document.hidden) return;
      const {theme} = playback.current;
      if (canPlay()) {
        if (previousTime !== null) elapsed += now - previousTime;
        previousTime = now;
      }
      const frame = Math.floor(elapsed * FPS / 1000) % LOOP_FRAMES;
      if (frame === paintedFrame && theme === paintedTheme) {
        schedule();
        return;
      }

      drawing = true;
      try {
        const scene = heroFrame(frame, {theme, locale, captions});
        renderer.applyRevision(heroProject(++revision, scene));
        if (await renderer.renderFrame(target, 0) && !signal.aborted) {
          drawCaptions(target, locale, scene);
          target.dataset.frame = String(frame);
          if (paintedFrame === null) setStatus('ready');
          if (frame !== paintedFrame && canPlay()) measureFrame();
          paintedFrame = frame;
          paintedTheme = theme;
        }
      } catch {
        fail();
      } finally {
        drawing = false;
        schedule();
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      schedule();
    });
    observer.observe(target);
    document.addEventListener('visibilitychange', schedule);
    scheduleFrame.current = schedule;
    setStatus('loading');
    setFrameRate(null);
    delete target.dataset.frame;
    const initial = heroFrame(0, {theme: playback.current.theme, locale, captions});
    loadProject(heroProject(revision, initial), {signal}).then(loaded => {
      renderer = loaded;
      schedule();
    }).catch(fail);

    return () => {
      controller.abort();
      if (request !== null) cancelAnimationFrame(request);
      observer.disconnect();
      document.removeEventListener('visibilitychange', schedule);
      scheduleFrame.current = null;
    };
  }, [locale, heroCaptionCompatibility, heroCaptionEditor, attempt]);

  return <figure className="relative overflow-hidden rounded-2xl border bg-background shadow-[0_30px_80px_-30px_rgb(0_0_0/0.45)]">
    <div className="relative">
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} className="block aspect-video w-full"
        role="img" aria-label={copy.heroAnimation}/>
      <noscript><p className="absolute inset-0 grid place-content-center px-5 text-center font-pixel text-2xl sm:text-4xl">
        {copy.heroSource} {copy.heroSpeed}
      </p></noscript>
      {status === 'loading' && <p role="status" className="absolute inset-0 grid place-content-center text-sm text-muted-foreground">
        {copy.heroLoading}
      </p>}
      {status === 'error' && <div className="absolute inset-x-3 bottom-3 flex flex-wrap items-center gap-3 rounded-md bg-background/90 px-3 py-2 text-sm">
        <span role="status">{copy.heroRenderError}</span>
        <Button type="button" variant="outline" size="sm" onClick={() => setAttempt(count => count + 1)}>{copy.heroRetry}</Button>
      </div>}
    </div>
    <figcaption className="flex min-h-11 items-center gap-2 border-t px-3 py-2.5 font-mono text-[11px] text-muted-foreground sm:gap-5 sm:px-4">
      {animate && <Button type="button" variant="ghost" size="icon-xs" disabled={status !== 'ready'}
        onClick={() => setPaused(value => !value)} aria-label={paused ? copy.play : copy.pause}>
        {paused ? <Play/> : <Pause/>}
      </Button>}
      <span>{copy.heroLiveRender}</span>
      <span className="ml-auto flex shrink-0 items-center gap-3">
        <span className="max-sm:hidden">{WIDTH} × {HEIGHT}</span>
        {animate && <output aria-label={copy.heroFrameRate} aria-live="off" className="min-w-[8ch] text-right text-foreground tabular-nums">
          {frameRate === null ? '—' : frameRate.toFixed(1)} fps
        </output>}
      </span>
    </figcaption>
  </figure>;
}

export function Hero({locale, copy}) {
  return <section className="relative isolate overflow-hidden pt-8 pb-16 sm:pt-12 sm:pb-20">
    <div aria-hidden="true" className="bg-columns pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"/>
    <div className="mx-auto max-w-6xl px-5">
      <h1 className="sr-only">{copy.heroSource} {copy.heroSpeed}</h1>
      <HeroCanvas locale={locale} copy={copy}/>
    </div>
  </section>;
}
