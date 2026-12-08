import {notFound} from 'next/navigation';
import {branchHistory} from '../../../../lib/catalog';
import {readRun, readPull, runMeta} from '../../../../lib/pages';
import {Crumb, RunCard, RunFacts, Timings, History, Badge} from '../../components';
import {reportView} from '@/lib/i18n/reports.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {localizedMetadata} from '@/lib/i18n/seo.mjs';

export const instant = false;

async function current(params) {
  const {number} = await params;
  if (!/^[1-9]\d*$/.test(number) || !Number.isSafeInteger(Number(number))) notFound();
  const [pull, {attempts}] = await Promise.all([readPull(Number(number)),branchHistory(Number(number))]);
  const winner = attempts.find(r => r.headSha === pull.headSha);
  return {pull, attempts, run:winner && await readRun(winner.id)};
}
export async function generateMetadata({params}) {
  const locale = await routeLocale(params);
  const view = reportView(locale);
  const {pull,run} = await current(params);
  const path = '/pr/' + pull.number;
  return run ? runMeta(run,view,path) : localizedMetadata(locale,path,
    {title:pull.title, description:view.t('waitingDescription',{commit:pull.headSha})});
}
export default async function Pull({params, searchParams}) {
  const view = reportView(await routeLocale(params));
  const {copy,t} = view;
  const [{pull,run,attempts},{suite}] = await Promise.all([current(params),searchParams]);
  const baseline = run?.baselineId && await readRun(run.baselineId);
  return <><Crumb view={view}>PR #{pull.number}</Crumb><p className="eyebrow">{t('pull',{number:pull.number})}</p><h1>{pull.title}</h1>
    <p className="subtitle">{copy.currentHead} <code>{pull.headSha.slice(0,7)}</code>{run && <> · {copy.tested} <code>{run.testedSha.slice(0,7)}</code></>}</p>
    {run ? <><RunCard run={run} baseline={baseline} view={view}/><RunFacts run={run} view={view}/><Timings run={run} baseline={baseline} suite={suite} path={'/pr/' + pull.number} view={view}/></> :
      <section className="feature"><Badge value="pending" view={view}/><p>{t('waiting',{commit:pull.headSha.slice(0,7)})}</p></section>}
    <History attempts={attempts} current={run?.id} view={view}/></>;
}
