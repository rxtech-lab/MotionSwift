'use client';
import {Suspense, useEffect, useRef, useState} from 'react';
import {useMotionValueEvent, useScroll} from 'motion/react';
import {ChevronDown,Ellipsis} from 'lucide-react';
import {GitHubIcon} from './github-icon';
import {Button, buttonVariants} from '@/components/ui/button';
import {LanguageSelector} from '@/components/language-selector';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {ThemeToggle} from './theme';
import {cn} from '@/lib/utils';
import {repositoryURL} from './data';

const links = [['benchmarks', '/benchmarks'], ['install', '/#install'], ['examples', '/examples']];

export function Logo({className}) {
  return <img src="/motionswift-mark.png" width="32" height="32" alt=""
    className={cn('size-8 shrink-0 object-contain', className)}/>;
}

function useOutsideDismiss() {
  const menuRef = useRef(null);
  useEffect(() => {
    function dismissOutside(event) {
      const menu = menuRef.current;
      if (menu?.open && !menu.contains(event.target)) menu.open = false;
    }
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, []);
  return menuRef;
}

export function SiteMenu({locale, copy, currentPath, onNavigate, belowMobileNav}) {
  const menuRef = useOutsideDismiss();
  return <details ref={menuRef} className={cn('ms-site-menu relative shrink-0', belowMobileNav && 'max-md:static')}
    onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }} onKeyDown={event => {
      const menu = event.currentTarget;
      if (event.key === 'Escape' && menu.open) {
        event.preventDefault();
        menu.open = false;
        menu.querySelector('summary').focus();
      }
    }}>
    <summary aria-label={copy.options} title={copy.options}
      className={buttonVariants({variant: 'outline', size: 'icon', className: 'cursor-pointer list-none'})}>
      <Ellipsis className="size-5" aria-hidden="true"/>
    </summary>
    <div className={cn('absolute end-0 top-full z-50 mt-2 grid w-60 max-w-[calc(100vw-1.5rem)] gap-0.5 rounded-lg border bg-popover p-1.5 text-popover-foreground shadow-xl',
      belowMobileNav && 'max-md:end-3')}>
      <ThemeToggle copy={copy}/>
      <Suspense fallback={null}><LanguageSelector locale={locale} label={copy.language} currentPath={currentPath} onNavigate={onNavigate}/></Suspense>
    </div>
  </details>;
}

export function SiteHeader({section, locale, copy}) {
  const studioMenu = useOutsideDismiss();
  const {scrollY} = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, 'change', y => setScrolled(y > 12));
  return <header
    className={cn('sticky top-0 z-40 h-[var(--site-header-height)] border-b transition-colors duration-300',
      scrolled || section ? 'border-border bg-background/70 backdrop-blur-xl' : 'border-transparent')}>
    <nav aria-label={copy.primary} className="relative mx-auto flex h-full max-w-6xl items-center justify-between px-5 max-md:flex-wrap max-md:gap-y-1 max-md:px-3 max-md:py-1.5">
      <a href={localizedPath(locale,'/')} aria-label={copy.home} className="flex items-center gap-2.5 font-pixel text-[17px]"><Logo/><span>MotionSwift</span></a>
      <div className="flex items-center max-md:order-last max-md:w-full max-md:justify-around max-md:border-t max-md:pt-1 md:ml-auto md:mr-3 md:gap-2">
        {links.map(([label, href]) => <Button key={label} asChild variant="ghost" size="sm" className="px-2 aria-[current=location]:bg-accent sm:px-3">
          <a href={localizedPath(locale,href)} aria-current={section === 'reports' && label === 'benchmarks' ? 'location' : undefined}>{copy[label]}</a>
        </Button>)}
      </div>
      <div className="flex items-center gap-1.5">
        <details ref={studioMenu} className="ms-site-menu relative" onBlur={event => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
        }} onKeyDown={event => {
          if (event.key !== 'Escape' || !event.currentTarget.open) return;
          event.preventDefault();
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary').focus();
        }}>
          <summary className={buttonVariants({className:'cursor-pointer list-none gap-1 px-2 sm:px-3'})}>
            {copy.openStudio}<ChevronDown size={14} aria-hidden="true"/>
          </summary>
          <div className="absolute end-0 top-full z-50 mt-2 grid w-48 rounded-lg border bg-popover p-1.5 text-sm text-popover-foreground shadow-xl">
            {[[copy.videoStudio,'/video-studio'],[copy.appStudio,'/app-studio']].map(([label,path]) =>
              <a key={path} href={localizedPath(locale,path)} aria-current={section === path ? 'location' : undefined} className="rounded-md px-3 py-2 hover:bg-accent focus-visible:bg-accent">{label}</a>)}
          </div>
        </details>
        <Button asChild variant="ghost" size="icon"><a href={repositoryURL} aria-label="GitHub" title="GitHub"><GitHubIcon className="size-[18px]"/></a></Button>
        <SiteMenu locale={locale} copy={copy} belowMobileNav/>
      </div>
    </nav>
  </header>;
}
