import {Examples} from '@/components/landing/examples';
import {Showcase} from '@/components/landing/showcase';
import {Hero} from '@/components/landing/hero';
import {Features} from '@/components/landing/features';
import {GetStarted} from '@/components/landing/get-started';
import {CallToAction, SiteFooter} from '@/components/landing/footer';

export const metadata = {
  title: {absolute: 'MotionSwift — Remotion code, native speed'},
  description: 'Render Remotion-style React video compositions natively with Skia and Metal, on macOS, Linux and in the browser with WebAssembly.',
};

export default function Landing() {
  return <>
    <main>
      <Hero/>
      <Examples/>
      <Showcase/>
      <GetStarted/>
      <Features/>
      <CallToAction/>
    </main>
    <SiteFooter/>
  </>;
}
