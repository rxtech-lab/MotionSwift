import {spawn, execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export const catalogFile = new URL('./remotion-projects.json', import.meta.url);
const timingOption = '--compile-timing-json';
const projectBudgetMs = 8 * 60_000;
const ok = 'passed';
const failed = 'failed';
const timedOut = message => /\btimed out\b|async lifecycle did not settle within/i.test(message);

export function readCatalog(file = catalogFile) {
  const projects = JSON.parse(fs.readFileSync(file));
  const ids = new Set();
  for (const item of projects) {
    const paths = [item.directory, item.lockfile, item.entry];
    if (!/^[a-z0-9-]+$/.test(item.id) || ids.has(item.id) ||
        !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(item.repository) || !/^[a-f0-9]{40}$/.test(item.commit) ||
        !item.name || !item.license || !item.composition || path.basename(item.lockfile) !== 'package-lock.json' ||
        paths.some(p => !p || path.isAbsolute(p) || p.split('/').includes('..'))) {
      throw new Error('Invalid Remotion project: ' + item.id);
    }
    ids.add(item.id);
  }
  if (!ids.size) throw new Error('Empty Remotion project catalog');
  return projects;
}

// Each command has its own Unix process group. A project deadline also stops npm, the
// native renderer and compiler grandchildren, leaving the next project its full budget.
async function execute(command, args, {cwd, env, log, deadline}) {
  const remaining = deadline - performance.now();
  if (remaining <= 0) throw new Error('project timeout');
  const stdout = fs.openSync(log + '.out', 'w');
  const stderr = fs.openSync(log + '.err', 'w');
  try {
    const child = spawn(command, args, {cwd, env, detached: true, stdio: ['ignore', stdout, stderr]});
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    }, remaining);
    try {
      const status = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', (code, signal) => {
          if (timedOut || signal) reject(new Error(timedOut ? 'project timeout' : 'terminated by ' + signal));
          else resolve(code);
        });
      });
      return {status, stdout: fs.readFileSync(log + '.out', 'utf8'), stderr: fs.readFileSync(log + '.err', 'utf8')};
    } finally { clearTimeout(timer); }
  } finally { fs.closeSync(stdout); fs.closeSync(stderr); }
}

function requireSuccess(result) {
  if (result.status !== 0) throw new Error((result.stderr || result.stdout).trim() || 'exit ' + result.status);
  return result.stdout.trim();
}

function diagnostic(text, cwd) {
  const message = text.trim().replace(/^Compilation failed: /, '');
  try {
    const entries = JSON.parse(message);
    if (entries.length && entries.every(item => item.file && item.rule && item.message)) {
      return entries.map(item => {
        const file = fs.realpathSync(item.file);
        return item.rule + ' ' + path.relative(fs.realpathSync(cwd), file) + ': ' + item.message;
      }).sort().join('\n');
    }
  } catch { /* Other CLI diagnostics are plain text. Keep the full original log as well. */ }
  return message.replaceAll(cwd + '/', '').slice(0, 4000);
}

function readSample(file) {
  try {
    const {compileMs} = JSON.parse(fs.readFileSync(file));
    if (Number.isFinite(compileMs) && compileMs > 0) return compileMs;
  } catch { /* The caller distinguishes failed compilation from a missing required sample. */ }
  return null;
}

function listStages(result, file, cwd, composition) {
  const compileMs = file ? readSample(file) : null;
  const message = diagnostic(result.stderr || result.stdout, cwd);
  if (result.status !== 0) {
    if (timedOut(message)) return {compile: compileMs === null ? 'unknown' : ok, compileMs, discovery: 'unknown', error: message};
    const compilerError = /^Compilation failed: /.test(result.stderr) ||
      (!file && /^(ms\/|tsgo:|esbuild:|Compiler:)/.test(message));
    if (compilerError && compileMs === null) return {compile: failed, discovery: 'skipped', diagnostic: message};
    // Older list has no stage marker. Only attribute a failure when its diagnostic identifies the stage.
    if (compileMs !== null || (!file && /^(JavaScript:|Runtime |Composition catalog |Composition IDs )/.test(message))) {
      return {compile: ok, compileMs, discovery: failed, diagnostic: message};
    }
    return {compile: 'unknown', discovery: 'unknown', error: 'list failed before a stage could be verified: ' + message};
  }
  const stages = {compile: ok, compileMs};
  if (file && compileMs === null) stages.error = 'missing or invalid compile sample';
  let match;
  try {
    const catalog = JSON.parse(result.stdout);
    match = catalog.find(item => item.id === composition);
  } catch {
    return {...stages, discovery: failed, diagnostic: 'list returned an invalid composition catalog'};
  }
  if (!match) return {...stages, discovery: failed, diagnostic: 'composition not listed: ' + composition};
  if (![match.width, match.height].every(n => Number.isSafeInteger(n) && n > 0)) {
    return {...stages, discovery: failed, diagnostic: 'invalid composition dimensions'};
  }
  return {...stages, discovery: ok, width: match.width, height: match.height};
}

export async function collectProject(item, {out, shas, launchers, runner, timeoutMs = projectBudgetMs}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'motionswift-remotion-'));
  const logs = path.join(out, item.id);
  fs.mkdirSync(logs, {recursive: true});
  const file = path.join(out, item.id + '.json');
  const record = {id: item.id, repository: item.repository, commit: item.commit, composition: item.composition,
    baseSha: shas.base, headSha: shas.head, runner, phase: 'clone', order: []};
  for (const side of ['base', 'head']) record[side] = {timing: 'required', lists: [], frame: {status: 'skipped'}};
  const save = () => {
    fs.writeFileSync(file + '.tmp', JSON.stringify(record, null, 2) + '\n');
    fs.renameSync(file + '.tmp', file);
  };
  const deadline = performance.now() + timeoutMs;
  const env = {PATH: process.env.PATH, HOME: work, TMPDIR: work, LANG: 'en_US.UTF-8', CI: 'true',
    GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', npm_config_userconfig: '/dev/null'};
  async function run(label, command, args, cwd = work, commandEnv = env) {
    record.phase = label;
    save();
    return execute(command, args, {cwd, env: commandEnv, log: path.join(logs, label), deadline});
  }
  try {
    const base = path.join(work, 'base');
    requireSuccess(await run('clone-init', 'git', ['init', '--quiet', base]));
    requireSuccess(await run('clone-fetch', 'git', ['fetch', '--no-tags', '--depth=1', item.repository, item.commit], base));
    requireSuccess(await run('clone-checkout', 'git', ['checkout', '--quiet', '--detach', 'FETCH_HEAD'], base));
    if (requireSuccess(await run('clone-verify', 'git', ['rev-parse', 'HEAD'], base)) !== item.commit) {
      throw new Error('checkout does not match pinned commit');
    }
    record.phase = 'dependency setup';
    fs.accessSync(path.join(base, item.lockfile));
    fs.accessSync(path.join(base, item.directory, item.entry));
    requireSuccess(await run('npm-ci', 'npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'],
      path.dirname(path.join(base, item.lockfile))));
    // Copy after npm ci, preserving relative workspace links. Neither launcher is installed in the input tree.
    requireSuccess(await run('copy', 'cp', ['-R', base, path.join(work, 'head')]));

    function invocation(side, label) {
      const scratch = fs.mkdtempSync(path.join(work, label + '-'));
      const cwd = path.join(work, side, item.directory);
      const isolated = {...env, HOME: scratch, TMPDIR: scratch, XDG_CACHE_HOME: path.join(scratch, 'cache')};
      return {cwd, scratch, cli: (command, args) => run(label, launchers[side],
        [command, '--project', cwd, '--entry', item.entry, ...args], cwd, isolated)};
    }
    for (let pair = 1; pair <= 3; pair++) {
      for (const side of pair % 2 ? ['base', 'head'] : ['head', 'base']) {
        const revision = record[side];
        if (revision.timing === 'unsupported') continue;
        record.order.push({pair, side});
        let call = invocation(side, side + '-list-' + pair);
        let timing = path.join(call.scratch, 'compile.json');
        let result = await call.cli('list', [timingOption, timing]);
        if (side === 'base' && pair === 1 && result.status !== 0 &&
            result.stderr.trim() === 'Unknown or repeated option: ' + timingOption) {
          revision.timing = 'unsupported';
          call = invocation(side, 'base-list-legacy');
          timing = null;
          result = await call.cli('list', []);
        }
        revision.lists.push({pair, ...listStages(result, timing, call.cwd, item.composition)});
        save();
      }
    }
    for (const side of ['base', 'head']) {
      const revision = record[side];
      const composition = revision.lists.find(sample => sample.discovery === ok);
      if (!composition) continue;
      const call = invocation(side, side + '-frame');
      const png = path.join(call.scratch, 'frame.png');
      const result = await call.cli('still', [item.composition, png, '--frame=0']);
      let reason = result.status === 0 ? '' : diagnostic(result.stderr || result.stdout, call.cwd) || 'still failed';
      if (!reason) {
        const header = fs.existsSync(png) ? fs.readFileSync(png).subarray(0, 24) : Buffer.alloc(0);
        if (header.length !== 24 || header.toString('hex', 0, 8) !== '89504e470d0a1a0a' ||
            header.readUInt32BE(16) !== composition.width || header.readUInt32BE(20) !== composition.height) {
          reason = 'missing PNG or incorrect dimensions';
        } else {
          const decoded = await run(side + '-decode', 'ffmpeg', ['-nostdin', '-v', 'error', '-xerror', '-c:v', 'png',
            '-i', png, '-frames:v', '1', '-f', 'null', '-']);
          if (decoded.status !== 0) reason = 'invalid PNG: ' + decoded.stderr.trim();
        }
      }
      if (timedOut(reason)) revision.frame = {status: 'incomplete', error: reason};
      else revision.frame = reason ? {status: failed, diagnostic: reason} : {status: ok};
      save();
    }
    record.phase = 'complete';
  } catch (error) {
    record.error = record.phase + ': ' + error.message;
  } finally {
    save();
    fs.rmSync(work, {recursive: true, force: true});
  }
  return record;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, head, directory] = process.argv.slice(2);
  const shas = {base: process.env.BASE_SHA, head: process.env.HEAD_SHA};
  if (!Object.values(shas).every(sha => /^[a-f0-9]{40}$/.test(sha))) throw new Error('Expected exact base and head SHAs');
  if (process.platform !== 'darwin' || process.arch !== 'arm64') throw new Error('Expected Apple Silicon Node');
  const runner = {platform: process.platform, arch: process.arch, cpu: os.cpus()[0].model, node: process.version,
    macOS: execFileSync('sw_vers', ['-productVersion'], {encoding: 'utf8'}).trim(),
    image: process.env.ImageVersion, name: process.env.RUNNER_NAME ?? os.hostname()};
  const out = path.resolve(directory);
  const launchers = {base: path.resolve(base), head: path.resolve(head)};
  for (const project of readCatalog()) {
    console.log('Checking', project.name);
    const result = await collectProject(project, {out, shas, launchers, runner});
    if (result.error) { console.error(project.name + ': ' + result.error); process.exitCode = 1; }
  }
}
