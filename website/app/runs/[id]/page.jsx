import {branchHistory} from '../../../lib/catalog';
import {readRun, runMeta} from '../../../lib/pages';
import {branch, date} from '../../../lib/compare.mjs';
import {Crumb, RunCard, RunFacts, Timings, History} from '../../components';

export async function generateMetadata({params}) {return runMeta(await readRun((await params).id));}
export default async function Report({params}) {
  const run = await readRun((await params).id);
  const [baseline,{attempts}] = await Promise.all([run.baselineId && readRun(run.baselineId),branchHistory(run.prNumber)]);
  return <><Crumb><a href={run.prNumber ? '/pr/' + run.prNumber : '/main'}>{branch(run)}</a><span>/</span>Run {run.runNumber}</Crumb>
    <p className="eyebrow">Exact run · Attempt {run.attempt}</p><h1>{run.title}</h1><p className="subtitle">{date(run.measuredAt)} · <code>{run.testedSha.slice(0,7)}</code></p>
    <RunCard run={run} baseline={baseline}/><RunFacts run={run}/><Timings run={run} baseline={baseline}/><History attempts={attempts} current={run.id}/></>;
}
