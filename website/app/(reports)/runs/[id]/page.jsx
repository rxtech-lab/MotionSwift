import {branchHistory} from '../../../../lib/catalog';
import {readRun, runMeta} from '../../../../lib/pages';
import {branch} from '../../../../lib/compare.mjs';
import {reportView} from '@/lib/i18n/reports.mjs';
import {routeLocale} from '@/lib/i18n/route-locale';
import {Crumb, RunCard, RunFacts, Timings, History} from '../../components';

// Resolve the report and its metadata before sending HTML for readers without JavaScript.
export const instant = false;

export async function generateMetadata({params}) {
  const view = reportView(await routeLocale(params));
  return runMeta(await readRun((await params).id),view);
}
export default async function Report({params, searchParams}) {
  const view = reportView(await routeLocale(params));
  const {copy,t,href,date} = view;
  const [{id}, {suite}] = await Promise.all([params, searchParams]);
  const run = await readRun(id);
  // Main runs are the reference line, so only PR runs load and show their recorded baseline.
  const [baseline,{attempts}] = await Promise.all([run.prNumber && run.baselineId ? readRun(run.baselineId) : null,branchHistory(run.prNumber)]);
  return <><Crumb view={view}><a href={href(run.prNumber ? '/pr/' + run.prNumber : '/main')}>{branch(run)}</a><span>/</span>{t('run',{number:run.runNumber})}</Crumb>
    <p className="eyebrow">{copy.exact} · {t('attempt',{number:run.attempt})}</p><h1>{run.title}</h1><p className="subtitle">{date(run.measuredAt)} · <code>{run.testedSha.slice(0,7)}</code></p>
    <nav className="run-section-nav" aria-label={copy.runSections}>
      <a href="#overview">{copy.overview}</a><a href="#run-details">{copy.details}</a><a href="#suite-timings">{copy.timings}</a><a href="#run-history">{copy.history}</a>
    </nav>
    <RunCard id="overview" run={run} baseline={baseline} view={view}/>
    <RunFacts id="run-details" run={run} view={view}/>
    <Timings id="suite-timings" run={run} baseline={baseline} suite={suite} path={'/runs/' + run.id} view={view}/>
    <History id="run-history" attempts={attempts} current={run.id} view={view}/></>;
}
