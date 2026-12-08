'use client';
import {motion, useReducedMotion} from 'motion/react';
import {Boxes, Code, Cpu, Globe, Layers, Server} from 'lucide-react';
import {Reveal, SectionHeading} from './reveal';

const features = copy => [
  {icon: Code, title: 'React TSX', tag: 'useCurrentFrame · spring · Sequence'},
  {icon: Cpu, title: 'Skia + Metal', tag: 'IOSurface → VideoToolbox'},
  {icon: Layers, title: copy.swiftEditor, tag: copy.timelineInspector},
  {icon: Boxes, title: 'three.js + USDZ', tag: '@remotion/three'},
  {icon: Server, title: 'Linux CLI', tag: 'amd64 · arm64'},
  {icon: Globe, title: copy.browserWasm, tag: copy.studioPreview},
];

// A compact pipeline diagram: source → compiler → renderer → targets.
function Pipeline({copy}) {
  const reduce = useReducedMotion();
  const steps = ['TSX', copy.compiler, 'Skia', ['MP4', 'SwiftUI', 'WASM']];
  return <div aria-label={copy.pipeline} role="img"
    className="flex items-center justify-center gap-2 overflow-x-auto py-2 font-mono text-xs sm:gap-3">
    {steps.map((step, i) => <div key={i} className="flex items-center gap-2 sm:gap-3">
      {i > 0 && <span className="relative h-px w-6 overflow-hidden bg-border sm:w-14">
        <motion.span className="absolute inset-y-0 w-3 bg-brand motion-reduce:hidden" animate={reduce ? undefined : {left: ['-20%', '110%']}}
          transition={{duration: 1.4, repeat: Infinity, ease: 'linear', delay: i * 0.3}}/>
      </span>}
      {Array.isArray(step)
        ? <div className="flex flex-col gap-1.5">{step.map(s => <span key={s} className="rounded-md border bg-card px-2.5 py-1">{s}</span>)}</div>
        : <span className={'rounded-md px-3 py-2 ' + (i === 2 ? 'bg-brand-2 text-ink' : 'border bg-card')}>{step}</span>}
    </div>)}
  </div>;
}

export function Features({copy}) {
  return <section id="features" className="scroll-mt-20 py-24">
    <div className="mx-auto max-w-6xl px-5">
      <SectionHeading eyebrow={copy.stack} title={copy.features}/>
      <Reveal className="mt-10"><Pipeline copy={copy}/></Reveal>
      <div className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border md:grid-cols-3">
        {features(copy).map(({icon: Icon, title, tag}, i) => <Reveal key={title} delay={(i % 3) * 0.06} className="group bg-card p-6 transition-colors hover:bg-accent">
          <Icon className="size-5 text-brand transition-transform group-hover:-translate-y-0.5" aria-hidden="true"/>
          <h3 className="mt-6 font-pixel text-lg">{title}</h3>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">{tag}</p>
        </Reveal>)}
      </div>
    </div>
  </section>;
}
