import {connection} from 'next/server';
import {branchHistory} from '../../../lib/catalog';
import {date} from '../../../lib/compare.mjs';
import {readRun, runMeta} from '../../../lib/pages';
import {Crumb, RunCard, Timings, History} from '../components';

async function latest() {
  await connection();
  const {attempts} = await branchHistory(null);
  const run = attempts[0] && await readRun(attempts[0].id);
  return {run,attempts};
}
export async function generateMetadata() {
  const {run} = await latest();
  return run ? runMeta(run,'/main') : {title:'Main branch'};
}
export default async function Main() {
  const {run,attempts} = await latest();
  const baseline = run?.baselineId && await readRun(run.baselineId);
  return <><Crumb>main</Crumb><p className="eyebrow">Main branch</p><h1>{run?.title ?? 'Main branch'}</h1>
    {run ? <><p className="subtitle">Tested <code>{run.testedSha.slice(0,7)}</code> · {date(run.measuredAt)}</p>
      <RunCard run={run} baseline={baseline}/><Timings run={run} baseline={baseline}/></> : <p>Waiting for the first main report.</p>}
    <History attempts={attempts} current={run?.id}/></>;
}
