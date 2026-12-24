import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {collectProject, readCatalog} from '../perf/remotion-compatibility.mjs';
import {compatibilityReport} from '../perf/remotion-report.mjs';

const baseSha = 'a'.repeat(40);
const headSha = 'b'.repeat(40);
const runner = {node: 'v22.19.0', macOS: '26', arch: 'arm64'};
const context = {baseSha, headSha, job: 'success'};
const projects = readCatalog();
const combiner = fileURLToPath(new URL('../perf/combine-summaries.mjs', import.meta.url));
const passingList = (compileMs, i) => ({pair: i + 1, compile: 'passed', discovery: 'passed', compileMs});
const passing = samples => ({timing: 'required', lists: samples.map(passingList), frame: {status: 'passed'}});

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'compatibility-test-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  return dir;
}

function record(item, base = passing([120, 80, 100]), head = passing([99, 90, 89])) {
  const {id, commit, repository, composition} = item;
  return {id, commit, repository, composition, baseSha, headSha, phase: 'complete', runner, base, head};
}

function write(dir, item, data) {
  fs.writeFileSync(path.join(dir, item.id + '.json'), JSON.stringify(data));
}

test('reports every pinned project on a timed-out job and a partial artifact, then applies the existing gates', t => {
  const out = temporary(t);
  const dir = path.join(out, 'compatibility');
  fs.mkdirSync(dir);
  function combine(env = {}) {
    execFileSync(process.execPath, [combiner, out], {env: {...process.env, BASE_SHA: baseSha, HEAD_SHA: headSha,
      MEASUREMENT_RESULT: 'success', LYRIC_RESULT: 'skipped', LYRIC_REQUIRED: 'false', COMPATIBILITY_RESULT: 'success', ...env}});
    const summary = fs.readFileSync(path.join(out, 'summary.md'), 'utf8');
    const comment = fs.readFileSync(path.join(out, 'comment.md'), 'utf8');
    for (const project of projects) {
      const link = project.repository + '/tree/' + project.commit;
      assert.equal(summary.split(link).length, 2);
      assert.equal(comment.split(link).length, 2);
      assert.ok(comment.indexOf('<details>') < 0 || comment.indexOf(link) < comment.indexOf('<details>'));
    }
    return {comment, ...JSON.parse(fs.readFileSync(path.join(out, 'verdict.json')))};
  }
  const empty = combine({COMPATIBILITY_RESULT: 'timed_out', COMPATIBILITY_DOWNLOAD: 'failure'});
  assert.equal(empty.pass, false);
  assert.match(empty.comment, /missing project record \(job timed_out, artifact unavailable\)/);
  assert.doesNotMatch(empty.comment, /\d%/);
  // A retry with no downloads must not use the generated summary as a render measurement.
  assert.equal(combine().renderPass, false);
  fs.writeFileSync(path.join(out, 'summary.md'), '## Short\n| Fixture | Size |\n');
  write(dir, projects[0], record(projects[0]));
  const partial = combine();
  assert.equal(partial.pass, false);
  assert.match(partial.comment, /100\.00 ms \| 90\.00 ms \| -10\.0% faster/);
  assert.match(partial.comment, /missing project record/);
  for (const item of projects) write(dir, item, record(item));
  assert.equal(combine().pass, true);
  assert.equal(combine({LYRIC_REQUIRED: 'true'}).pass, false);
  assert.equal(combine({MEASUREMENT_RESULT: 'failure'}).pass, false);
  assert.equal(combine({COMPATIBILITY_RESULT: 'failure'}).pass, false);
});

test('requires matching pins, all samples and precise failure evidence, including on a timingless base', t => {
  const dir = temporary(t);
  const item = projects.find(p => p.knownFailure);
  const failure = diagnostic => ({timing: 'required', frame: {status: 'skipped'},
    lists: [1, 2, 3].map(pair => ({pair, compile: 'failed', discovery: 'skipped', diagnostic}))});
  const expected = failure(item.knownFailure.diagnostic);
  function report(data) {
    write(dir, item, data);
    return compatibilityReport(dir, context, [item]);
  }
  assert.equal(report(record(item, expected, expected)).pass, true);
  assert.match(report(record(item, expected, expected)).markdown, /Known limitation/);
  assert.equal(report(record(item, expected, failure(item.knownFailure.diagnostic + ' and another failure'))).pass, false);
  const previous = failure(item.knownFailure.previousBaseDiagnostic);
  assert.equal(report(record(item, previous, expected)).pass, true);
  assert.equal(report(record(item, expected, previous)).pass, false);
  assert.equal(report(record(item, previous, previous)).pass, false);
  const mixed = failure(item.knownFailure.previousBaseDiagnostic);
  mixed.lists[1] = expected.lists[1];
  assert.equal(report(record(item, mixed, expected)).pass, false);
  mixed.lists[1] = passingList(92, 1);
  mixed.frame = {status: 'passed'};
  assert.equal(report(record(item, mixed, expected)).pass, false);
  const wrongStage = passing([1, 2, 3]);
  wrongStage.frame = {status: 'failed', diagnostic: item.knownFailure.diagnostic};
  assert.match(report(record(item, expected, wrongStage)).markdown, /Unexpected failure/);
  const bothPass = record(item, passing([70, 100, 80]), passing([90, 82, 110]));
  assert.match(report(bothPass).markdown, /\+12\.5% slower/);
  const old = {timing: 'unsupported', lists: [{pair: 1, compile: 'passed', discovery: 'passed'}], frame: {status: 'passed'}};
  const legacy = report(record(item, old, bothPass.head));
  assert.equal(legacy.pass, true);
  assert.match(legacy.markdown, /timing unavailable \| 90\.00 ms \| — \| Supported/);
  assert.match(report(record(item, old, expected)).markdown, /Regression/);
  assert.match(report(record(item, {...expected, timing: 'unsupported', lists: expected.lists.slice(0, 1)}, bothPass.head)).markdown, /Newly supported/);
  const missing = report(record(item, old, passing([1, null, 2])));
  assert.equal(missing.pass, false);
  assert.match(missing.markdown, /missing or invalid compile sample/);
  assert.doesNotMatch(missing.markdown, /\d%/);
  assert.equal(report(record(item, old, old)).pass, false);
  for (const field of ['headSha', 'baseSha', 'commit', 'id', 'composition']) {
    const stale = report({...bothPass, [field]: 'stale'});
    assert.equal(stale.pass, false);
    assert.match(stale.markdown, /revisions do not match/);
  }
  write(dir, item, '{');
  assert.equal(compatibilityReport(dir, context, [item]).pass, false);
});

test('paired launchers distinguish a lost composition, a restored one and a corrupt frame', async t => {
  const dir = temporary(t);
  const source = path.join(dir, 'source');
  fs.mkdirSync(source);
  const git = (...args) => execFileSync('git', args, {cwd: source, encoding: 'utf8'}).trim();
  git('init', '--quiet');
  fs.writeFileSync(path.join(source, 'index.tsx'), 'export default "Clip"');
  fs.writeFileSync(path.join(source, 'package.json'), '{"name":"fixture","version":"1.0.0","private":true}');
  fs.writeFileSync(path.join(source, 'package-lock.json'), '{"lockfileVersion":3,"packages":{"":{"name":"fixture","version":"1.0.0"}}}');
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@localhost', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
  const item = {...projects[0], id: 'fixture', name: 'Fixture', directory: '.', entry: 'index.tsx',
    composition: 'Clip', repository: source, commit: git('rev-parse', 'HEAD')};
  const reference = fileURLToPath(new URL('../headless/media/reference/0.png', import.meta.url));
  function launcher(name, brokenId, corrupt = false) {
    const script = path.join(dir, name);
    fs.writeFileSync(script, `#!${process.execPath}
const fs = require('node:fs');
const [cmd, ...args] = process.argv.slice(2);
if (fs.realpathSync(args[1]) !== fs.realpathSync('.') || args[3] !== 'index.tsx') process.exit(2);
if (cmd === 'list') {
  const file = args[args.indexOf('--compile-timing-json') + 1];
  if (fs.existsSync(file)) process.exit(3);
  fs.writeFileSync(file, '{"compileMs":100}');
  console.log(JSON.stringify([{id:${JSON.stringify(brokenId ? 'ClipExtra' : 'Clip')}, width:192, height:96}]));
} else {
  if (args[4] !== 'Clip' || !args.includes('--frame=0')) process.exit(4);
  const png = fs.readFileSync(${JSON.stringify(reference)});
  fs.writeFileSync(args[5], ${corrupt} ? png.subarray(0, 24) : png);
}`, {mode: 0o755});
    return script;
  }
  const good = launcher('good', false);
  const broken = launcher('wrong-id', true);
  const options = {out: dir, shas: {base: baseSha, head: headSha}, runner};
  async function check(base, head) {
    const row = await collectProject(item, {...options, launchers: {base, head}});
    assert.equal(row.error, undefined);
    return {row, ...compatibilityReport(dir, context, [item])};
  }
  const regression = await check(good, broken);
  assert.deepEqual(regression.row.order.map(r => r.side), ['base', 'head', 'head', 'base', 'base', 'head']);
  assert.equal(regression.pass, false);
  assert.match(regression.markdown, /Discovery failed.*Regression/);
  assert.equal(regression.row.head.frame.status, 'skipped');
  const restored = await check(broken, good);
  assert.equal(restored.pass, true);
  assert.match(restored.markdown, /Newly supported/);
  const frame = await check(good, launcher('corrupt', false, true));
  assert.equal(frame.pass, false);
  assert.match(frame.markdown, /Frame zero failed.*Regression/);
  const badClone = {...item, id: 'missing-clone', repository: path.join(dir, 'absent')};
  await collectProject(badClone, {...options, launchers: {base: good, head: good}});
  const partial = compatibilityReport(dir, context, [badClone, item]);
  assert.equal(partial.pass, false);
  assert.match(partial.markdown, /Incomplete.*clone-fetch/);
  assert.match(partial.markdown, /Frame zero failed.*Regression/);
  const timeout = await collectProject(item, {...options, launchers: {base: good, head: good}, timeoutMs: 1});
  assert.match(timeout.error, /timeout/);
  assert.equal(compatibilityReport(dir, context, [item]).pass, false);
});
