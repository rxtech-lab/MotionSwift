import Link from 'next/link';
import {branch, comparisonURL, compareURL, amount} from '../../lib/compare.mjs';
import {engineSuites, engineSummary, ratio} from '../../lib/engines.mjs';
import {timingURL} from '../../lib/pages';
import {EngineExplorer, RendererTip} from './charts';

export function Badge({value, view}) {
  return <span className={'badge ' + value}><span aria-hidden="true">{{success:'✓',failure:'×',pending:'◷'}[value] ?? '•'} </span>{view.status(value)}</span>;
}
export function Crumb({children, view:{copy,href}}) {
  return <nav aria-label={copy.breadcrumb} className="crumb"><a href={href('/benchmarks')}>{copy.benchmarks}</a><span>/</span>{children}</nav>;
}
export function History({id, attempts, current, view}) {
  const {copy, date, href, t, status, text} = view;
  if (!attempts.length) return <section id={id}><h2>{copy.runHistory}</h2><p className="empty">{copy.noAttempts}</p></section>;
  const attempt = run => t('attempt',{number:run.attempt});
  return <section id={id}><div className="line heading"><h2>{copy.runHistory}</h2>
    <form className="inline" action={href('/runs')}><label>{copy.runAttempt} <select name="run" defaultValue={current ?? attempts[0].id}>
      {attempts.map(r => <option key={r.id} value={r.id}>#{r.runNumber} · {attempt(r)} · {r.testedSha.slice(0,7)} · {status(r.workflowOutcome)} · {text(r.measurementStatus)}</option>)}</select></label><button>{copy.openReport}</button></form></div>
    <ul className="list">{attempts.map(r => <li key={r.id}><div><h3><a href={href('/runs/' + r.id)}>{t('run',{number:r.runNumber})} · {attempt(r)}</a></h3>
      <p>{r.title}</p><p className="muted">{date(r.measuredAt)} · <code>{r.testedSha.slice(0,7)}</code> · {text(r.measurementStatus)}{r.prNumber ? ' · ' + text(r.headline.text) : ''}</p></div><Badge value={r.workflowOutcome} view={view}/></li>)}</ul></section>;
}
// Main runs are the reference line, so they never show a baseline: their hero reports the renderers instead.
export function RunCard({id, run, baseline, view}) {
  const {copy, date, href, t, text} = view;
  const h = run.headline, onMain = !run.prNumber;
  const standings = engineSummary(run);
  return <section id={id} className="hero"><div className="line"><span className="eyebrow">{branch(run)} · {t('run',{number:run.runNumber})} · {t('attempt',{number:run.attempt})}</span><Badge value={run.workflowOutcome} view={view}/></div>
    {onMain ? <MainHeadline run={run} standings={standings} view={view}/> : <>
      <p className="workload">{h.label || copy.measurements}</p><p className="result">{text(h.text)}</p>
      {h.left && <p>{h.left} → {h.right}</p>}
      {baseline && <p className="pale">{copy.recordedBaseline} · <a href={href('/runs/' + baseline.id)}>{t('mainAt',{commit:baseline.testedSha.slice(0,7)})}</a> · {date(baseline.measuredAt)}
        {' · '}{run.baselineReason === 'base' ? copy.baseReason : copy.earlierReason}</p>}</>}
    {standings.engines.length > 1 && <Standings standings={standings} view={view}/>}
    <div className="actions"><a href={href('/runs/' + run.id)}>{copy.exactReport} ↗</a>
      <a href={href(onMain ? compareURL([run.id]) : comparisonURL(baseline?.id,run.id))}>{copy.compareRuns} ⇄</a>
      {!onMain && h.key && <a href={href(timingURL(run.id,h.suite,h.key))}>{copy.timingDetail} →</a>}</div></section>;
}
function MainHeadline({run, standings, view:{copy,t,text}}) {
  const leader = [...standings.engines].sort((a,b) => b.wins - a.wins)[0];
  if (leader?.wins) return <><p className="workload">{copy.fastestRenderer}</p>
    <p className="result">{t('winningRenderer',{renderer:leader.label,wins:leader.wins,count:standings.compared})}</p><p>{copy.timedOnMany}</p></>;
  const h = run.headline;
  return <><p className="workload">{h.label || copy.measurements}</p><p className="result">{text(h.right ?? h.text.replace(/ · No .*$/,''))}</p></>;
}
function Standings({standings, view:{copy,t}}) {
  return <div className="standings">{standings.engines.map(e => <div className="stat" key={e.id}>
    <RendererTip id={e.id} label={e.label} slot={e.slot} stats={[[copy.fastestIn,t('winsOf',{wins:e.wins,count:standings.compared})],
      [copy.measured,t('workloadsCount',{count:e.measured})],...(e.vsRemotion ? [[copy.vsRemotion,t('multiplier',{ratio:ratio(e.vsRemotion)})]] : [])]}>
      <p className="tag" tabIndex={0}><i style={{background:`var(--series-${e.slot})`}}/>{e.label}</p></RendererTip>
    <strong>{e.wins} <span>{copy.fastest}</span></strong>
    <small>{e.vsRemotion ? t('geomean',{ratio:ratio(e.vsRemotion),count:e.vsCount}) : t('workloadsMeasured',{count:e.measured})}</small>
  </div>)}</div>;
}
export function RunFacts({id, run, view}) {
  const {copy, date, status} = view;
  const commits = [[copy.testedCommit,run.testedSha],[copy.baseCommit,run.baseSha],...(run.prNumber ? [[copy.prHead,run.headSha]] : [])];
  const counts = Object.entries(run.suites.reduce((all,s) => ({...all,[s.outcome]:(all[s.outcome] || 0) + 1}),{}))
    .map(([k,v]) => v + ' ' + status(k)).join(' · ');
  return <section id={id}><h2>{copy.runDetails}</h2><dl className="facts">
    <dt>{copy.workflow}</dt><dd><Badge value={run.workflowOutcome} view={view}/> · <a href={`https://github.com/${run.repository}/actions/runs/${run.runId}/attempts/${run.attempt}`}>{copy.logs} ↗</a></dd>
    <dt>{copy.measurements}</dt><dd>{run.hasArtifact ? counts : copy.noArtifact}</dd>
    <dt>{copy.measured}</dt><dd>{date(run.measuredAt)}</dd>
    {commits.map(([label,sha]) => <div className="fact" key={label}><dt>{label}</dt><dd><a href={`https://github.com/${run.repository}/commit/${sha}`}><code>{sha}</code></a></dd></div>)}
  </dl></section>;
}
// Tabs are links so each suite has its own shareable URL and works without JavaScript.
export function SuiteTabs({items, active, href, copy}) {
  return <nav className="suite-tabs" aria-label={copy.suites}>{items.map(s => <Link key={s.id} href={href(s.id)} scroll={false}
    aria-current={s.id === active ? 'page' : undefined}>{copy[s.id]}<span>{s.count}</span></Link>)}</nav>;
}
export const pickSuite = (list, requested) =>
  (list.find(s => s.id === requested) ?? list.find(s => s.rows.length) ?? list[0]).id;
export function Timings({id, run, baseline, suite, path, view}) {
  const {copy, href, t, text} = view;
  const list = engineSuites(run, baseline, (group,key) => href(timingURL(run.id,group,key,baseline?.id)));
  const active = list.find(s => s.id === pickSuite(list, suite));
  const tab = s => href(path + '?' + new URLSearchParams({suite:s}) + '#' + (id ?? 'suite-timings'));
  const rightSuite = run.suites.find(s => s.id === active.id);
  return <section id={id ?? 'suite-timings'}><div className="line heading"><h2>{copy.suiteTimings}</h2>
    {baseline && <p className="muted">{copy.comparedToMain} <code>{baseline.testedSha.slice(0,7)}</code></p>}</div>
    <SuiteTabs items={list.map(s => ({id:s.id,count:s.rows.length}))} active={active.id} href={tab} copy={copy}/>
    <section className="suite"><div className="line"><h3>{copy[active.id]}</h3><Badge value={rightSuite?.outcome ?? 'skipped'} view={view}/></div>
      {active.profile?.machine && <p className="profile">{active.profile.machine}<br/>{active.profile.settings}</p>}
      {active.profile?.reason && <p>{text(active.profile.reason)}</p>}
      {baseline && active.rows.length > 0 && <div className="totals"><span>{t('matched',{matched:active.matched,count:active.rows.reduce((n,r) => n + Object.keys(r.cells).length,0)})}</span>
        {active.totals.map(timing => <span key={timing}>{copy.sumMatched} · {text(timing)}</span>)}</div>}
      {active.rows.length ? <EngineExplorer key={active.id} suite={active} hasBaseline={!!baseline}/> : <p className="empty">{copy.noWorkloads}</p>}
    </section></section>;
}
export function Sample({run, metric, text: measurement, suite, side, view}) {
  const {copy, date, href, t, status, text} = view;
  return <section className="sample"><p className="eyebrow">{side} · {run ? branch(run) : 'main'}</p><h2>{text(measurement)}</h2>
    {metric && <><p>{metric.statistic} · {metric.settings}</p><p>{metric.samples.length ? copy.samples + ' · ' + metric.samples.map(n => amount(n,metric.unit)).join(' · ') : copy.noSamples}</p></>}
    {suite?.machine && <p>{suite.machine}</p>}{(metric?.reason ?? suite?.reason) && <pre className="reason">{text(metric?.reason ?? suite.reason)}</pre>}
    {run && <><h3>{run.title}</h3><p>{copy.tested} <code>{run.testedSha}</code></p>{run.prNumber && <p>{copy.prHead} <code>{run.headSha}</code></p>}
      <p>{date(run.measuredAt)} · {status(run.workflowOutcome)}</p><a href={href('/runs/' + run.id)}>{t('viewRun',{id:run.id})} ↗</a></>}</section>;
}
