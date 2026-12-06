import assert from 'node:assert/strict';
import test from 'node:test';
import {comparePairs, validateRun} from '../perf/lyrics.mjs';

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
