'use client';
import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {trackEvent, trackPageView} from '@/lib/analytics.mjs';

export default function GoogleAnalytics() {
  const pathname = usePathname();
  useEffect(() => {
    trackPageView(window.location.pathname);
  }, [pathname]);

  useEffect(() => {
    function trackDownload(event) {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const link = event.target.closest('a[data-analytics-download]');
      if (link) {
        const {analyticsDownload: destination, analyticsDownloadEvent: name = 'download_click'} = link.dataset;
        trackEvent(name, {destination});
      }
    }

    function trackRestoredPage(event) {
      if (event.persisted) trackPageView(window.location.pathname, {restored: true});
    }

    document.addEventListener('click', trackDownload);
    window.addEventListener('pageshow', trackRestoredPage);
    return () => {
      document.removeEventListener('click', trackDownload);
      window.removeEventListener('pageshow', trackRestoredPage);
    };
  }, []);

  return null;
}
