import {notFound} from 'next/navigation';
import {readRun} from '../../../../../lib/pages';
import {suites} from '../../../../../lib/schema.mjs';
import {compareRuns, comparisonURL} from '../../../../../lib/compare.mjs';
import {Crumb, Sample} from '../../../components';

export default async function Timing({params,searchParams}) {
  const [p,q] = await Promise.all([params,searchParams]);
  const candidate = await readRun(p.id);
  const id = q.baseline ?? candidate.baselineId;
  const baseline = id && await readRun(id);
  const group = compareRuns(baseline,candidate).find(s => s.id === q.suite);
  const row = group?.rows.find(r => r.key === q.workload);
  if (!row) notFound();
  return <><Crumb><a href={'/runs/' + candidate.id}>Run {candidate.id}</a><span>/</span>Timing detail</Crumb>
    <div className="timing"><header><p className="eyebrow">{suites[group.id]} suite</p><h1>{row.label}</h1></header>
    <section className="feature timing-summary"><h2>{row.change.label}</h2>
      <p>{row.leftText} → {row.rightText} {row.change.signed && ' · ' + row.change.signed}</p>{row.reason && <p>{row.reason}</p>}</section>
    {baseline?.id === candidate.baselineId && baseline && <p className="pale">Recorded baseline · {candidate.baselineReason === 'base' ? 'At the base commit' : 'Earlier compatible main run'}</p>}
    <div className="columns"><Sample run={baseline} metric={row.left} suite={group.leftSuite} text={row.leftText} side="Baseline"/>
      <Sample run={candidate} metric={row.right} suite={group.rightSuite} text={row.rightText} side="Candidate"/></div>
    <a className="button" href={comparisonURL(id,candidate.id)}>Compare runs →</a></div></>;
}
