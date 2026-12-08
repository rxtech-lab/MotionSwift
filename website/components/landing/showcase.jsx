import {ArrowDownToLine, ArrowUpRight} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {repositoryURL} from './data';

export function Showcase({copy, release}) {
  const href = release?.dmg ?? repositoryURL + '/releases/latest';
  const Icon = release ? ArrowDownToLine : ArrowUpRight;
  return <section className="mx-auto grid max-w-6xl items-center gap-9 px-5 py-16 md:grid-cols-[0.85fr_1.15fr] sm:py-24">
    <div>
      <p className="mb-3 font-mono text-xs text-brand">macOS{release && ' · v' + release.version}</p>
      <h2 className="font-pixel text-3xl sm:text-5xl">MotionSwift Showcase</h2>
      <p className="mt-4 max-w-md text-muted-foreground">{copy.showcaseDescription}</p>
      <Button asChild className="mt-6"><a href={href} data-analytics-download={release ? 'macos_showcase' : undefined}>
        <Icon aria-hidden="true"/>{release ? copy.showcaseDownload : copy.showcaseRelease}</a></Button>
    </div>
    <img src="/media/OpenSourceShowcaseSwiftUI.png" alt={copy.showcaseAlt}
      className="w-full rounded-xl border" loading="lazy"/>
  </section>;
}
