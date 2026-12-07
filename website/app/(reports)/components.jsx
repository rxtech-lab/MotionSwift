import {compareRuns, date, branch, comparisonURL, amount} from '../../lib/compare.mjs';
import {suites} from '../../lib/schema.mjs';
import {timingURL} from '../../lib/pages';

export function Badge({value}) {
  return <span className={'badge ' + value}><span aria-hidden="true">{{success:'✓',failure:'×',pending:'◷'}[value] ?? '•'} </span>{value.replaceAll('_',' ')}</span>;
}
export function Crumb({children}) {
  return <nav aria-label="Breadcrumb" className="crumb"><a href="/benchmarks">Benchmarks</a><span>/</span>{children}</nav>;
}
export function History({id, attempts, current, title='Run history'}) {
  if (!attempts.length) return <section id={id}><h2>{title}</h2><p className="empty">No attempts recorded.</p></section>;
  return <section id={id}><div className="line heading"><h2>{title}</h2>
    <form className="inline" action="/runs"><label>Run attempt <select name="run" defaultValue={current ?? attempts[0].id}>
      {attempts.map(r => <option key={r.id} value={r.id}>#{r.runNumber} · Attempt {r.attempt} · {r.testedSha.slice(0,7)} · {r.workflowOutcome} · {r.measurementStatus}</option>)}</select></label><button>Open report</button></form></div>
    <ul className="list">{attempts.map(r => <li key={r.id}><div><h3><a href={'/runs/' + r.id}>Run {r.runNumber} · Attempt {r.attempt}</a></h3>
      <p>{r.title}</p><p className="muted">{date(r.measuredAt)} · <code>{r.testedSha.slice(0,7)}</code> · {r.measurementStatus} · {r.headline.text}</p></div><Badge value={r.workflowOutcome}/></li>)}</ul></section>;
}
export function RunCard({id, run, baseline}) {
  const h = run.headline;
  return <section id={id} className="hero"><div className="line"><span className="eyebrow">{branch(run)} · Run {run.runNumber} · Attempt {run.attempt}</span><Badge value={run.workflowOutcome}/></div>
    <p className="workload">{h.label || 'Measurements'}</p><p className="result">{h.text}</p>
    {h.left && <p>{h.left} → {h.right}</p>}
    {baseline && <p className="pale">Recorded baseline · <a href={'/runs/' + baseline.id}>main at {baseline.testedSha.slice(0,7)}</a> · {date(baseline.measuredAt)}
      {' · '}{run.baselineReason === 'base' ? 'At the base commit' : 'Earlier compatible main run'}</p>}
    <div className="actions"><a href={'/runs/' + run.id}>Exact report ↗</a><a href={comparisonURL(baseline?.id,run.id)}>Compare runs ⇄</a>
      {h.key && <a href={timingURL(run.id,h.suite,h.key)}>Timing detail →</a>}</div></section>;
}
export function RunFacts({id, run}) {
  const commits = [['Tested commit',run.testedSha],['Base commit',run.baseSha],...(run.prNumber ? [['PR head',run.headSha]] : [])];
  const counts = Object.entries(run.suites.reduce((all,s) => ({...all,[s.outcome]:(all[s.outcome] || 0) + 1}),{}))
    .map(([k,v]) => v + ' ' + k).join(' · ');
  return <section id={id}><h2>Run details</h2><dl className="facts">
    <dt>Workflow</dt><dd><Badge value={run.workflowOutcome}/> · <a href={`https://github.com/${run.repository}/actions/runs/${run.runId}/attempts/${run.attempt}`}>GitHub logs ↗</a></dd>
    <dt>Measurements</dt><dd>{run.hasArtifact ? counts : 'Unavailable · No artifact'}</dd>
    <dt>Measured</dt><dd>{date(run.measuredAt)}</dd>
    {commits.map(([label,sha]) => <div className="fact" key={label}><dt>{label}</dt><dd><a href={`https://github.com/${run.repository}/commit/${sha}`}><code>{sha}</code></a></dd></div>)}
  </dl></section>;
}
export function Totals({group}) {
  return <div className="totals"><span>{group.matched} of {group.rows.length} workloads matched</span>
    {group.totals.map(t => <span key={t.statistic + t.unit}>Sum of matched {t.statistic} timings · {t.change.label}</span>)}</div>;
}
export function TimingColumns() {
  return <thead><tr><th scope="col">Benchmark</th><th scope="col">Baseline</th><th scope="col">Candidate</th><th scope="col">Change</th></tr></thead>;
}
export function TimingRows({group, run, baseline}) {
  return group.rows.map(row => <tr className="workload-row" key={row.key}><th scope="row"><a href={timingURL(run.id,group.id,row.key,baseline?.id)}>{row.label}</a>
      <small>{(row.right ?? row.left).statistic}</small></th><td>{row.leftText}</td><td>{row.rightText}</td>
      <td className={row.change.tone}><strong>{row.change.label}</strong>{row.change.signed && <small>{row.change.signed}</small>}{row.reason && <small>{row.reason}</small>}</td></tr>);
}
export function Timings({id, run, baseline}) {
  const groups = compareRuns(baseline,run);
  return <section id={id}><h2>Suite timings</h2>{groups.map(g => <section className="suite" key={g.id}>
    <div className="line"><h3>{suites[g.id]}</h3><Badge value={g.rightSuite.outcome}/></div>
    {g.rightSuite.machine && <p className="profile">{g.rightSuite.machine}<br/>{g.rightSuite.settings}</p>}
    {g.rightSuite.reason && <p>{g.rightSuite.reason}</p>}
    {!!g.rows.length && <><Totals group={g}/><table className="timings"><TimingColumns/><tbody>
      <TimingRows group={g} run={run} baseline={baseline}/></tbody></table></>}</section>)}</section>;
}
export function Sample({run, metric, text, suite, side}) {
  return <section className="sample"><p className="eyebrow">{side} · {run ? branch(run) : 'main'}</p><h2>{text}</h2>
    {metric && <><p>{metric.statistic} · {metric.settings}</p><p>{metric.samples.length ? 'Samples · ' + metric.samples.map(n => amount(n,metric.unit)).join(' · ') : 'No samples recorded'}</p></>}
    {suite?.machine && <p>{suite.machine}</p>}{(metric?.reason ?? suite?.reason) && <pre className="reason">{metric?.reason ?? suite.reason}</pre>}
    {run && <><h3>{run.title}</h3><p>Tested <code>{run.testedSha}</code></p>{run.prNumber && <p>PR head <code>{run.headSha}</code></p>}
      <p>{date(run.measuredAt)} · {run.workflowOutcome}</p><a href={'/runs/' + run.id}>View run {run.id} ↗</a></>}</section>;
}
