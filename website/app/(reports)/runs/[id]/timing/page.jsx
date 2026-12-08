import {notFound} from 'next/navigation';
import {readRun} from '../../../../../lib/pages';
import {compareRuns, comparisonURL, compareURL} from '../../../../../lib/compare.mjs';
import {Crumb, Sample} from '../../../components';
import {reportView} from '@/lib/i18n/reports.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';

export const instant = false;

export async function generateMetadata({params}) {
  return {title:reportView(await routeLocale(params)).copy.timingDetail,robots:{index:false,follow:true}};
}
export default async function Timing({params,searchParams}) {
  const view = reportView(await routeLocale(params));
  const {copy,t,href,text} = view;
  const [p,q] = await Promise.all([params,searchParams]);
  const candidate = await readRun(p.id);
  // Main runs never compare against a recorded baseline unless one was explicitly requested.
  const id = q.baseline ?? (candidate.prNumber ? candidate.baselineId : null);
  const baseline = id && await readRun(id);
  const group = compareRuns(baseline,candidate).find(s => s.id === q.suite);
  const row = group?.rows.find(r => r.key === q.workload);
  if (!row) notFound();
  return <><Crumb view={view}><a href={href('/runs/' + candidate.id)}>{t('run',{number:candidate.id})}</a><span>/</span>{copy.timingDetail}</Crumb>
    <div className="timing"><header><p className="eyebrow">{t('suiteName',{name:copy[group.id]})}</p><h1>{row.label}</h1></header>
    {baseline && <section className="feature timing-summary"><h2>{text(row.change.label)}</h2>
      <p>{text(row.leftText)} → {text(row.rightText)} {row.change.signed && ' · ' + row.change.signed}</p>{row.reason && <p>{text(row.reason)}</p>}</section>}
    {baseline?.id === candidate.baselineId && baseline && <p className="pale">{copy.recordedBaseline} · {candidate.baselineReason === 'base' ? copy.baseReason : copy.earlierReason}</p>}
    {baseline ? <div className="columns"><Sample run={baseline} metric={row.left} suite={group.leftSuite} text={row.leftText} side={copy.baseline} view={view}/>
      <Sample run={candidate} metric={row.right} suite={group.rightSuite} text={row.rightText} side={copy.candidate} view={view}/></div> :
      <Sample run={candidate} metric={row.right} suite={group.rightSuite} text={row.rightText} side={copy.measured} view={view}/>}
    <a className="button" href={href(baseline ? comparisonURL(id,candidate.id) : compareURL([candidate.id]))}>{copy.compareRuns} →</a></div></>;
}
