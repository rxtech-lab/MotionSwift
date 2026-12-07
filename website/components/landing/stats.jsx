'use client';
import {useEffect, useRef} from 'react';
import {animate, motion, useInView, useReducedMotion} from 'motion/react';
import {Reveal} from './reveal';
import {stats} from './data';

function Counter({value, decimals, suffix}) {
  const ref = useRef(null);
  const inView = useInView(ref, {once: true, margin: '-60px'});
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!inView) return;
    const node = ref.current;
    if (reduce) { node.textContent = value.toFixed(decimals) + suffix; return; }
    const controls = animate(0, value, {duration: 1.6, ease: [0.16, 1, 0.3, 1], onUpdate: v => { node.textContent = v.toFixed(decimals) + suffix; }});
    return () => controls.stop();
  }, [inView, reduce, value, decimals, suffix]);
  return <span ref={ref} className="tabular-nums">{value.toFixed(decimals) + suffix}</span>;
}

function Bar({label, width, tone, delay}) {
  const reduce = useReducedMotion();
  return <div className="grid grid-cols-[76px_1fr] items-center gap-2">
    <span className="font-mono text-[10px] text-muted-foreground">{label}</span>
    <div className="h-2">
      <motion.div className={'h-full rounded-r-[4px] ' + tone} style={{width: width * 100 + '%'}}
        initial={reduce ? false : {scaleX: 0}} whileInView={{scaleX: 1}} viewport={{once: true}}
        transition={{duration: 1, delay, ease: [0.22, 1, 0.36, 1]}} />
    </div>
  </div>;
}

export function Stats() {
  return <section aria-label="Headline results" className="border-y bg-card/60">
    <div className="mx-auto grid max-w-6xl grid-cols-2 lg:grid-cols-4">
      {stats.map((s, i) => <Reveal key={s.label} delay={i * 0.08} className="border-border px-6 py-9 not-last:border-r max-lg:nth-2:border-r-0 max-lg:nth-[-n+2]:border-b">
        <p className="font-pixel text-4xl text-brand sm:text-5xl"><Counter {...s}/></p>
        <p className="mt-2 text-sm font-medium">{s.label}</p>
        <div className="mt-5 space-y-1.5 [&_div]:origin-left" role="img"
          aria-label={`${s.unit}: Remotion 100%, MotionSwift ${(s.ratio * 100).toFixed(1)}%`}>
          <Bar label="Remotion" width={1} tone="bg-series-a" delay={0.2 + i * 0.08}/>
          <Bar label="MotionSwift" width={s.ratio} tone="bg-series-b" delay={0.5 + i * 0.08}/>
        </div>
      </Reveal>)}
    </div>
  </section>;
}
