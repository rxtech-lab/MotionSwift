import {connection} from 'next/server';
import {catalog} from '../../../lib/catalog';
import {headlineText} from '../../../lib/compare.mjs';
import {repository} from '../../../lib/db.mjs';
import {reportView} from '@/lib/i18n/reports.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedShareMetadata} from '@/lib/i18n/seo.mjs';
import {Badge} from '../components';

export const instant = false;
export async function generateMetadata({params}) {
  const locale = await routeLocale(params);
  const {copy:{benchmarks, description, shareImageAlt}} = reportView(locale);
  return localizedShareMetadata(locale, '/benchmarks', {title:benchmarks, description}, {card:'benchmarks', alt:shareImageAlt});
}
export default async function Benchmarks({params}) {
  const view = reportView(await routeLocale(params));
  const {copy, href, date, t, text} = view;
  await connection();
  const {main,pulls} = await catalog();
  return <><p className="eyebrow">{repository}</p><h1>{copy.benchmarks}</h1>
    <div className="line heading"><h2>{copy.latestMain}</h2><a className="button" href={href('/compare')}>{copy.compareRuns}</a></div>
    <section className="feature"><div className="line"><a href={href('/main')}>⑂ main</a>{main && <Badge value={main.workflowOutcome} view={view}/>}</div>
      {main ? <><h3><a href={href('/runs/' + main.id)}>{main.title}</a></h3><p className="code">{main.testedSha.slice(0,7)} · {date(main.measuredAt)}</p>
        <p>{text(headlineText(main.headline))}</p></> : <p>{copy.waitMain}</p>}</section>
    <div className="line heading"><h2>{copy.pullRequests}</h2><form action={href('/pr')} className="inline"><label>{copy.prNumber} <input name="number" type="number" min="1" required placeholder="27"/></label><button>{copy.openPr}</button></form></div>
    {pulls.length ? <ul className="list">{pulls.map(p => <li key={p.number}><div><p className="eyebrow">PR #{p.number}</p>
      <h3><a href={href('/pr/' + p.number)}>{p.title}</a></h3><p>{p.run ? text(headlineText(p.run.headline)) : t('waiting',{commit:p.headSha.slice(0,7)})}</p></div>
      <Badge value={p.run?.workflowOutcome ?? 'pending'} view={view}/></li>)}</ul> : <p className="empty">{copy.noPulls}</p>}</>;
}
