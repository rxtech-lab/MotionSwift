'use client';
import {ArrowRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {Separator} from '@/components/ui/separator';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {GitHubIcon} from './github-icon';
import {Logo} from './site-header';
import {Reveal} from './reveal';
import {repositoryURL, docsURL} from './data';

export function CallToAction({locale, copy}) {
  const title = formatMessage(copy.finalTitle, {native: copy.native});
  return <section className="px-5 pb-28">
    <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-2xl border bg-card px-6 py-20 text-center">
      <div aria-hidden="true" className="absolute inset-0 bg-[url('/call-to-action/backdrop-light.png')] bg-size-[100%_100%] dark:bg-[url('/call-to-action/backdrop-dark.png')]"/>
      <div className="relative">
        <h2>
          <img src={`/call-to-action/title-${locale}-light.png`} alt={title} loading="lazy" decoding="async"
            className="mx-auto h-10 w-auto max-w-full object-contain sm:h-16 dark:hidden"/>
          <img src={`/call-to-action/title-${locale}-dark.png`} alt={title} loading="lazy" decoding="async"
            className="mx-auto hidden h-10 w-auto max-w-full object-contain sm:h-16 dark:block"/>
        </h2>
        <p className="mt-4 font-mono text-xs text-muted-foreground">{copy.openLicense}</p>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg" className="h-11 rounded-lg px-6"><a href={repositoryURL}><GitHubIcon className="size-4"/>{copy.star}</a></Button>
          <Button asChild size="lg" variant="outline" className="h-11 rounded-lg px-6"><a href={docsURL}>{copy.docs}<ArrowRight/></a></Button>
        </div>
      </div>
    </Reveal>
  </section>;
}

export function SiteFooter({locale, copy, site}) {
  return <footer className="mx-auto max-w-6xl px-5 pb-12">
    <Separator/>
    <div className="flex flex-wrap items-center justify-between gap-4 pt-8 text-sm text-muted-foreground">
      <span className="flex items-center gap-2.5 font-medium text-foreground"><Logo className="size-6 text-xs"/>MotionSwift</span>
      <nav aria-label={copy.footer} className="flex flex-wrap gap-6">
        <a className="hover:text-foreground" href={localizedPath(locale,'/benchmarks')}>{site.benchmarks}</a>
        <a className="hover:text-foreground" href={repositoryURL + '/blob/main/docs/compatibility.md'}>{copy.compatibility}</a>
        <a className="hover:text-foreground" href={repositoryURL}>GitHub</a>
      </nav>
      <span>{copy.license}</span>
    </div>
  </footer>;
}
