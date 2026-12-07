'use client';
import {useRef, useState} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {crystalOrbitExample, showcaseExamples} from '@/lib/editor/showcase.mjs';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';

function ExampleCard({item, locale, editLabel}) {
  const video = useRef(null);
  const [playing,setPlaying] = useState(false);
  function play() {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.current.play().catch(()=>{});
  }
  function stop() {
    video.current.pause();
    setPlaying(false);
  }
  return <a href={localizedPath(locale,'/editor/new?example='+item.id)} aria-label={formatMessage(editLabel,{title:item.title})}
    onMouseEnter={play} onMouseLeave={stop} onFocus={play} onBlur={stop}
    className="group block overflow-hidden rounded-xl border bg-card transition-colors hover:border-brand focus-visible:outline-brand">
    <div className="relative aspect-video overflow-hidden bg-black">
      <img className="absolute inset-0 size-full object-contain" src={item.poster} alt="" loading="lazy"/>
      <video ref={video} onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} muted loop playsInline preload="none"
        src={'/showcase/'+item.id+'.mp4'} className={'absolute inset-0 size-full object-contain '+(playing?'opacity-100':'opacity-0')}/>
    </div>
    <div className="flex items-center justify-between gap-2 p-4">
      <div><p className="font-mono text-[10px] text-muted-foreground">{item.author}</p>
        <h3 className="mt-1 text-base font-medium leading-snug">{item.title}</h3></div>
      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-brand" aria-hidden="true"/>
    </div>
  </a>;
}

export function ShowcaseCards({items, locale, editLabel}) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {items.map(item=><ExampleCard key={item.id} item={item} locale={locale} editLabel={editLabel}/>)}
  </div>;
}

export function Examples({locale, copy, site, children}) {
  return <section id="examples" className="scroll-mt-[var(--site-header-height)] border-y bg-card/35 py-16 sm:py-20">
    <div className="mx-auto max-w-6xl px-5">
      <div className="mb-8"><h2 className="font-pixel text-3xl sm:text-5xl">{copy.openSource}</h2>
        <p className="mt-3 text-muted-foreground">{copy.openSourceDescription}</p></div>
      <ShowcaseCards items={showcaseExamples.filter(item => item !== crystalOrbitExample)} locale={locale} editLabel={site.editExample}/>
      <a href="/examples/showcase-licenses.txt" className="mt-5 inline-block text-xs text-muted-foreground underline">{site.licenses}</a>
      {children}
    </div>
  </section>;
}
