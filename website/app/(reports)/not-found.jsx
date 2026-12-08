import {reportView} from '@/lib/i18n/reports.mjs';
import {defaultLocale} from '@/lib/i18n/routing.mjs';

export default function ReportNotFound({locale=defaultLocale} = {}) {
  const {copy, href} = reportView(locale);
  return <><p className="eyebrow">404</p><h1>{copy.missingTitle}</h1><p>{copy.missingDescription}</p>
    <a className="button" href={href('/benchmarks')}>{copy.viewBenchmarks} →</a></>;
}
