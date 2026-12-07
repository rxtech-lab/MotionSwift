import {execFileSync} from 'node:child_process';
import {appendFileSync, readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {maxReportBytes, positiveInt, suites, validSha, validateReport, validateSource} from '../website/lib/schema.mjs';

const marker = '<!-- motionswift-bench -->';
const api = 'https://api.github.com';
function ensure(ok, reason) { if (!ok) throw new Error(reason); }
function temporary(error) {
  return error instanceof TypeError || ['TimeoutError','AbortError'].includes(error.name) ||
    [408,425,429,500,502,503,504].includes(error.status) || error.rateLimited;
}
export async function retry(operation, pause = delay) {
  for (let n = 0; ; n++) {
    try { return await operation(); }
    catch (error) {
      if (n >= 4 || !temporary(error)) throw error;
      await pause(Math.min(60000, Math.max(1000 * 2 ** n, error.retryMs || 0)));
    }
  }
}
async function checked(url, init = {}) {
  const res = await fetch(url, {signal: AbortSignal.timeout(45000), redirect: 'error', ...init});
  if (!res.ok) {
    const error = new Error('HTTP ' + res.status + ' from ' + new URL(url).hostname);
    error.status = res.status;
    error.rateLimited = res.status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.has('retry-after'));
    error.retryMs = Number(res.headers.get('retry-after')) * 1000;
    throw error;
  }
  return res;
}
function clients(env) {
  const site = new URL(env.BENCHMARK_SITE_URL);
  ensure(site.protocol === 'https:' && site.href === site.origin + '/', 'Expected an HTTPS site origin');
  const headers = {Authorization: 'Bearer ' + env.GH_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'MotionSwift-Benchmarks'};
  const root = api + '/repos/' + env.GITHUB_REPOSITORY;
  async function gh(path, method = 'GET', data) {
    return (await checked(root + path, {method, headers, ...(data && {body: JSON.stringify(data)})})).json();
  }
  async function post(path, data) {
    return (await checked(site.origin + path, {method: 'POST', headers: {'content-type': 'application/json',
      Authorization: 'Bearer ' + env.BENCHMARK_UPLOAD_TOKEN}, body: JSON.stringify(data)})).json();
  }
  async function archive(id) {
    const url = root + '/actions/artifacts/' + id + '/zip';
    const redirect = await fetch(url, {headers, redirect: 'manual', signal: AbortSignal.timeout(30000)});
    if (redirect.status !== 302) throw Object.assign(new Error('Artifact download returned ' + redirect.status), {status:redirect.status});
    const target = new URL(redirect.headers.get('location'));
    ensure(target.protocol === 'https:', 'Invalid artifact URL');
    const res = await checked(target);
    const parts = [];
    let size = 0;
    for await (const part of res.body) {
      size += part.length;
      ensure(size <= maxReportBytes + 65536, 'Oversized artifact archive');
      parts.push(part);
    }
    return readArchive(Buffer.concat(parts));
  }
  return {gh, post, archive, origin:site.origin};
}
// Read just one bounded JSON member in memory. No paths from the archive are written to disk.
export function readArchive(bytes) {
  const python = `import io, sys, zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:
    items = z.infolist()
    if len(items) != 1 or items[0].filename != 'report.json' or items[0].file_size > ${maxReportBytes}:
        raise ValueError('Unexpected report archive')
    with z.open(items[0]) as f:
        data = f.read(${maxReportBytes + 1})
        if len(data) > ${maxReportBytes}: raise ValueError('Report too large')
        sys.stdout.buffer.write(data)`;
  return JSON.parse(execFileSync('python3', ['-I', '-c', python], {input: bytes, maxBuffer:maxReportBytes + 1, stdio:['pipe','pipe','pipe']}));
}
async function verifiedWorkflowRun(gh, repository, file, id, attempt) {
  ensure(positiveInt(id) && positiveInt(attempt), 'Invalid workflow identity');
  const [run, workflow] = await Promise.all([
    gh(`/actions/runs/${id}/attempts/${attempt}`), gh('/actions/workflows/' + file),
  ]);
  ensure(run.repository.full_name === repository && run.workflow_id === workflow.id && workflow.path === '.github/workflows/' + file &&
    run.id === id && run.run_attempt === attempt && run.status === 'completed' && validSha(run.head_sha), 'Unexpected GitHub run or workflow');
  return run;
}

async function verifiedRevision(gh, repository, run) {
  const isPR = run.event === 'pull_request';
  ensure(isPR || (run.event === 'push' && run.head_branch === 'main'), 'Unexpected benchmark event');
  const identity = isPR
    ? /^bench\/pr\/([1-9]\d*)\/([a-f0-9]{40})\/([a-f0-9]{40}) (.+)$/s.exec(run.display_title)
    : /^bench\/main\/([a-f0-9]{40})\/([a-f0-9]{40})$/.exec(run.display_title);
  ensure(identity, 'Benchmark run has no event-time identity');
  const prNumber = isPR ? Number(identity[1]) : null;
  const baseSha = identity[isPR ? 2 : 1], testedSha = identity[isPR ? 3 : 2], headSha = run.head_sha;
  const tested = await gh('/git/commits/' + testedSha);
  ensure(tested.sha === testedSha, 'Unknown tested commit');
  let title;
  if (isPR) {
    const pull = await gh('/pulls/' + prNumber);
    ensure(pull.number === prNumber && pull.base.repo.full_name === repository, 'Unexpected PR repository');
    const association = run.pull_requests?.find(p => p.number === prNumber);
    if (association?.head?.sha !== headSha || association?.base?.sha !== baseSha) {
      // GitHub can omit the association for forks or return the PR's current commits after a new push.
      ensure(run.head_repository?.id && run.head_repository.id === pull.head.repo?.id && run.head_branch === pull.head.ref, 'Unknown PR source');
      if (pull.head.sha !== headSha) {
        const associated = await gh('/commits/' + headSha + '/pulls?per_page=100');
        ensure(associated.some(p => p.number === prNumber && p.base.repo.full_name === repository), 'Unverified historical PR association');
      }
    }
    ensure(tested.parents?.length === 2 && tested.parents[0].sha === baseSha && tested.parents[1].sha === headSha,
      'Tested merge parents do not match the PR base and head');
    title = identity[4];
  } else {
    ensure(testedSha === headSha && run.head_repository?.full_name === repository, 'Unexpected main revision');
    if (!/^0+$/.test(baseSha)) ensure((await gh('/git/commits/' + baseSha)).sha === baseSha, 'Unknown main reference');
    title = tested.message.split('\n')[0] || 'main';
  }
  return {prNumber, baseSha, headSha, testedSha, title:title.replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0,500)};
}

export async function verifiedObservation({gh}, repository, id, attempt) {
  const run = await verifiedWorkflowRun(gh, repository, 'observe-benchmark-pull.yml', id, attempt);
  ensure(run.event === 'pull_request' && run.conclusion === 'success', 'Unexpected benchmark PR observation');
  const {prNumber} = await verifiedRevision(gh, repository, run);
  return prNumber;
}

export async function verifiedReport({gh, archive}, repository, id, attempt) {
  const run = await verifiedWorkflowRun(gh, repository, 'benchmark.yml', id, attempt);
  const revision = await verifiedRevision(gh, repository, run);
  const meta = {version:1, repository, runId:id, attempt, ...revision};
  const name = `benchmark-report-${id}-${attempt}`;
  const list = await gh(`/actions/runs/${id}/artifacts?name=${name}&per_page=2`);
  ensure(list.total_count <= 1, 'Ambiguous artifact');
  const item = list.artifacts[0];
  let source;
  if (item) {
    ensure(item.name === name && !item.expired && item.workflow_run?.id === id &&
      item.workflow_run.head_sha === revision.headSha && item.size_in_bytes > 0 && item.size_in_bytes <= maxReportBytes + 65536, 'Invalid or expired artifact');
    source = validateSource(await archive(item.id), repository);
    for (const [key, value] of Object.entries(meta)) ensure(source[key] === value, 'Artifact mismatch for ' + key);
  } else {
    source = {...meta, suites:Object.keys(suites).map(id => ({id, outcome:'unavailable', reason:'No report artifact', measurements:[]}))};
  }
  return validateReport({...source, runNumber:run.run_number, workflowOutcome:run.conclusion, measuredAt:run.run_started_at,
    hasArtifact:Boolean(item)}, repository);
}
function escapeMarkdown(value) {
  return value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/([\\\[\]()*_`~#!|])/g,'\\$1').replaceAll('@','@' + '\u200b');
}
export async function reconcile({gh, post, origin}, repository, number, pause) {
  ensure(positiveInt(number), 'Invalid PR number');
  // On every retry, including after an ambiguous comment creation, reread both sources of truth.
  await retry(async () => {
    const pull = await gh('/pulls/' + number);
    ensure(pull.number === number && pull.base.repo.full_name === repository, 'Unexpected PR');
    const {winner} = await post('/api/pulls', {repository, number, headSha:pull.head.sha, title:pull.title, updatedAt:pull.updated_at});
    if (!winner) return;
    ensure(winner.prNumber === number && winner.headSha === pull.head.sha && /^\d+-\d+$/.test(winner.id), 'Wrong winner');
    const url = origin + '/runs/' + winner.id;
    const headline = [winner.headline.label,winner.headline.text].filter(Boolean).join(' · ');
    const body = `${marker}\n**Benchmark · ${escapeMarkdown(winner.workflowOutcome)}** · \`${winner.testedSha.slice(0,7)}\`\n\n${escapeMarkdown(headline)}\n\n[![Benchmark preview](${url}/preview.png)](${url})\n\n[View full report](${url})`;
    for (let page = 1; ; page++) {
      const comments = await gh(`/issues/${number}/comments?per_page=100&page=${page}`);
      const existing = comments.find(c => c.user?.login === 'github-actions[bot]' && c.body?.startsWith(marker));
      if (existing) {
        if (existing.body !== body) await gh('/issues/comments/' + existing.id, 'PATCH', {body});
        return;
      }
      if (comments.length < 100) break;
    }
    await gh('/issues/' + number + '/comments', 'POST', {body});
  }, pause);
}
async function main(env) {
  const repository = env.GITHUB_REPOSITORY;
  const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  ensure(event.repository.full_name === repository, 'Unexpected event repository');
  const io = clients(env);
  if (process.argv[2] === 'comment') return reconcile(io, repository, Number(env.PR_NUMBER));
  const workflowRun = event.workflow_run;
  const runId = Number(env.REPLAY_RUN_ID || workflowRun?.id);
  const attempt = Number(env.REPLAY_ATTEMPT || workflowRun?.run_attempt);
  let number;
  if (env.GITHUB_EVENT_NAME === 'workflow_run' && workflowRun?.name === 'Observe benchmark pull request') {
    number = await retry(() => verifiedObservation(io, repository, runId, attempt));
  } else {
    const report = await retry(() => verifiedReport(io, repository, runId, attempt));
    await retry(() => io.post('/api/reports', report));
    number = report.prNumber;
  }
  if (number) {
    ensure(positiveInt(number), 'Invalid PR number');
    appendFileSync(env.GITHUB_OUTPUT, 'pr=' + number + '\n');
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await main(process.env);
