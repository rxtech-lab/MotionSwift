import {ArrowUpRight} from 'lucide-react';
import {CopyCommand} from './copy-command';
import {CrystalOrbitPreview} from './crystal-orbit-preview';
import {repositoryURL} from './data';
import {crystalOrbitExample} from '@/lib/editor/showcase.mjs';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';

export function Scenes({locale, copy, site}) {
  const {id, title} = crystalOrbitExample;
  return <article className="mt-10 grid items-center overflow-hidden rounded-xl border bg-card md:grid-cols-2">
    <CrystalOrbitPreview example={crystalOrbitExample} copy={copy}/>
    <div className="min-w-0 p-5 sm:p-7">
      <h3 className="font-pixel text-2xl">{title}</h3>
      <p className="mt-3 max-w-md text-sm text-muted-foreground">
        {copy.crystalDescription}
      </p>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
        <a href={localizedPath(locale,'/editor/new?example=' + id)} aria-label={formatMessage(site.editExample,{title})}
          className="inline-flex items-center gap-1 underline underline-offset-4">
          {site.editVideo} <ArrowUpRight className="size-4" aria-hidden="true"/>
        </a>
        <a href={repositoryURL + '/tree/main/tests/three'} className="inline-flex items-center gap-1 underline underline-offset-4">
          {copy.crystalSource} <ArrowUpRight className="size-4" aria-hidden="true"/>
        </a>
      </div>
      <p className="mt-5 mb-2 text-sm font-medium">{copy.crystalCommand}</p>
      <CopyCommand command="npx @motionswift/cli render --project tests/three --entry src/index.ts CrystalOrbit crystal-orbit.mp4"
        copy={copy} label={copy.copyCrystal} className="[&_code]:whitespace-normal [&_code]:break-words"/>
    </div>
  </article>;
}
