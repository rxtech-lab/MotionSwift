import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {comparePairs, measure, validateRun} from '../perf/lyrics.mjs';

function run(ms) {
  return {
    samplesMs: Array.from({length: 240}, (_, frame) => frame === 0 ? ms * 100 : ms),
    fingerprints: [15, 58, 105, 145, 189, 230].map((frame, i) => ({
      frame,
      pixels: Array.from({length: 32 * 18 * 3}, (_, byte) => (byte + i * 8) % 256),
    })),
  };
}

function pairs(main, candidate) {
  return Array.from({length: 5}, () => ({main: run(main), candidate: run(candidate)}));
}

test('allows timing noise and excludes the first frame', () => {
  const result = comparePairs(pairs(20, 21));
  assert.equal(result.pass, true);
  assert.equal(result.metrics[1].main, 20);
  assert.equal(result.metrics[1].candidate, 21);
});

test('rejects consistent slowdown in either percentile', () => {
  assert.equal(comparePairs(pairs(20, 22)).pass, false);
  const tail = pairs(20, 20);
  for (const pair of tail) pair.candidate.samplesMs.fill(23, 1, 25);
  const result = comparePairs(tail);
  assert.equal(result.metrics[0].pass, true);
  assert.equal(result.metrics[1].pass, false);
});

test('pairs each candidate with its adjacent main result and resists one noisy run', () => {
  const adjacent = [30, 12, 25, 15, 20].map(ms => ({main: run(ms), candidate: run(ms)}));
  adjacent[0].candidate = run(60);
  assert.equal(comparePairs(adjacent).pass, true);
});

test('missing timings, repeated blank frames, and changed output fail', () => {
  assert.throws(() => comparePairs(pairs(20, 20).slice(1)), /five measured pairs/);
  const incomplete = run(20);
  incomplete.samplesMs.pop();
  assert.throws(() => validateRun(incomplete), /240 positive render timings/);
  const blank = run(20);
  for (const {pixels} of blank.fingerprints) pixels.fill(0);
  assert.throws(() => validateRun(blank), /does not animate/);
  const changed = pairs(20, 18);
  changed[0].candidate.fingerprints[1].pixels.fill(0);
  assert.equal(comparePairs(changed).pass, false);
});

function mockProbe(t, body) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lyric-watchdog-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const script = path.join(dir, 'probe.cjs');
  const report = path.join(dir, 'result');
  fs.writeFileSync(script, body);
  return {script, report};
}

test('a probe that advances frames may take longer than the stall timeout', async t => {
  const {script, report} = mockProbe(t, `
    let frame = 0;
    const interval = setInterval(() => {
      frame += 30;
      console.error('Rendered ' + frame + '/240 frames');
      if (frame === 240) {
        clearInterval(interval);
        process.stdout.write(JSON.stringify((${run})(20)));
      }
    }, 250);
  `);
  const result = await measure(process.execPath, script, 'LyricVideo', report, 1500);
  assert.deepEqual(result, run(20));
  assert.match(fs.readFileSync(report + '.log', 'utf8'), /Rendered 240\/240 frames/);
});

test('repeated progress and other diagnostics cannot keep a stalled probe running', async t => {
  const {script, report} = mockProbe(t, `
    setInterval(() => {
      console.error('Rendered 30/240 frames');
      console.error('still waiting');
    }, 100);
    setTimeout(() => process.exit(2), 5000);
  `);
  await assert.rejects(measure(process.execPath, script, 'LyricVideo', report, 1500),
    /No render progress for 1.5s after 30\/240 frames/);
  assert.match(fs.readFileSync(report + '.log', 'utf8'), /still waiting/);
});
