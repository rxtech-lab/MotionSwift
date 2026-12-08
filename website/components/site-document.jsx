import {Suspense} from 'react';
import {Geist, Geist_Mono, Geist_Pixel} from 'next/font/google';
import GoogleAnalytics from '@/components/google-analytics';
import {TooltipProvider} from '@/components/ui/tooltip';
import {analyticsMeasurementId} from '@/lib/analytics.mjs';
import {defaultLocale} from '@/lib/i18n/routing.mjs';
import '@/app/site.css';

const sans = Geist({subsets: ['latin'], variable: '--font-geist-sans'});
const mono = Geist_Mono({subsets: ['latin'], variable: '--font-geist-mono'});
const pixel = Geist_Pixel({subsets: ['latin'], variable: '--font-geist-pixel', adjustFontFallback: false});

const themeScript = `(function(){try{var t=localStorage.getItem('motionswift-theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.classList.toggle('dark',t==='dark')}catch(e){}})()`;

export const metadata = {
  title: {default: 'MotionSwift Benchmarks', template: '%s · MotionSwift'},
  description: 'Render timings and benchmark history for MotionSwift.',
  icons: {icon: {url: '/motionswift-mark.png', type: 'image/png', sizes: '96x96'}},
};

export default function SiteDocument({children, locale = defaultLocale}) {
  return <html lang={locale} suppressHydrationWarning
    className={`${sans.variable} ${mono.variable} ${pixel.variable} ms-site dark`}>
    <head><script dangerouslySetInnerHTML={{__html: themeScript}}/></head>
    <body>
      <TooltipProvider delayDuration={150}>{children}</TooltipProvider>
      {analyticsMeasurementId && <Suspense fallback={null}><GoogleAnalytics/></Suspense>}
    </body>
  </html>;
}
