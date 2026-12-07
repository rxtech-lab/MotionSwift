'use client';
import {useState} from 'react';
import {useMotionValueEvent, useScroll} from 'motion/react';
import {ArrowUpRight} from 'lucide-react';
import {GitHubIcon} from './github-icon';
import {Button} from '@/components/ui/button';
import {ThemeToggle} from './theme';
import {cn} from '@/lib/utils';
import {repositoryURL} from './data';

const links = [['Benchmarks', '/benchmarks'], ['Install', '/#install'], ['Examples', '/#examples']];

export function Logo({className}) {
  return <img src="/motionswift-mark.png" width="32" height="32" alt=""
    className={cn('size-8 shrink-0 object-contain', className)}/>;
}

export function SiteHeader({section}) {
  const {scrollY} = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, 'change', y => setScrolled(y > 12));
  return <header
    className={cn('sticky top-0 z-40 h-[var(--site-header-height)] border-b transition-colors duration-300',
      scrolled || section ? 'border-border bg-background/70 backdrop-blur-xl' : 'border-transparent')}>
    <nav aria-label="Primary" className="mx-auto flex h-full max-w-6xl items-center justify-between px-5 max-md:flex-wrap max-md:gap-y-1 max-md:px-3 max-md:py-2">
      <a href="/" aria-label="MotionSwift home" className="flex items-center gap-2.5 font-pixel text-[17px]"><Logo/><span className="max-sm:hidden">MotionSwift</span></a>
      <div className="flex items-center max-md:order-last max-md:w-full max-md:justify-around max-md:border-t max-md:pt-1 md:ml-auto md:mr-3 md:gap-2">
        {links.map(([label, href]) => <Button key={label} asChild variant="ghost" size="sm" className="px-2 aria-[current=location]:bg-accent sm:px-3">
          <a href={href} aria-current={section === 'reports' && label === 'Benchmarks' ? 'location' : undefined}>{label}</a>
        </Button>)}
      </div>
      <div className="flex items-center gap-1.5">
        <ThemeToggle/>
        <Button asChild variant="outline" size="sm"><a href={repositoryURL}><GitHubIcon/>GitHub<ArrowUpRight className="max-sm:hidden"/></a></Button>
        <Button asChild size="sm"><a href="/examples" aria-current={section === 'studio' ? 'location' : undefined}>Open in Studio</a></Button>
      </div>
    </nav>
  </header>;
}
