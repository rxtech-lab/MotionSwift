'use client';
import {ArrowRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Separator} from '@/components/ui/separator';
import {GitHubIcon} from './github-icon';
import {Logo} from './site-header';
import {Reveal} from './reveal';
import {repositoryURL, docsURL} from './data';

export function CallToAction() {
  return <section className="px-5 pb-28">
    <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-2xl border bg-card px-6 py-20 text-center">
      <div aria-hidden="true" className="bg-columns absolute inset-0"/>
      <div className="relative">
        <h2 className="mx-auto max-w-2xl font-pixel text-3xl text-balance sm:text-5xl">Render <span className="text-brand">natively</span>.</h2>
        <p className="mt-4 font-mono text-xs text-muted-foreground">MIT · open source</p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="h-11 rounded-lg px-6"><a href={repositoryURL}><GitHubIcon className="size-4"/>Star on GitHub</a></Button>
          <Button asChild size="lg" variant="outline" className="h-11 rounded-lg px-6"><a href={docsURL}>Read the docs<ArrowRight/></a></Button>
        </div>
      </div>
    </Reveal>
  </section>;
}

export function SiteFooter() {
  return <footer className="mx-auto max-w-6xl px-5 pb-12">
    <Separator/>
    <div className="flex flex-wrap items-center justify-between gap-4 pt-8 text-sm text-muted-foreground">
      <span className="flex items-center gap-2.5 font-medium text-foreground"><Logo className="size-6 text-xs"/>MotionSwift</span>
      <nav aria-label="Footer" className="flex flex-wrap gap-6">
        <a className="hover:text-foreground" href="/benchmarks">Benchmarks</a>
        <a className="hover:text-foreground" href={repositoryURL + '/blob/main/docs/compatibility.md'}>Compatibility</a>
        <a className="hover:text-foreground" href={repositoryURL}>GitHub</a>
      </nav>
      <span>MIT License</span>
    </div>
  </footer>;
}
