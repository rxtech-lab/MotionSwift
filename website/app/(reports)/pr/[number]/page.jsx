import {notFound} from 'next/navigation';
import {branchHistory} from '../../../../lib/catalog';
import {readRun, readPull, runMeta} from '../../../../lib/pages';
import {Crumb, RunCard, RunFacts, Timings, History, Badge} from '../../components';

async function current(params) {
  const {number} = await params;
  if (!/^[1-9]\d*$/.test(number) || !Number.isSafeInteger(Number(number))) notFound();
  const [pull, {attempts}] = await Promise.all([readPull(Number(number)),branchHistory(Number(number))]);
  const winner = attempts.find(r => r.headSha === pull.headSha);
  return {pull, attempts, run:winner && await readRun(winner.id)};
}
export async function generateMetadata({params}) {
  const {pull,run} = await current(params);
  return run ? runMeta(run,'/pr/' + pull.number) : {title:pull.title,description:'Waiting for a benchmark report for ' + pull.headSha};
}
export default async function Pull({params}) {
  const {pull,run,attempts} = await current(params);
  const baseline = run?.baselineId && await readRun(run.baselineId);
  return <><Crumb>PR #{pull.number}</Crumb><p className="eyebrow">Pull request #{pull.number}</p><h1>{pull.title}</h1>
    <p className="subtitle">Current head <code>{pull.headSha.slice(0,7)}</code>{run && <> · Tested <code>{run.testedSha.slice(0,7)}</code></>}</p>
    {run ? <><RunCard run={run} baseline={baseline}/><RunFacts run={run}/><Timings run={run} baseline={baseline}/></> :
      <section className="feature"><Badge value="pending"/><p>Waiting for a report for {pull.headSha.slice(0,7)}.</p></section>}
    <History attempts={attempts} current={run?.id}/></>;
}
