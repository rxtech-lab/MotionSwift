import {suites} from './schema.mjs';

export const formatNumber = value => Number(value.toPrecision(4)).toLocaleString('en-US', {maximumSignificantDigits: 4});
export const amount = (value, unit) => `${formatNumber(value)} ${unit}`;
export const branch = run => run.prNumber ? 'PR #' + run.prNumber : 'main';
export const date = value => new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC'}).format(new Date(value)) + ' UTC';

export function change(base, candidate, unit) {
  const delta = candidate - base;
  const pct = base === 0 ? null : delta / base * 100;
  const absolute = Math.abs(delta);
  const duration = unit === 's' ? `${formatNumber(absolute)} second${absolute === 1 ? '' : 's'}` : amount(absolute, unit);
  const sign = delta < 0 ? '−' : delta > 0 ? '+' : '';
  const label = delta === 0 ? 'No change' : `${duration} ${delta < 0 ? 'faster' : 'slower'}${pct === null ? '' : ' (' + formatNumber(Math.abs(pct)) + '%)'}`;
  const signed = sign + amount(absolute, unit) + (pct === null || delta === 0 ? '' : ' (' + sign + formatNumber(Math.abs(pct)) + '%)');
  return {label, delta, pct, signed, tone: delta < 0 ? 'faster' : delta > 0 ? 'slower' : ''};
}
function missing(suite, row) {
  if (row?.status === 'measured') return amount(row.value, row.unit);
  if (row) return {failed: 'Failed', unavailable: 'Unavailable', skipped: 'Not in run'}[row.status];
  if (!suite || suite.outcome === 'skipped') return 'Suite missing';
  return {complete: 'Not in run', partial: 'Failed', failed: 'Failed', unavailable: 'Unavailable'}[suite.outcome];
}
function compareRow(leftSuite, rightSuite, left, right) {
  const metric = right ?? left;
  const row = {key: metric.key, label: metric.label, suite: (rightSuite ?? leftSuite).id, left, right,
    leftText: missing(leftSuite, left), rightText: missing(rightSuite, right), eligible: false};
  const hasLeft = left?.status === 'measured', hasRight = right?.status === 'measured';
  if (!hasLeft || !hasRight) {
    return {...row, change: {label: hasLeft ? 'Baseline only' : hasRight ? 'Candidate only' : 'No comparison'}};
  }
  const differences = [];
  if (leftSuite.machine !== rightSuite.machine) differences.push('Different machine classes');
  if (left.config !== right.config) differences.push('Different settings');
  if (left.unit !== right.unit) differences.push('Different units');
  if (left.statistic !== right.statistic) differences.push('Different statistics');
  if (differences.length) return {...row, change: {label: 'No comparison'}, reason: differences.join(' · ')};
  return {...row, eligible: true, change: change(left.value, right.value, right.unit)};
}
export function compareRuns(baseline, candidate) {
  return Object.keys(suites).map(id => {
    const leftSuite = baseline?.suites.find(s => s.id === id), rightSuite = candidate?.suites.find(s => s.id === id);
    const left = new Map(leftSuite?.measurements.map(m => [m.key, m]));
    const right = new Map(rightSuite?.measurements.map(m => [m.key, m]));
    const rows = [...new Set([...right.keys(), ...left.keys()])].map(key => compareRow(leftSuite, rightSuite, left.get(key), right.get(key)));
    const matched = rows.filter(r => r.eligible);
    const groups = new Map();
    for (const {left, right} of matched) {
      const key = right.statistic + '/' + right.unit;
      const total = groups.get(key) ?? {unit: right.unit, statistic: right.statistic, left: 0, right: 0, count: 0};
      total.left += left.value;
      total.right += right.value;
      total.count++;
      groups.set(key, total);
    }
    const totals = [...groups.values()].map(g => ({...g, change: change(g.left, g.right, g.unit)}));
    return {id, leftSuite, rightSuite, rows, matched: matched.length, totals};
  });
}
export function highlight(baseline, candidate) {
  const rows = compareRuns(baseline, candidate).flatMap(s => s.rows);
  const row = rows.find(r => r.eligible) ?? rows.find(r => r.right?.status === 'measured');
  if (!row) return {text: candidate.hasArtifact ? 'No timing measurements' : 'Measurements unavailable · No artifact'};
  const text = row.eligible ? row.change.label : row.rightText + (baseline ? ' · No comparison' : ' · No matching main run');
  return {text, label: row.label, suite: row.suite, key: row.key, left: row.eligible ? row.leftText : null, right: row.rightText, tone: row.change.tone};
}
export function headlineText(headline) {
  return [headline.label, headline.text].filter(Boolean).join(' · ');
}
export function comparisonURL(baseline, candidate) {
  const query = new URLSearchParams();
  if (baseline) query.set('baseline', baseline);
  if (candidate) query.set('candidate', candidate);
  return '/compare?' + query;
}
// Two runs keep the original baseline/candidate link so shared comparisons stay valid; more runs repeat `run`.
export function compareURL(ids, suite) {
  const query = new URLSearchParams();
  if (ids.length === 2) {
    query.set('baseline', ids[0]);
    query.set('candidate', ids[1]);
  } else for (const id of ids) query.append('run', id);
  if (suite) query.set('suite', suite);
  return '/compare?' + query;
}
