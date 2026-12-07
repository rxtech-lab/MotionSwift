import {spawn} from 'node:child_process';
import {once} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {pipeline} from 'node:stream/promises';
import {fileURLToPath} from 'node:url';
import {generateLyricAssets} from './lyric-assets.mjs';
import {checkpoint} from './report-capture.mjs';
import {createHash} from 'node:crypto';

const compositions = ['LyricStills', 'LyricVideo'];
const sampledFrames = [15, 58, 105, 145, 189, 230];
const frameCount = 240;
const measuredPairs = 5;
const maxSlowdown = 0.05;
const maxPixelError = 0.02;
const fixture = fileURLToPath(new URL('../fixtures/lyric-preview/', import.meta.url));

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * fraction) - 1];
}

function pixelError(a, b) {
  return a.reduce((sum, byte, i) => sum + Math.abs(byte - b[i]), 0) / (a.length * 255);
}

export function validateRun(run) {
  if (run?.samplesMs?.length !== frameCount ||
      !run.samplesMs.every(ms => Number.isFinite(ms) && ms > 0)) {
    throw Error('Expected 240 positive render timings');
  }
  if (run.fingerprints?.length !== sampledFrames.length ||
      !run.fingerprints.every(({frame, pixels}, i) => frame === sampledFrames[i] &&
        pixels?.length === 32 * 18 * 3 &&
        pixels.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255))) {
    throw Error('Expected six frames of 32×18 RGB samples');
  }
  const first = run.fingerprints[0].pixels;
  if (run.fingerprints.every(({pixels}) => pixelError(first, pixels) < 0.005)) {
    throw Error('Rendered output does not animate');
  }
}

export function comparePairs(pairs) {
  if (pairs.length !== measuredPairs) throw Error('Expected five measured pairs');
  const comparisons = pairs.map(({main, candidate}) => {
    validateRun(main);
    validateRun(candidate);
    const metrics = run => ({
      p50: percentile(run.samplesMs.slice(1), 0.5),
      p95: percentile(run.samplesMs.slice(1), 0.95),
    });
    const outputError = Math.max(...main.fingerprints.map(({pixels}, i) =>
      pixelError(pixels, candidate.fingerprints[i].pixels)));
    return {main: metrics(main), candidate: metrics(candidate), outputError};
  });
  const metrics = ['p50', 'p95'].map(metric => {
    const main = percentile(comparisons.map(pair => pair.main[metric]), 0.5);
    const candidate = percentile(comparisons.map(pair => pair.candidate[metric]), 0.5);
    const slowdown = percentile(comparisons.map(pair => pair.candidate[metric] / pair.main[metric] - 1), 0.5);
    return {metric, main, candidate, samples: comparisons.map(pair => pair.candidate[metric]), slowdown, pass: slowdown <= maxSlowdown + Number.EPSILON};
  });
  const outputError = Math.max(...comparisons.map(pair => pair.outputError));
  return {metrics, outputError, pass: outputError <= maxPixelError && metrics.every(metric => metric.pass)};
}

export async function measure(binary, project, composition, reportPath, stallMs = 180_000) {
  const output = fs.openSync(reportPath + '.json', 'w');
  const child = spawn(binary, [project, composition], {stdio: ['ignore', output, 'pipe']});
  let renderedFrames = 0;
  let stalled = false;
  const watchdog = setTimeout(() => {
    stalled = true;
    child.kill('SIGKILL');
  }, stallMs);
  try {
    const lines = createInterface({input: child.stderr, crlfDelay: Infinity});
    lines.on('line', line => {
      const match = /^Rendered (\d+)\/240 frames$/.exec(line);
      const frames = match && Number(match[1]);
      if (frames > renderedFrames && frames <= frameCount) {
        renderedFrames = frames;
        watchdog.refresh();
        console.log(`${path.basename(reportPath)}: ${line}`);
      }
    });
    const [[code, signal]] = await Promise.all([
      once(child, 'close'),
      pipeline(child.stderr, fs.createWriteStream(reportPath + '.log')),
    ]);
    if (stalled) throw Error(`No render progress for ${stallMs / 1000}s after ${renderedFrames}/${frameCount} frames`);
    if (code !== 0) throw Error(`Probe exited with ${signal ?? `code ${code}`}`);
    const report = JSON.parse(fs.readFileSync(reportPath + '.json', 'utf8'));
    validateRun(report);
    return report;
  } catch (error) {
    child.kill('SIGKILL');
    throw Error(`${path.basename(reportPath)}: ${error.message}; see ${path.basename(reportPath)}.log`);
  } finally {
    clearTimeout(watchdog);
    fs.closeSync(output);
  }
}

function summarize(report) {
  const summary = [
    '## Lyric preview regression guard',
    '',
    `1080p GPU preview · ${report.host.cpu} · ${report.host.os} (${report.host.arch})`,
    '',
    `Main \`${report.mainSha}\` · candidate \`${report.candidateSha}\``,
    '',
    '| Workload | Metric | Main | Candidate | Paired change | Status |',
    '| --- | --- | ---: | ---: | ---: | --- |',
  ];
  for (const {composition, metrics} of report.workloads) {
    for (const {metric, main, candidate, slowdown, pass} of metrics) {
      const change = (100 * slowdown).toFixed(1);
      summary.push(`| ${composition} | ${metric} | ${main.toFixed(2)} ms | ${candidate.toFixed(2)} ms | ${slowdown >= 0 ? '+' : ''}${change}% | ${pass ? 'Pass' : 'Regression'} |`);
    }
  }
  summary.push('', 'Five paired measurements per workload after warmup. The first frame of each run is excluded. A median paired slowdown above 5% fails the check.');
  for (const {composition, outputError} of report.workloads) {
    if (outputError > maxPixelError) {
      summary.push('', `❌ ${composition} exceeded the 2% sampled RGB error limit (${(100 * outputError).toFixed(2)}%).`);
    }
  }
  if (report.error) summary.push('', `❌ ${report.error}`);
  return summary.join('\n') + '\n';
}

async function run([mainProbe, candidateProbe, out, mainSha, candidateSha]) {
  if (!mainProbe || !candidateProbe || !out || !mainSha || !candidateSha) {
    throw Error('Usage: node tests/perf/lyrics.mjs <main-probe> <candidate-probe> <output-dir> <main-sha> <candidate-sha>');
  }
  out = path.resolve(out);
  fs.mkdirSync(out, {recursive: true});
  const report = {
    mainSha, candidateSha, maxSlowdown, maxPixelError, workloads: [],
    fixtureHash: createHash('sha256').update(fs.readFileSync(new URL('./lyric-assets.mjs', import.meta.url)))
      .update(fs.readFileSync(new URL('./lyric-probe/Sources/LyricPreviewProbe.swift', import.meta.url)))
      .update(fs.readFileSync(path.join(fixture, 'src/index.tsx'))).digest('hex'),
    host: {cpu: os.cpus()[0]?.model ?? 'Unknown CPU', os: os.release(), arch: os.arch(),
      cores: os.cpus().length, memoryGB: Math.round(os.totalmem() / 2 ** 30)},
    pass: false,
  };
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'motionswift-lyric-preview-'));
  try {
    fs.cpSync(fixture, project, {recursive: true});
    await generateLyricAssets(path.join(project, 'public'));
    const binaries = {main: path.resolve(mainProbe), candidate: path.resolve(candidateProbe)};
    for (const composition of compositions) {
      const pairs = [];
      for (let run = 0; run <= measuredPairs; run++) {
        const order = run % 2 === 0 ? ['main', 'candidate'] : ['candidate', 'main'];
        const pair = {};
        for (const revision of order) {
          const label = run === 0 ? 'warmup' : `pair-${run}`;
          console.log(`${composition} ${label} ${revision}`);
          pair[revision] = await measure(binaries[revision], project, composition, path.join(out, `${composition}-${label}-${revision}`));
        }
        if (run > 0) pairs.push(pair);
      }
      report.workloads.push({composition, ...comparePairs(pairs)});
      checkpoint(out, report);
    }
    report.pass = report.workloads.every(workload => workload.pass);
  } catch (error) {
    report.error = error.message;
  } finally {
    fs.rmSync(project, {recursive: true, force: true});
    fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(report, null, 2) + '\n');
    const summary = summarize(report);
    fs.writeFileSync(path.join(out, 'summary.md'), summary);
    console.log(summary);
  }
  if (!report.pass) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await run(process.argv.slice(2));
}
