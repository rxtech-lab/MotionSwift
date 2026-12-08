import {connection} from 'next/server';
import {branchHistory} from '../../../lib/catalog';
import {readRun, runMeta} from '../../../lib/pages';
import {reportView} from '@/lib/i18n/reports.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedMetadata} from '@/lib/i18n/seo.mjs';
import {Crumb, RunCard, Timings, History} from '../components';

export const instant = false;

async function latest() {
  await connection();
  const {attempts} = await branchHistory(null);
  const run = attempts[0] && await readRun(attempts[0].id);
  return {run,attempts};
}
export async function generateMetadata({params}) {
  const locale = await routeLocale(params);
  const view = reportView(locale);
  const {run} = await latest();
  return run ? runMeta(run,view,'/main') : localizedMetadata(locale,'/main',{title:view.copy.mainBranch,description:view.copy.waitMain});
}
export default async function Main({params, searchParams}) {
  const view = reportView(await routeLocale(params));
  const {copy,date} = view;
  const [{run,attempts},{suite}] = await Promise.all([latest(),searchParams]);
  return <><Crumb view={view}>main</Crumb><p className="eyebrow">{copy.mainBranch}</p><h1>{run?.title ?? copy.mainBranch}</h1>
    {run ? <><p className="subtitle">{copy.tested} <code>{run.testedSha.slice(0,7)}</code> · {date(run.measuredAt)}</p>
      <RunCard run={run} view={view}/><Timings run={run} suite={suite} path="/main" view={view}/></> : <p>{copy.waitMain}</p>}
    <History attempts={attempts} current={run?.id} view={view}/></>;
}
