import {ArrowDownToLine} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {releaseVersion, repositoryURL} from './data';

export function Showcase() {
  const tag = 'v' + releaseVersion;
  const dmg = repositoryURL + '/releases/download/' + tag + '/MotionSwift-Showcase-' + tag + '-macOS-arm64.dmg';
  return <section className="mx-auto grid max-w-6xl items-center gap-9 px-5 py-16 md:grid-cols-[0.85fr_1.15fr] sm:py-24">
    <div>
      <p className="mb-3 font-mono text-xs text-brand">macOS · {tag}</p>
      <h2 className="font-pixel text-3xl sm:text-5xl">MotionSwift Showcase</h2>
      <p className="mt-4 max-w-md text-muted-foreground">Play the open-source compositions in the SwiftUI app and inspect their native renders frame by frame.</p>
      <Button asChild className="mt-6"><a href={dmg}><ArrowDownToLine/>Download for Apple Silicon</a></Button>
    </div>
    <img src="/media/OpenSourceShowcaseSwiftUI.png" alt="MotionSwift Showcase displaying the Acme Studio composition, timeline, and inspector"
      className="w-full rounded-xl border" loading="lazy"/>
  </section>;
}
