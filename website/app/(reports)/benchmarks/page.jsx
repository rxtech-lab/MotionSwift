import {connection} from 'next/server';
import {catalog} from '../../../lib/catalog';
import {headlineText, date} from '../../../lib/compare.mjs';
import {repository} from '../../../lib/db.mjs';
import {Badge} from '../components';

export const metadata = {title:'Benchmarks'};
export default async function Benchmarks() {
  await connection();
  const {main,pulls} = await catalog();
  return <><p className="eyebrow">{repository}</p><h1>Benchmarks</h1>
    <div className="line heading"><h2>Latest main</h2><a className="button" href="/compare">Compare runs</a></div>
    <section className="feature"><div className="line"><a href="/main">⑂ main</a>{main && <Badge value={main.workflowOutcome}/>}</div>
      {main ? <><h3><a href={'/runs/' + main.id}>{main.title}</a></h3><p className="code">{main.testedSha.slice(0,7)} · {date(main.measuredAt)}</p>
        <p>{headlineText(main.headline)}</p></> : <p>Waiting for the first main report.</p>}</section>
    <div className="line heading"><h2>Pull requests</h2><form action="/pr" className="inline"><label>PR number <input name="number" type="number" min="1" required placeholder="27"/></label><button>Open PR</button></form></div>
    {pulls.length ? <ul className="list">{pulls.map(p => <li key={p.number}><div><p className="eyebrow">PR #{p.number}</p>
      <h3><a href={'/pr/' + p.number}>{p.title}</a></h3><p>{p.run ? headlineText(p.run.headline) : 'Waiting for a report for ' + p.headSha.slice(0,7)}</p></div>
      <Badge value={p.run?.workflowOutcome ?? 'pending'}/></li>)}</ul> : <p className="empty">Pull request reports will appear here after the first publication.</p>}</>;
}
