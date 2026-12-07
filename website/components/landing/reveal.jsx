'use client';
import {motion, useReducedMotion} from 'motion/react';

// Fades a block up the first time it scrolls into view.
export function Reveal({children, delay = 0, y = 24, className, as = 'div'}) {
  const reduce = useReducedMotion();
  const Tag = motion[as];
  return <Tag className={className} initial={reduce ? false : {opacity: 0, y}} whileInView={{opacity: 1, y: 0}}
    viewport={{once: true, margin: '-80px'}} transition={{duration: 0.7, delay, ease: [0.22, 1, 0.36, 1]}}>{children}</Tag>;
}

export function SectionHeading({eyebrow, title, children, align = 'center'}) {
  const left = align === 'left';
  return <Reveal className={left ? 'max-w-2xl' : 'mx-auto max-w-2xl text-center'}>
    <p className={'flex items-center gap-2 font-mono text-[11px] font-medium tracking-[0.2em] text-muted-foreground uppercase' + (left ? '' : ' justify-center')}>
      <span className="size-2 rounded-[2px] bg-brand-2" aria-hidden="true"/>{eyebrow}
    </p>
    <h2 className="mt-4 font-pixel text-3xl text-balance sm:text-5xl">{title}</h2>
    {children && <p className="mt-4 text-pretty text-muted-foreground">{children}</p>}
  </Reveal>;
}
