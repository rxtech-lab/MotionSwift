import SiteDocument, {metadata} from '@/components/site-document';
import {localizedLocales} from '@/lib/i18n/routing.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';

export {metadata};

export function generateStaticParams() {
  return localizedLocales.map(locale => ({locale}));
}

export default async function Layout({children, params}) {
  return <SiteDocument locale={await routeLocale(params)}>{children}</SiteDocument>;
}
