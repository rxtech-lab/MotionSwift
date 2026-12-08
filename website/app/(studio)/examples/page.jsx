import {FullExamples} from '@/components/landing/examples';
import {SiteHeader} from '@/components/landing/site-header';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedShareMetadata} from '@/lib/i18n/seo.mjs';
import {siteMessages} from '@/lib/i18n/site.mjs';
import {studioMessages} from '@/lib/i18n/studio.mjs';

export async function generateMetadata({params}) {
  const locale = await routeLocale(params);
  const {description, shareImageAlt} = studioMessages(locale);
  return localizedShareMetadata(locale, '/examples', {title:siteMessages(locale).examples, description}, {card:'examples', alt:shareImageAlt});
}

export default async function Page({params}) {
  const locale = await routeLocale(params);
  return <div className="ms-studio-layout">
    <SiteHeader section="studio" locale={locale} copy={siteMessages(locale)}/>
    <main className="ms-studio"><FullExamples locale={locale} site={siteMessages(locale)}/></main>
  </div>;
}
