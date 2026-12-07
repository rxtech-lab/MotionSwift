import SiteDocument, {metadata} from '@/components/site-document';
import {LocaleProvider} from '@/components/locale';
import {reportMessages} from '@/lib/i18n/reports.mjs';
import {ReportShell} from './shell';
import {routeLocale} from '@/lib/i18n/route-locale';

export {metadata};

export async function ReportsLayout({children, params}) {
  const locale = await routeLocale(params);
  return <ReportShell locale={locale}><LocaleProvider locale={locale} copy={reportMessages(locale)}>
    {children}
  </LocaleProvider></ReportShell>;
}

export default function Layout(props) {
  return <SiteDocument><ReportsLayout {...props}/></SiteDocument>;
}
