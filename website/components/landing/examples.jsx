'use client';
import {useEffect, useRef, useState} from 'react';
import {ArrowUpRight} from 'lucide-react';
import {crystalOrbitExample, showcaseExamples} from '@/lib/editor/showcase.mjs';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {githubRecapExample} from './data';

function ExampleCard({item, locale, editLabel, action}) {
  const video = useRef(null);
  const [playing,setPlaying] = useState(false);
  function play() {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.current?.play().catch(()=>{});
  }
  function stop() {
    video.current?.pause();
    setPlaying(false);
  }
  return <a href={localizedPath(locale,item.href ?? '/editor/new?example='+item.id)} aria-label={editLabel ? formatMessage(editLabel,{title:item.title}) : item.title+' · '+action}
    onMouseEnter={play} onMouseLeave={stop} onFocus={play} onBlur={stop}
    className="group block overflow-hidden rounded-xl border bg-card transition-colors hover:border-brand focus-visible:outline-brand">
    <div className="relative aspect-video overflow-hidden bg-black">
      {item.poster ? <img className="absolute inset-0 size-full object-contain" src={item.poster} alt="" loading="lazy"/>
        : <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_bottom,#233575,#080c1a)] px-6 text-center font-pixel text-2xl text-white">{item.title}</div>}
      {!item.href && <video ref={video} onPlaying={()=>setPlaying(true)} onPause={()=>setPlaying(false)} muted loop playsInline preload="none"
        src={'/showcase/'+item.id+'.mp4'} className={'absolute inset-0 size-full object-contain '+(playing?'opacity-100':'opacity-0')}/>}
    </div>
    <div className="flex items-center justify-between gap-2 p-4">
      <div><p className="font-mono text-[10px] text-muted-foreground">{action ?? item.author}</p>
        <h3 className="mt-1 text-base font-medium leading-snug">{item.title}</h3></div>
      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground group-hover:text-brand" aria-hidden="true"/>
    </div>
  </a>;
}

export function ShowcaseCards({items, locale, editLabel, action}) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
    {items.map(item=><ExampleCard key={item.id} item={item} locale={locale} editLabel={editLabel} action={action}/>)}
  </div>;
}

const featuredCount = 9;
const featuredVideos = showcaseExamples.filter(item => item !== crystalOrbitExample);

function usePublishedExamples() {
  const [apps,setApps] = useState([]);
  useEffect(() => {
    let controller;
    function refresh() {
      controller?.abort();
      controller = new AbortController();
      const {signal} = controller;
      fetch('/api/apps/examples', {signal,cache:'no-store'})
        .then(response => response.ok ? response.json() : [])
        .then(items => {if (!signal.aborted) setApps(items);})
        .catch(() => {});
    }
    refresh();
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return apps;
}

export function FullExamples({locale,site}) {
  const apps = usePublishedExamples();
  return <div className="mx-auto grid max-w-6xl gap-10 px-5 py-12">
    <h1 className="font-pixel text-4xl sm:text-5xl">{site.examples}</h1>
    <section className="grid gap-4" aria-label={site.apps}>
      <h2 className="text-xl font-semibold">{site.apps}</h2>
      <ShowcaseCards items={[githubRecapExample,...apps]} locale={locale} action={site.runApp}/>
    </section>
    <section className="grid gap-4" aria-label={site.editVideo}>
      <ShowcaseCards items={showcaseExamples} locale={locale} action={site.editVideo} editLabel={site.editExample}/>
      <a href="/examples/showcase-licenses.txt" className="text-xs text-muted-foreground underline">{site.licenses}</a>
    </section>
  </div>;
}

export function Examples({locale, copy, site, children}) {
  const [app] = usePublishedExamples();
  const videos = featuredVideos.slice(0, featuredCount - 1 - (app ? 1 : 0));
  return <section id="examples" className="scroll-mt-[var(--site-header-height)] border-y bg-card/35 py-16 sm:py-20">
    <div className="mx-auto max-w-6xl px-5">
      <div className="mb-8"><h2 className="font-pixel text-3xl sm:text-5xl">{copy.featuredExamples}</h2>
        <p className="mt-3 text-muted-foreground">{copy.featuredExamplesDescription}</p></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <ExampleCard item={githubRecapExample} locale={locale} action={site.runApp}/>
        {videos.map(item => <ExampleCard key={item.id} item={item} locale={locale} editLabel={site.editExample} action={site.editVideo}/>)}
        {app && <ExampleCard item={app} locale={locale} action={site.runApp}/>}
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <a className="inline-flex rounded-md border px-4 py-2 text-sm font-medium hover:bg-accent" href={localizedPath(locale,'/examples')}>{site.showMore}</a>
        <a href="/examples/showcase-licenses.txt" className="text-xs text-muted-foreground underline">{site.licenses}</a>
      </div>
      {children}
    </div>
  </section>;
}
