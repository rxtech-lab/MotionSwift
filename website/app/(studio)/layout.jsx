import './studio.css';
import SiteDocument, {metadata as documentMetadata} from '@/components/site-document';
import {LocaleProvider} from '@/components/locale';
import {routeLocale} from '@/lib/i18n/route-locale';
import {siteMessages} from '@/lib/i18n/site.mjs';
import {studioMessages} from '@/lib/i18n/studio.mjs';

export async function generateMetadata({params}) {
  const locale = await routeLocale(params);
  return {...documentMetadata, title:{...documentMetadata.title, default:'MotionSwift Studio'},
    description:studioMessages(locale).description};
}

export async function StudioLayout({children, params}) {
  const locale = await routeLocale(params);
  return <LocaleProvider locale={locale} copy={studioMessages(locale)} site={siteMessages(locale)}>
    {children}
  </LocaleProvider>;
}

export default function Layout(props) {
  return <SiteDocument><StudioLayout {...props}/></SiteDocument>;
}
