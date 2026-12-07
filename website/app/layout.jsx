import {Suspense} from 'react';
import {Geist, Geist_Mono, Geist_Pixel} from 'next/font/google';
import {TooltipProvider} from '@/components/ui/tooltip';
import './site.css';

const sans = Geist({subsets: ['latin'], variable: '--font-geist-sans'});
const mono = Geist_Mono({subsets: ['latin'], variable: '--font-geist-mono'});
const pixel = Geist_Pixel({subsets: ['latin'], variable: '--font-geist-pixel'});

const themeScript = `(function(){try{var t=localStorage.getItem('motionswift-theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.classList.toggle('dark',t==='dark')}catch(e){}})()`;

export const metadata = {
  title: {default: 'MotionSwift Benchmarks', template: '%s · MotionSwift'},
  description: 'Render timings and benchmark history for MotionSwift.',
  icons: {icon: {url: '/motionswift-mark.png', type: 'image/png', sizes: '96x96'}},
};

export default function Layout({children}) {
  // Blocking document rendering keeps dynamic reports readable with browser scripting disabled.
  return <Suspense fallback={null}><html lang="en" suppressHydrationWarning
    className={`${sans.variable} ${mono.variable} ${pixel.variable} ms-site dark`}>
    <head><script dangerouslySetInnerHTML={{__html: themeScript}}/></head>
    <body><TooltipProvider delayDuration={150}>{children}</TooltipProvider></body>
  </html></Suspense>;
}
