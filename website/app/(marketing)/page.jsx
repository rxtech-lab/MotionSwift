import {cacheLife} from 'next/cache';
import {Examples} from '@/components/landing/examples';
import {Showcase} from '@/components/landing/showcase';
import {Scenes} from '@/components/landing/scenes';
import {Hero} from '@/components/landing/hero';
import {GitHubRecapBanner} from '@/components/landing/github-recap-banner';
import {FlowcyCut} from '@/components/landing/flowcy-cut';
import {Features} from '@/components/landing/features';
import {GetStarted} from '@/components/landing/get-started';
import {CallToAction, SiteFooter} from '@/components/landing/footer';
import {SiteHeader} from '@/components/landing/site-header';
import {marketingMessages} from '@/lib/i18n/marketing.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedShareMetadata} from '@/lib/i18n/seo.mjs';
import {siteMessages} from '@/lib/i18n/site.mjs';
import {installRelease} from '@/lib/install-release.mjs';
import {showcaseRelease} from '@/lib/showcase-release.mjs';

async function cachedLandingReleases() {
  'use cache: remote';
  cacheLife({stale: 300, revalidate: 300, expire: 3600});
  return Promise.all([showcaseRelease(), installRelease()]);
}

export async function generateMetadata({params}) {
  const locale = await routeLocale(params);
  const {title, description, shareImageAlt} = marketingMessages(locale);
  return localizedShareMetadata(locale, '/', {title:{absolute:title}, description}, {card:'landing', alt:shareImageAlt});
}

export default async function Landing({params}) {
  const locale = await routeLocale(params);
  const copy = marketingMessages(locale);
  const site = siteMessages(locale);
  const [showcase, install] = await cachedLandingReleases();
  return <>
    <SiteHeader locale={locale} copy={site}/>
    <main>
      <GitHubRecapBanner locale={locale} copy={copy}/>
      <Hero locale={locale} copy={copy}/>
      <FlowcyCut copy={copy}/>
      <Examples locale={locale} copy={copy} site={site}><Scenes locale={locale} copy={copy} site={site}/></Examples>
      <Showcase copy={copy} release={showcase}/>
      <GetStarted copy={copy} release={install}/>
      <Features copy={copy}/>
      <CallToAction locale={locale} copy={copy}/>
    </main>
    <SiteFooter locale={locale} copy={copy} site={site}/>
  </>;
}
