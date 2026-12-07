import {createHash} from 'node:crypto';
import {canonical, ReportError, runID, validatePull, validateReport} from './schema.mjs';
import {highlight} from './compare.mjs';
import {database, repository} from './db.mjs';

const query = (db, sql, args) => db.execute({sql, args});
const summaryColumns = `a.id, a.run_id AS runId, a.run_number AS runNumber, a.attempt, a.pr_number AS prNumber,
 a.head_sha AS headSha, a.base_sha AS baseSha, a.tested_sha AS testedSha, a.measured_at AS measuredAt, a.title,
 a.outcome AS workflowOutcome, a.measurement_status AS measurementStatus, a.baseline_id AS baselineId, a.headline_json`;
function summary(row) {
  if (!row?.id) return null;
  const {headline_json, ...fields} = row;
  return {...fields, headline: JSON.parse(headline_json)};
}
function unpack(row) {
  return row ? {...JSON.parse(row.source_json), id: row.id, baselineId: row.baseline_id,
    baselineReason: row.baseline_reason, headline: JSON.parse(row.headline_json)} : null;
}
export async function getRun(id, db = database()) {
  const {rows} = await query(db, 'SELECT * FROM attempts WHERE repository=? AND id=?', [repository, id]);
  return unpack(rows[0]);
}
const baselineSQL = `SELECT a.id, a.source_json, a.tested_sha FROM attempts a
 WHERE a.repository=? AND a.pr_number IS NULL AND a.run_id != ?
 AND (a.tested_sha=? OR a.measured_at <= ?) AND (? IS NOT NULL OR a.run_number < ?)
 AND EXISTS (SELECT 1 FROM measurements candidate JOIN measurements base ON
   (base.repository,base.suite,base.workload,base.machine,base.config,base.unit,base.statistic) =
   (candidate.repository,candidate.suite,candidate.workload,candidate.machine,candidate.config,candidate.unit,candidate.statistic)
   WHERE candidate.repository=a.repository AND candidate.run_key=? AND base.run_key=a.id
     AND base.value IS NOT NULL AND candidate.value IS NOT NULL)
 ORDER BY (a.tested_sha=?) DESC, a.run_number DESC, a.attempt DESC LIMIT 1`;

export async function storeReport(input, db = database()) {
  const r = validateReport(input, repository);
  const source = canonical(r);
  const digest = createHash('sha256').update(source).digest('hex');
  const id = runID(r);
  const tx = await db.transaction('write');
  try {
    const existing = await query(tx, 'SELECT digest FROM attempts WHERE repository=? AND id=?', [repository, id]);
    if (existing.rows.length) {
      if (existing.rows[0].digest !== digest) throw new ReportError('Attempt already has different content', 409);
      await tx.commit();
      return {id, replay: true};
    }
    const complete = r.suites.filter(s => s.outcome === 'complete').length;
    const hasTimes = r.suites.some(s => s.measurements.some(m => m.status === 'measured'));
    const partial = r.suites.some(s => ['partial','unavailable','failed'].includes(s.outcome));
    const measurementStatus = !r.hasArtifact ? 'No artifact' : !hasTimes ? 'Measurements unavailable' :
      partial ? 'Partial measurements' : complete + (complete === 1 ? ' suite complete' : ' suites complete');
    await query(tx, `INSERT INTO attempts
      (repository,id,run_id,run_number,attempt,pr_number,head_sha,base_sha,tested_sha,title,measured_at,outcome,measurement_status,digest,source_json)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [repository,id,r.runId,r.runNumber,r.attempt,r.prNumber,r.headSha,r.baseSha,r.testedSha,
      r.title,new Date(r.measuredAt).toISOString(),r.workflowOutcome,measurementStatus,digest,source]);
    // Expand both indexes inside SQLite to keep the number of remote round trips independent of workload count.
    const args = [repository, id, JSON.stringify(r.suites)];
    await tx.batch([
      {sql: `INSERT INTO suite_outcomes SELECT ?,?,s.value->>'id',s.value->>'outcome',s.value->>'reason' FROM json_each(?) s`, args},
      {sql: `INSERT INTO measurements SELECT ?,?,s.value->>'id',m.value->>'key',s.value->>'machine',
        m.value->>'config',m.value->>'unit',m.value->>'statistic',m.value->>'status',m.value->>'value',m.value->'samples'
        FROM json_each(?) s, json_each(s.value,'$.measurements') m`, args},
    ]);
    const base = (await query(tx, baselineSQL, [repository,r.runId,r.baseSha,new Date(r.measuredAt).toISOString(),r.prNumber,r.runNumber,id,r.baseSha])).rows[0];
    const headline = highlight(base && JSON.parse(base.source_json), r);
    await query(tx, 'UPDATE attempts SET baseline_id=?,baseline_reason=?,headline_json=? WHERE repository=? AND id=?',
      [base?.id ?? null, base ? (base.tested_sha === r.baseSha ? 'base' : 'earlier') : null, JSON.stringify(headline),repository,id]);
    const scopes = ['workflow/' + r.runId, r.prNumber ? `pr/${r.prNumber}/${r.headSha}` : 'main'];
    await tx.batch(scopes.map(scope => ({sql: `INSERT INTO winners VALUES (?,?,?,?,?)
      ON CONFLICT(repository,scope) DO UPDATE SET run_number=excluded.run_number, attempt=excluded.attempt, run_key=excluded.run_key
      WHERE (excluded.run_number,excluded.attempt) > (winners.run_number,winners.attempt)`,
      args: [repository,scope,r.runNumber,r.attempt,id]})));
    if (r.prNumber) {
      // An old replay may discover a PR. Only the serialized GitHub-head observer can move its recorded head.
      await query(tx, 'INSERT OR IGNORE INTO pull_requests VALUES (?,?,?,?,?)', [repository,r.prNumber,r.headSha,r.title,'']);
    }
    await tx.commit();
    return {id, replay: false};
  } finally { tx.close(); }
}
export async function observePull(input, db = database()) {
  const p = validatePull(input, repository);
  const tx = await db.transaction('write');
  try {
    const result = await query(tx, `INSERT INTO pull_requests VALUES (?,?,?,?,?) ON CONFLICT(repository,number)
      DO UPDATE SET head_sha=excluded.head_sha,title=excluded.title,updated_at=excluded.updated_at
      WHERE excluded.updated_at >= pull_requests.updated_at`,
      [repository,p.number,p.headSha,p.title,new Date(p.updatedAt).toISOString()]);
    const winner = result.rowsAffected ? await getWinner(`pr/${p.number}/${p.headSha}`, tx) : null;
    await tx.commit();
    return winner;
  } finally { tx.close(); }
}
export async function getWinner(scope, db = database()) {
  const {rows} = await query(db, `SELECT ${summaryColumns} FROM winners w JOIN attempts a
    ON a.repository=w.repository AND a.id=w.run_key WHERE w.repository=? AND w.scope=?`, [repository,scope]);
  return summary(rows[0]);
}
export async function getSummary(db = database()) {
  console.info('benchmark.summary.query');
  const [main, pulls] = await Promise.all([getWinner('main', db), query(db, `SELECT p.number,p.title AS prTitle,p.head_sha AS currentHead,
    ${summaryColumns} FROM pull_requests p LEFT JOIN winners w ON w.repository=p.repository AND w.scope='pr/'||p.number||'/'||p.head_sha
    LEFT JOIN attempts a ON a.repository=w.repository AND a.id=w.run_key WHERE p.repository=?
    ORDER BY p.updated_at DESC,p.number DESC LIMIT 50`, [repository])]);
  return {main, pulls: pulls.rows.map(r => ({number:r.number,title:r.prTitle,headSha:r.currentHead,run:summary(r)}))};
}
export async function getPull(number, db = database()) {
  const {rows} = await query(db, 'SELECT number,title,head_sha AS headSha,updated_at AS updatedAt FROM pull_requests WHERE repository=? AND number=?', [repository, number]);
  return rows[0] ? {...rows[0]} : null;
}
export async function history(prNumber, db = database()) {
  const {rows} = await query(db, `SELECT ${summaryColumns} FROM attempts a WHERE a.repository=? AND a.pr_number IS ?
    ORDER BY a.run_number DESC,a.attempt DESC`, [repository,prNumber]);
  return rows.map(summary);
}
export async function runOptions(db = database()) {
  const {rows} = await query(db, `SELECT id,pr_number AS prNumber,run_number AS runNumber,attempt,tested_sha AS testedSha,title
    FROM attempts WHERE repository=? ORDER BY run_number DESC,attempt DESC`, [repository]);
  return rows.map(row => ({...row}));
}
