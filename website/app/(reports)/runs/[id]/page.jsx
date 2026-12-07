import {branchHistory} from '../../../../lib/catalog';
import {readRun, runMeta} from '../../../../lib/pages';
import {branch, date} from '../../../../lib/compare.mjs';
import {Crumb, RunCard, RunFacts, Timings, History} from '../../components';

export async function generateMetadata({params}) {return runMeta(await readRun((await params).id));}
export default async function Report({params}) {
  const run = await readRun((await params).id);
  const [baseline,{attempts}] = await Promise.all([run.baselineId && readRun(run.baselineId),branchHistory(run.prNumber)]);
  return <><Crumb><a href={run.prNumber ? '/pr/' + run.prNumber : '/main'}>{branch(run)}</a><span>/</span>Run {run.runNumber}</Crumb>
    <p className="eyebrow">Exact run · Attempt {run.attempt}</p><h1>{run.title}</h1><p className="subtitle">{date(run.measuredAt)} · <code>{run.testedSha.slice(0,7)}</code></p>
    <nav className="run-section-nav" aria-label="Run sections">
      <a href="#overview">Overview</a><a href="#run-details">Details</a><a href="#suite-timings">Timings</a><a href="#run-history">History</a>
    </nav>
    <RunCard id="overview" run={run} baseline={baseline}/>
    <RunFacts id="run-details" run={run}/>
    <Timings id="suite-timings" run={run} baseline={baseline}/>
    <History id="run-history" attempts={attempts} current={run.id}/></>;
}
