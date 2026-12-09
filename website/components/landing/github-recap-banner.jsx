import {ArrowRight} from 'lucide-react';
import {githubRecapExample} from '@/lib/examples.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {GitHubIcon} from './github-icon';

export function GitHubRecapBanner({locale, copy}) {
  return <div className="mx-auto max-w-6xl px-5 pt-4 sm:pt-5">
    <a href={localizedPath(locale, githubRecapExample.href)} aria-label={copy.githubRecapAction}
      aria-describedby="github-recap-banner-description"
      className="group flex items-center gap-3 rounded-xl border border-[#3b4b35] bg-[#19241c] p-3 text-[#f5f6eb] transition-colors hover:border-[#a9c570] hover:bg-[#222e23] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:gap-4 sm:px-5">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#d2ff54]/10 text-[#d2ff54] sm:size-11">
        <GitHubIcon className="size-5 sm:size-6"/>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-pixel text-base leading-tight sm:text-lg">{githubRecapExample.title}</span>
        <span id="github-recap-banner-description" className="mt-1 block text-xs leading-snug text-[#c5d1be] sm:text-sm">{copy.githubRecapDescription}</span>
      </span>
      <span className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg bg-[#d2ff54] px-2.5 text-sm font-semibold text-[#19241c] group-hover:bg-[#e0ff91] sm:px-3">
        <span className="hidden sm:inline">{copy.githubRecapAction}</span>
        <ArrowRight className="size-4" aria-hidden="true"/>
      </span>
    </a>
  </div>;
}
