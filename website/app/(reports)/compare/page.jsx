import {runOptions} from '../../../lib/store.mjs';
import {siteOrigin} from '../../../lib/db.mjs';
import {readRun,comparisonMeta} from '../../../lib/pages';
import {branch,compareRuns,comparisonURL,date,highlight,headlineText} from '../../../lib/compare.mjs';
import {suites} from '../../../lib/schema.mjs';
import {Crumb,Badge,Totals,TimingColumns,TimingRows} from '../components';
import {SplitView,CopyLink} from './controls';

async function selected(searchParams) {
  const {baseline,candidate} = await searchParams;
  return Promise.all([baseline && readRun(baseline),candidate && readRun(candidate)]);
}
export async function generateMetadata({searchParams}) {
  const [left,right] = await selected(searchParams);
  return left && right ? comparisonMeta(left,right,headlineText(highlight(left,right))) : {title:'Compare runs'};
}
function Picker({label,name,run,options}) {
  return <label>{label}<select name={name} defaultValue={run?.id ?? ''} required><option value="">Choose a run</option>
    {options.map(r => <option key={r.id} value={r.id}>{branch(r)} · #{r.runNumber}.{r.attempt} · {r.testedSha.slice(0,7)} · {r.title}</option>)}</select></label>;
}
function Pane({run,label}) {
  return <section className="pane"><p className="eyebrow">{label} · {branch(run)}</p><h2><a href={'/runs/' + run.id}>{run.title}</a></h2>
    <p><code>{run.testedSha.slice(0,7)}</code> · {date(run.measuredAt)}</p><Badge value={run.workflowOutcome}/></section>;
}
export default async function Compare({searchParams}) {
  const [left,right] = await selected(searchParams);
  const options = await runOptions();
  const groups = left && right && compareRuns(left,right);
  const url = siteOrigin() + comparisonURL(left?.id,right?.id);
  return <><Crumb>Compare</Crumb><div className="line heading"><h1>Compare runs</h1>{groups && <div className="actions">
    <a className="button" href={comparisonURL(right.id,left.id)}>Swap runs ⇄</a><CopyLink url={url}/></div>}</div>
    <form className="pickers" action="/compare"><Picker label="Baseline run" name="baseline" run={left} options={options}/>
      <Picker label="Candidate run" name="candidate" run={right} options={options}/><button className="prominent">Compare</button></form>
    {groups ? <><p className="subtitle">{groups.reduce((sum,g) => sum + g.matched,0)} of {groups.reduce((sum,g) => sum + g.rows.length,0)} workloads matched</p>
      <SplitView><div className="panes"><Pane run={left} label="Baseline"/><Pane run={right} label="Candidate"/></div>
      <table className="timings paired" aria-label="Compared workloads"><TimingColumns/>{groups.map(g => <tbody key={g.id}>
        <tr><th className="group-heading" scope="rowgroup" colSpan="4"><h2>{suites[g.id]}</h2>
          <div className="panes profiles">{[g.leftSuite,g.rightSuite].map((s,i) => <div key={i}><b>{i ? 'Candidate' : 'Baseline'} · {s.outcome}</b><p>{s.machine}</p><p>{s.settings}</p>{s.reason && <p>{s.reason}</p>}</div>)}</div>
          <Totals group={g}/></th></tr>
        <TimingRows group={g} run={right} baseline={left}/></tbody>)}</table></SplitView></> :
      <p className="empty">{options.length ? 'Choose both runs to compare their measurements.' : 'No benchmark attempts have been published.'}</p>}</>;
}
