import {unlocalizedPath} from './i18n/routing.mjs';

const configuredId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
export const analyticsMeasurementId = /^G-[A-Z0-9]+$/.test(configuredId ?? '') ? configuredId : null;

const pageTitles = {
  '/': 'Home',
  '/examples': 'Examples',
  '/examples/github-recap': 'GitHub Recap',
  '/video-studio': 'Video Studio',
  '/editor/project': 'Video project',
  '/app-studio': 'App Studio',
  '/app-studio/project': 'App project',
  '/apps/app': 'App',
  '/apps/shared': 'Shared app',
  '/benchmarks': 'Benchmarks',
  '/main': 'Main branch benchmarks',
  '/pr': 'Pull request benchmarks',
  '/pr/report': 'Pull request report',
  '/runs': 'Benchmark runs',
  '/runs/report': 'Benchmark report',
  '/runs/report/timing': 'Benchmark timings',
  '/compare': 'Benchmark comparison',
  '/404': 'Page not found',
};

const dynamicRoutes = [
  [/^\/editor\/[^/]+$/, '/editor/project'],
  [/^\/app-studio\/[^/]+$/, '/app-studio/project'],
  [/^\/apps\/shared\/[^/]+$/, '/apps/shared'],
  [/^\/apps\/[^/]+$/, '/apps/app'],
  [/^\/pr\/\d+$/, '/pr/report'],
  [/^\/runs\/[^/]+$/, '/runs/report'],
  [/^\/runs\/[^/]+\/timing$/, '/runs/report/timing'],
];

let lastPage;

function reportPage(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  const unlocalized = unlocalizedPath(path);
  const localePrefix = path === unlocalized ? '' : '/' + path.split('/')[1];
  const reportPath = Object.hasOwn(pageTitles, unlocalized) ? unlocalized
    : dynamicRoutes.find(([pattern]) => pattern.test(unlocalized))?.[1] ?? '/404';
  return {
    path: localePrefix && reportPath === '/' ? localePrefix : localePrefix + reportPath,
    title: `${pageTitles[reportPath]} · MotionSwift`,
    route: reportPath,
  };
}

function firstReferrer(origin) {
  try {
    const url = new URL(document.referrer);
    if (!['https:', 'http:'].includes(url.protocol)) return '';
    return url.origin === origin ? origin + reportPage(url.pathname).path : url.origin;
  } catch {
    return '';
  }
}

function loadGoogleTag() {
  const script = document.createElement('script');
  script.async = true;
  script.referrerPolicy = 'origin';
  script.src = `https://www.googletagmanager.com/gtag/js?id=${analyticsMeasurementId}`;
  document.head.append(script);
}

function sendEvent(name, parameters) {
  window.gtag('event', name, {...parameters, ...lastPage.context, send_to: analyticsMeasurementId});
}

export function trackPageView(pathname, {restored = false} = {}) {
  if (!analyticsMeasurementId || typeof window === 'undefined') return;
  if (!restored && lastPage?.pathname === pathname) return;

  const {origin, hostname} = window.location;
  const {path, title, route} = reportPage(pathname);
  const location = origin + path;
  // The editor assigns a saved project ID to the current document after opening a template.
  if (!restored && lastPage?.context.page_location === location && unlocalizedPath(lastPage.pathname) === '/editor/new') {
    lastPage.pathname = pathname;
    return;
  }
  // Apply the sanitized context to automatic engagement events, too.
  const context = {
    page_location: location,
    page_referrer: (!restored && lastPage?.context.page_location) || firstReferrer(origin),
    page_title: title,
    ...(['localhost', '127.0.0.1', '[::1]'].includes(hostname) ? {debug_mode: true} : {}),
  };

  const firstPage = !lastPage;
  if (!firstPage) {
    window.gtag('config', analyticsMeasurementId, {update: true, ...context});
  } else {
    window.dataLayer ??= [];
    window.gtag ??= function gtag() { window.dataLayer.push(arguments); };
    window.gtag('set', {send_page_view: false, ...context});
    window.gtag('js', new Date());
    window.gtag('config', analyticsMeasurementId, {
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      ...context,
    });
  }

  lastPage = {pathname, context};
  sendEvent('page_view');
  if (route === '/video-studio' || route === '/app-studio') sendEvent('studio_open', {destination: route.slice(1)});
  if (route === '/examples/github-recap') sendEvent('github_recap_open');
  if (firstPage) loadGoogleTag();
}

export function trackEvent(name, parameters) {
  if (!analyticsMeasurementId || typeof window === 'undefined') return;
  trackPageView(window.location.pathname);
  sendEvent(name, parameters);
}
