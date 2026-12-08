import {ArrowDownToLine, ArrowUpRight} from 'lucide-react';
import {Button} from '@/components/ui/button';

const downloadURL = 'https://github.com/rxtech-lab/film-workflow/releases/latest/download/RxFilmStudio.dmg';

export function FlowcyCut({copy}) {
  return <section aria-labelledby="flowcy-cut-title" className="mx-auto max-w-6xl px-5 pb-16 sm:pb-20">
    <div className="flex flex-col gap-5 rounded-2xl border bg-card p-5 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-start gap-4">
        <img src="/flowcy-cut-mark.png" alt="" width="56" height="56" className="size-12 shrink-0 sm:size-14"/>
        <div>
          <h2 id="flowcy-cut-title" className="font-pixel text-2xl sm:text-3xl">FlowcyCut</h2>
          <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground sm:text-base">{copy.flowcyCutDescription}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
        <Button asChild size="lg"><a href={downloadURL}><ArrowDownToLine aria-hidden="true"/>{copy.flowcyCutDownload}</a></Button>
        <Button asChild size="lg" variant="outline"><a href="https://www.rxfilm.app/">{copy.flowcyCutWebsite}<ArrowUpRight aria-hidden="true"/></a></Button>
      </div>
    </div>
  </section>;
}
