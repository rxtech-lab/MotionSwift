'use client';
import {useEffect, useRef, useState} from 'react';
import {motion, useReducedMotion} from 'motion/react';
import {ArrowRight, Pause, Play} from 'lucide-react';
import {loadProject} from '@motionswift/wasm';
import {Button} from '@/components/ui/button';
import {CopyCommand} from './copy-command';
import {useTheme} from './theme';
import {installCommand} from './data';
import {FPS, HEIGHT, WIDTH, heroProject} from './hero-scene';

const ease = [0.22, 1, 0.36, 1];
const rise = i => ({initial: {opacity: 0, y: 20}, animate: {opacity: 1, y: 0}, transition: {duration: 0.7, delay: 0.15 + i * 0.1, ease}});
const STILL = 120;

function LiveCanvas() {
  const canvas = useRef(null);
  const theme = useTheme();
  const reduce = useReducedMotion();
  const [playing, setPlaying] = useState(true);
  const [status, setStatus] = useState({state: 'loading'});
  const [stats, setStats] = useState({frame: 0, ms: 0});
  const live = useRef({theme, playing, visible: true});
  live.current.theme = theme;
  live.current.playing = playing && !reduce;

  useEffect(() => {
    const controller = new AbortController();
    const id = 'hero-' + Math.random().toString(36).slice(2);
    let renderer, raf = 0, revision = 0, nextFrame = 0, last = 0, busy = false, drawnTheme = null, samples = [];
    const observer = new IntersectionObserver(([entry]) => { live.current.visible = entry.isIntersecting; });
    observer.observe(canvas.current);

    async function draw(frame) {
      busy = true;
      const started = performance.now();
      const theme = live.current.theme;
      try {
        renderer.applyRevision(heroProject(id, ++revision, frame, theme));
        await renderer.renderFrame(canvas.current, 0);
        drawnTheme = theme;
        samples = [...samples.slice(-29), performance.now() - started];
        if (frame % 3 === 0 || !live.current.playing) setStats({frame, ms: samples.reduce((a, b) => a + b, 0) / samples.length});
      } catch (error) {
        if (!controller.signal.aborted) setStatus({state: 'error', message: error.message});
      } finally { busy = false; }
    }

    function loop(now) {
      raf = requestAnimationFrame(loop);
      if (busy || !renderer || !live.current.visible || document.hidden) return;
      const {playing} = live.current;
      if (playing && now - last >= 1000 / FPS) {
        last = now;
        draw(nextFrame++);
      } else if (!playing && drawnTheme !== live.current.theme) {
        if (nextFrame === 0) nextFrame = STILL + 1;
        draw(nextFrame - 1);
      }
    }

    loadProject(heroProject(id, 0, 0, live.current.theme), {signal: controller.signal}).then(r => {
      if (controller.signal.aborted) return;
      renderer = r;
      setStatus({state: 'ready'});
      raf = requestAnimationFrame(loop);
    }).catch(error => { if (!controller.signal.aborted) setStatus({state: 'error', message: error.message}); });

    return () => { controller.abort(); cancelAnimationFrame(raf); observer.disconnect(); };
  }, []);

  return <figure className="relative overflow-hidden rounded-2xl border bg-background shadow-[0_30px_80px_-30px_rgb(0_0_0/0.45)]">
    <canvas ref={canvas} width={WIDTH} height={HEIGHT} className="block aspect-video w-full" role="img"
      aria-label="MotionSwift title animation rendered live in your browser by the MotionSwift WebAssembly renderer"/>
    {status.state !== 'ready' && <div role="status" className="absolute inset-0 grid place-items-center font-mono text-xs text-muted-foreground">
      {status.state === 'loading' ? 'Loading WASM renderer…' : status.message}
    </div>}
    <figcaption className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
      <Button variant="ghost" size="icon-xs" className="motion-reduce:hidden" onClick={() => setPlaying(p => !p)} aria-label={playing ? 'Pause animation' : 'Play animation'}>
        {playing ? <Pause/> : <Play/>}
      </Button>
      <span className="flex items-center gap-2">
        <span className={'size-2 rounded-full ' + (status.state === 'ready' ? 'bg-brand-2 animate-pulse' : 'bg-muted-foreground')} aria-hidden="true"/>
        WASM · live in your browser
      </span>
      <span className="tabular-nums">frame {String(stats.frame).padStart(3, '0')}</span>
      <span className="tabular-nums">{stats.ms.toFixed(1)} ms/frame</span>
      <span className="ml-auto max-sm:hidden">{WIDTH} × {HEIGHT} · {FPS} fps</span>
    </figcaption>
  </figure>;
}

export function Hero() {
  return <section className="relative isolate overflow-hidden pt-10 pb-24 sm:pt-14">
    <div aria-hidden="true" className="bg-columns pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]"/>
    <div className="mx-auto max-w-6xl px-5">
      <motion.div {...rise(0)}><LiveCanvas/></motion.div>
      <div className="mt-10 grid items-end gap-8 lg:grid-cols-[1.2fr_1fr]">
        <motion.h1 {...rise(1)} className="font-pixel text-4xl leading-[1.05] text-balance sm:text-6xl">
          Remotion code.<br/><span className="text-brand">Native speed.</span>
        </motion.h1>
        <motion.div {...rise(2)} className="space-y-3">
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-11 rounded-lg px-5"><a href="#install">Install MotionSwift<ArrowRight/></a></Button>
            <Button asChild size="lg" variant="outline" className="h-11 rounded-lg px-5"><a href="#examples">Explore examples</a></Button>
          </div>
          <CopyCommand command={installCommand}/>
        </motion.div>
      </div>
    </div>
  </section>;
}
