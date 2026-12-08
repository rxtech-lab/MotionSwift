import {SiteHeader} from '@/components/landing/site-header';
import {defaultLocale} from '@/lib/i18n/routing.mjs';
import {siteMessages} from '@/lib/i18n/site.mjs';
import './style.css';

export function ReportShell({children, locale=defaultLocale}) {
  return <><SiteHeader section="reports" locale={locale} copy={siteMessages(locale)}/><main className="ms-reports">{children}</main></>;
}
