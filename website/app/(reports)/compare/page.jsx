import {runOptions} from '../../../lib/store.mjs';
import {siteOrigin} from '../../../lib/db.mjs';
import {readRun,readPullBranches,previewMeta,timingURL} from '../../../lib/pages';
import {branch,compareURL,comparisonURL,highlight,headlineText} from '../../../lib/compare.mjs';
import {compareMany,maxCompareRuns,runLabel} from '../../../lib/engines.mjs';
import {reportView} from '@/lib/i18n/reports.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedMetadata} from '@/lib/i18n/seo.mjs';
import {Crumb,Badge,SuiteTabs,pickSuite} from '../components';
import {ComparisonExplorer} from '../charts';
import {CopyLink,RunPicker} from './controls';

export const instant = false;

const validID = id => typeof id === 'string' && /^[1-9]\d*-[1-9]\d*$/.test(id);
// `run` may repeat; the older baseline/candidate pair still opens as a two-run comparison.
async function selected(q) {
  const listed = [q.run ?? []].flat();
  const ids = [...new Set(listed.length ? listed : [q.baseline,q.candidate])].filter(validID).slice(0,maxCompareRuns);
  return {runs: await Promise.all(ids.map(id => readRun(id))), suite: typeof q.suite === 'string' ? q.suite : null};
}
export async function generateMetadata({params, searchParams}) {
  const locale = await routeLocale(params);
  const view = reportView(locale);
  const {runs:[left,right]} = await selected(await searchParams);
  const robots = {index:false,follow:true};
  if (!left || !right) return {title:view.copy.compareRuns,robots};
  const path = comparisonURL(left.id,right.id);
  const title = view.t('comparisonTitle',{left:branch(left),right:branch(right)});
  const preview = previewMeta(title,view.text(headlineText(highlight(left,right))),
    view.href(path),path.replace('/compare?', '/compare/preview.png?'));
  return localizedMetadata(locale,path,{...preview,robots});
}
function RunStrip({runs, view}) {
  const {copy,date,href,t} = view;
  const ids = runs.map(r => r.id);
  return <ol className="run-strip">{runs.map((run,i) => {
    const rest = ids.filter(id => id !== run.id);
    return <li key={run.id}><div className="line"><p className="eyebrow"><i style={{background:`var(--series-${i})`}}/>{runLabel(run)}</p>
      <Badge value={run.workflowOutcome} view={view}/></div>
      <h3><a href={href('/runs/' + run.id)}>{run.title}</a></h3>
      <p className="muted"><code>{run.testedSha.slice(0,7)}</code> · {date(run.measuredAt)}</p>
      <div className="run-actions">{i === 0 ? <em>{copy.referenceRun}</em> : <a href={href(compareURL([run.id,...rest]))}>{copy.makeReference}</a>}
        <a href={href(compareURL(rest))} aria-label={t('removeRun',{run:runLabel(run)})}>{copy.remove}</a></div></li>;
  })}</ol>;
}
export default async function Compare({params, searchParams}) {
  const view = reportView(await routeLocale(params));
  const {copy,href,t,status,text} = view;
  const query = await searchParams;
  const [{runs,suite},options] = await Promise.all([selected(query),runOptions()]);
  const branches = await readPullBranches(options.map(r => r.prNumber));
  const ids = runs.map(r => r.id);
  const choices = options.map(r => ({id:r.id,label:runLabel(r),title:r.title,sha:r.testedSha.slice(0,7),runNumber:r.runNumber,
    prNumber:r.prNumber, headBranch:r.prNumber === null ? 'main' : (branches.get(r.prNumber) ?? null)}));
  const picker = <RunPicker options={choices} selected={ids} max={maxCompareRuns} suite={suite} inline={runs.length < 2}/>;
  if (runs.length < 2) return <><Crumb view={view}>{copy.compare}</Crumb><h1>{copy.compareRuns}</h1>
    {options.length ? <><p className="subtitle">{t('pickRuns',{max:maxCompareRuns})}</p>
      {runs.length === 1 && <RunStrip runs={runs} view={view}/>}{picker}</> :
      <p className="empty">{copy.noReports}</p>}</>;
  const groups = compareMany(runs);
  const active = groups.find(g => g.id === pickSuite(groups,suite));
  const reference = runs[0], target = runs[1];
  const data = {...active, rows:active.rows.map(r => ({...r, href:href(timingURL(target.id,active.id,r.key,reference.id))}))};
  return <><Crumb view={view}>{copy.compare}</Crumb><div className="line heading"><h1>{copy.compareRuns}</h1><div className="actions">
    {picker}<CopyLink url={siteOrigin() + href(compareURL(ids))}/></div></div>
    <p className="subtitle">{t('comparisonSummary',{count:runs.length,reference:runLabel(reference)})}</p>
    <RunStrip runs={runs} view={view}/>
    <SuiteTabs items={groups.map(g => ({id:g.id,count:new Set(g.rows.map(r => r.group)).size}))} active={active.id}
      href={id => href(compareURL(ids,id))} copy={copy}/>
    <section className="suite">
      <details className="profiles"><summary>{copy.machines}</summary><ul>{active.profiles.map((p,i) => <li key={ids[i]}>
        <b><i style={{background:`var(--series-${i})`}}/>{runLabel(runs[i])} · {status(p?.outcome ?? 'missing')}</b>
        {p?.machine && <p>{p.machine}</p>}{p?.settings && <p>{p.settings}</p>}{p?.reason && <p>{text(p.reason)}</p>}</li>)}</ul></details>
      {active.rows.length ? <ComparisonExplorer key={active.id + ids.join()} suite={data} runs={runs.map(r => ({id:r.id,label:runLabel(r)}))}/> :
        <p className="empty">{copy.noneInSuite}</p>}
    </section></>;
}
