import fs from 'node:fs';
import path from 'node:path';
import {readCatalog} from './remotion-compatibility.mjs';

const stages = {compile: 'Compile', discovery: 'Discovery', frame: 'Frame zero'};
const positive = n => Number.isFinite(n) && n > 0;

function assessRevision(record, side) {
  const revision = record[side] ?? {};
  const legacy = side === 'base' && revision.timing === 'unsupported';
  const runs = Array.isArray(revision.lists) ? revision.lists : [];
  const failures = [];
  const missing = new Set();
  const expected = legacy ? 1 : 3;
  if (!legacy && revision.timing !== 'required') missing.add('missing timing capability');
  const paired = runs.length === expected && runs.every((r, i) => r?.pair === i + 1);
  if (!paired) {
    missing.add(`recorded ${runs.length}/${expected} list runs`);
  }
  function failure(stage, diagnostic) {
    if (typeof diagnostic === 'string' && diagnostic.trim()) failures.push({stage, diagnostic});
    else missing.add('missing ' + stage + ' failure diagnostic');
  }
  for (const run of runs) {
    if (run?.error) missing.add(String(run.error));
    if (run?.compile === 'failed' && run.discovery === 'skipped') {
      failure('compile', run.diagnostic);
    } else if (run?.compile === 'passed') {
      if (!legacy && !positive(run.compileMs)) missing.add('missing or invalid compile sample');
      if (run.discovery === 'failed') failure('discovery', run.diagnostic);
      else if (run.discovery !== 'passed') missing.add('missing discovery result');
    } else missing.add('unverified compilation');
  }
  if (runs.some(r => r?.discovery === 'passed')) {
    if (revision.frame?.status === 'failed') failure('frame', revision.frame.diagnostic);
    else if (revision.frame?.status !== 'passed') missing.add(revision.frame?.error || 'missing frame zero result');
  } else if (revision.frame?.status !== 'skipped') missing.add('unverified frame zero result');
  const samples = runs.filter(r => r?.compile === 'passed').map(r => r.compileMs);
  const median = !legacy && paired && samples.length === 3 && samples.every(positive)
    ? samples.sort((a, b) => a - b)[1] : null;
  const failedStages = [...new Set(failures.map(f => stages[f.stage] + ' failed'))];
  const outcome = [...failedStages, ...(missing.size ? ['Incomplete'] : [])].join(', ') || 'Pass';
  return {legacy, median, failures, missing: [...missing], outcome, passed: !failures.length && !missing.size};
}

function compare(item, record) {
  const base = assessRevision(record, 'base');
  const head = assessRevision(record, 'head');
  const missing = [record.error, ...base.missing.map(m => 'base ' + m), ...head.missing.map(m => 'PR ' + m)].filter(Boolean);
  if (record.phase !== 'complete' && !record.error) missing.unshift('stopped during ' + (record.phase || 'collection'));
  if (!record.runner?.node || !record.runner?.arch || !record.runner?.macOS) missing.push('missing runner details');
  const failures = [...base.failures, ...head.failures];
  // A compiler improvement can expose the next limitation in a pinned project.
  // Only the base may still stop at the previous diagnostic.
  const expected = item.knownFailure;
  const matches = (revision, diagnostic) => {
    const count = revision.legacy || expected.stage === 'frame' ? 1 : 3;
    return diagnostic && revision.failures.length === count &&
      revision.failures.every(f => f.stage === expected.stage && f.diagnostic === diagnostic);
  };
  const known = expected && matches(head, expected.diagnostic) &&
    (matches(base, expected.diagnostic) || matches(base, expected.previousBaseDiagnostic));
  let verdict = 'Supported';
  let pass = !missing.length;
  if (base.passed && head.failures.length) {
    verdict = 'Regression';
    pass = false;
  } else if (base.failures.length && head.passed) {
    verdict = 'Newly supported';
  } else if (missing.length) {
    verdict = 'Incomplete';
  } else if (known) {
    verdict = 'Known limitation';
  } else if (failures.length) {
    verdict = 'Unexpected failure';
    pass = false;
  }
  return {base, head, pass, verdict, cause: missing.join(' · ')};
}

function cell(value) {
  return String(value).replace(/\s+/g, ' ').slice(0, 220).replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('|', '&#124;').replaceAll('`', '&#96;');
}

export function compatibilityReport(directory, {baseSha, headSha, job, download}, catalog = readCatalog()) {
  const lines = ['## Open-source Remotion compatibility', '',
    `Compatibility job status is **${cell(job)}**. Compile times are the median of three uncached compilations. Timing changes are informational.`,
    '', '| Project | Composition | Base outcome | PR outcome | Base compile | PR compile | Change | Verdict |',
    '|---|---|---|---|---:|---:|---:|---|'];
  let pass = job === 'success' && download !== 'failure';
  const phaseFile = path.join(directory, 'phase.txt');
  const phase = fs.existsSync(phaseFile) ? fs.readFileSync(phaseFile, 'utf8').trim() : '';
  for (const item of catalog) {
    let result;
    try {
      const record = JSON.parse(fs.readFileSync(path.join(directory, item.id + '.json')));
      if (!baseSha || !headSha || record.id !== item.id || record.commit !== item.commit ||
          record.repository !== item.repository || record.composition !== item.composition ||
          record.baseSha !== baseSha || record.headSha !== headSha) throw new Error('project or tested revisions do not match');
      result = compare(item, record);
    } catch (error) {
      const reason = error.code === 'ENOENT' ? 'missing project record' : error.message;
      result = {pass: false, verdict: 'Incomplete', cause: reason + ' (job ' + job +
        (download === 'failure' ? ', artifact unavailable' : '') + (phase ? ', ' + phase : '') + ')'};
    }
    const {base, head, verdict, cause} = result;
    pass = pass && result.pass;
    const time = rev => rev?.legacy ? 'timing unavailable' : rev?.median != null ? rev.median.toFixed(2) + ' ms' : '—';
    const delta = base?.median && head?.median ? 100 * (head.median - base.median) / base.median : null;
    const change = delta === null ? '—' : delta === 0 ? '0.0%' :
      (delta > 0 ? '+' : '') + delta.toFixed(1) + '% ' + (delta < 0 ? 'faster' : 'slower');
    lines.push(`| [${cell(item.name)}](${item.repository}/tree/${item.commit}) | \`${item.composition}\` | ${base?.outcome ?? '—'} | ${head?.outcome ?? '—'} | ${time(base)} | ${time(head)} | ${change} | ${verdict}${cause ? ' · ' + cell(cause) : ''} |`);
  }
  return {pass, markdown: lines.join('\n')};
}
