'use client';
import {motion, useReducedMotion} from 'motion/react';
import {Reveal, SectionHeading} from './reveal';
import {scenes} from './data';

export function Scenes() {
  const reduce = useReducedMotion();
  return <section className="py-24">
    <div className="mx-auto max-w-6xl px-5">
      <SectionHeading eyebrow="3D" title={<>three.js on Metal. <span className="text-brand">11.5×</span></>}/>
      <div className="mt-14 grid gap-4 md:grid-cols-3">
        {scenes.map((s, i) => <Reveal key={s.src} delay={i * 0.1}>
          <motion.figure whileHover={reduce ? undefined : {y: -6}} transition={{type: 'spring', stiffness: 300, damping: 22}}
            className="group overflow-hidden rounded-2xl border bg-card p-1.5">
            <div className="overflow-hidden rounded-xl">
              <img src={s.src} alt={`${s.title} 3D scene rendered by MotionSwift`} loading="lazy" className="aspect-video w-full object-cover transition-transform duration-700 group-hover:scale-105"/>
            </div>
            <figcaption className="px-2.5 pt-2.5 pb-1.5 font-mono text-xs">{s.title}</figcaption>
          </motion.figure>
        </Reveal>)}
      </div>
    </div>
  </section>;
}
