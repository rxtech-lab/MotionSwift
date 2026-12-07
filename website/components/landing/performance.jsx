'use client';
import {useState} from 'react';
import {motion, useReducedMotion} from 'motion/react';
import {ArrowRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Reveal, SectionHeading} from './reveal';
import {clips} from './data';

const max = Math.ceil(Math.max(...clips.map(c => c.remotion)) / 5) * 5;
const meanSSIM = clips.reduce((sum, c) => sum + c.ssim, 0) / clips.length;
const ticks = Array.from({length: max / 5 + 1}, (_, i) => i * 5);
const series = [
  {key: 'remotion', label: 'Remotion · Chrome', tone: 'bg-series-a'},
  {key: 'motionswift', label: 'MotionSwift · Metal', tone: 'bg-series-b'},
];

function Legend() {
  return <div className="flex flex-wrap gap-4 text-xs">
    {series.map(s => <span key={s.key} className="flex items-center gap-2"><span className={'size-2.5 rounded-[3px] ' + s.tone}/>{s.label}</span>)}
  </div>;
}

function TimeChart() {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(null);
  return <div className="relative">
    <div className="grid grid-cols-[minmax(0,140px)_1fr_56px] gap-x-4 max-sm:grid-cols-[minmax(0,96px)_1fr_48px]">
      <div/>
      <div className="relative h-5 font-mono text-[10px] text-muted-foreground" aria-hidden="true">
        {ticks.map(t => <span key={t} className="absolute -translate-x-1/2" style={{left: (t / max) * 100 + '%'}}>{t}s</span>)}
      </div>
      <div className="text-right font-mono text-[10px] text-muted-foreground">speedup</div>
      {clips.map((c, i) => <div key={c.name} className="col-span-3 grid grid-cols-subgrid items-center border-t py-3">
        <span className="truncate font-mono text-xs">{c.name}</span>
        <div className="relative space-y-[2px]">
          {ticks.slice(1).map(t => <span key={t} aria-hidden="true" className="absolute inset-y-0 w-px bg-border" style={{left: (t / max) * 100 + '%'}}/>)}
          {series.map((s, j) => <div key={s.key} className="relative h-3.5"
            onPointerEnter={() => setHover({clip: c, series: s, i, j})} onPointerLeave={() => setHover(null)}>
            <motion.div className={'relative h-full origin-left rounded-r-[4px] ' + s.tone} style={{width: (c[s.key] / max) * 100 + '%'}}
              initial={reduce ? false : {scaleX: 0}} whileInView={{scaleX: 1}} viewport={{once: true, margin: '-40px'}}
              transition={{duration: 1, delay: i * 0.05 + j * 0.25, ease: [0.22, 1, 0.36, 1]}}/>
            {hover?.clip === c && hover.series === s && <div role="tooltip"
              className="pointer-events-none absolute bottom-full z-10 mb-1.5 rounded-md border bg-popover px-2.5 py-1.5 text-xs whitespace-nowrap shadow-lg"
              style={{left: `min(${(c[s.key] / max) * 100}%, calc(100% - 9rem))`}}>
              <span className="text-muted-foreground">{s.label}</span> <span className="font-mono font-medium tabular-nums">{c[s.key].toFixed(2)} s</span>
            </div>}
          </div>)}
        </div>
        <span className="text-right font-pixel text-lg tabular-nums">{(c.remotion / c.motionswift).toFixed(1)}×</span>
      </div>)}
    </div>
    <table className="sr-only">
      <caption>Export time in seconds per clip</caption>
      <thead><tr><th>Clip</th><th>Remotion</th><th>MotionSwift</th><th>SSIM</th></tr></thead>
      <tbody>{clips.map(c => <tr key={c.name}><td>{c.name}</td><td>{c.remotion}</td><td>{c.motionswift}</td><td>{c.ssim}</td></tr>)}</tbody>
    </table>
  </div>;
}

// SSIM on a 0.95–1.00 strip; 1.00 is a pixel-identical frame.
function Fidelity() {
  const lo = 0.95;
  const x = v => ((v - lo) / (1 - lo)) * 100;
  return <div aria-hidden="true" className="mb-10">
    <div className="relative mt-8 h-28">
      {[0.95, 0.96, 0.97, 0.98, 0.99, 1].map(t => <span key={t} className="absolute inset-y-0 w-px bg-border" style={{left: x(t) + '%'}}>
        <span className="absolute -bottom-5 -translate-x-1/2 font-mono text-[10px] text-muted-foreground">{t.toFixed(2)}</span>
      </span>)}
      {clips.map((c, i) => <span key={c.name} title={`${c.name}: SSIM ${c.ssim}`}
        className="group absolute size-3 -translate-x-1/2 rounded-full bg-series-b ring-2 ring-card"
        style={{left: x(c.ssim) + '%', top: 8 + i * 16}}>
        <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 font-mono text-[10px] whitespace-nowrap text-muted-foreground opacity-0 group-hover:opacity-100">{c.name} · {c.ssim}</span>
      </span>)}
    </div>
  </div>;
}

export function Performance() {
  return <section id="performance" className="scroll-mt-20 py-24">
    <div className="mx-auto max-w-6xl px-5">
      <SectionHeading eyebrow="Performance" title={<>Seconds, not <span className="text-brand">minutes</span></>}/>
      <div className="mt-12 grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Reveal className="rounded-2xl border bg-card p-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-medium">Export time, full-resolution H.264</h3>
            <Legend/>
          </div>
          <TimeChart/>
          <p className="mt-4 font-mono text-[10px] text-muted-foreground">Apple M4 Max · 8 workers · single cold run</p>
        </Reveal>
        <Reveal delay={0.1} className="flex flex-col rounded-2xl border bg-card p-6">
          <h3 className="text-sm font-medium">Pixel fidelity vs Remotion (SSIM)</h3>
          <p className="mt-1 font-pixel text-5xl text-brand-2 [.ms-site:not(.dark)_&]:text-foreground">{meanSSIM.toFixed(3)}<span className="ml-2 text-xl text-muted-foreground">mean</span></p>
          <Fidelity/>
          <Button asChild variant="outline" className="mt-auto rounded-lg"><a href="/benchmarks">Live CI benchmarks<ArrowRight/></a></Button>
        </Reveal>
      </div>
    </div>
  </section>;
}
