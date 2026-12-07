import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {canonical, suites, validateSource, validateSuite} from '../../website/lib/schema.mjs';

const locations = {short: '', sustained: 'long', 'test-film': 'test-film', three: 'three', lyrics: 'lyrics'};
const engineNames = {gpu: 'Metal', cpu: 'CPU', 'gpu-hw': 'Metal + VideoToolbox', 'gpu-shared': 'Metal + shared encoder', remotion: 'Remotion'};
const fingerprint = settings => createHash('sha256').update(canonical(settings)).digest('hex');
const clean = value => String(value).replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 500);

export function checkpoint(out, report) {
  const file = path.join(out, 'results.partial.json');
  fs.writeFileSync(file + '.tmp', JSON.stringify(report));
  fs.renameSync(file + '.tmp', file);
}

function engineRow(key, label, raw, config, settings) {
  const measured = raw.status === 'ok';
  return {key, label, config: fingerprint(config), settings, unit: 'ms', statistic: 'median',
    value: measured ? raw.medianMs : null, samples: measured ? raw.runsMs : [],
    status: measured ? 'measured' : raw.status === 'failed' ? 'failed' : 'unavailable',
    ...(!measured && {reason: clean(raw.error || 'Engine unavailable for this workload')})};
}
function renderRows(data) {
  const {settings = {}, versions = {}} = data;
  const profile = [settings.codec, settings.preset, `${settings.runs} measured / ${settings.warmup} warmup`].filter(Boolean).join(' · ');
  const measurements = [];
  for (const item of data.fixtures ?? []) {
    for (const [engine, name] of Object.entries(engineNames)) {
      const raw = item[engine];
      if (!raw) continue;
      const tierEngines = settings.tiers?.find(tier => tier.id === item.tier)?.engines;
      if (tierEngines && !tierEngines.includes(engine) && raw.status !== 'ok') continue;
      const details = `${item.tier} · frames ${item.frames} · ${settings.concurrency?.[engine]} workers · ${profile}`;
      // Native version changes are the subject of the benchmark. Source and rendering tools are inputs.
      const config = {codec: settings.codec, encoder: settings.encoders?.[engine], crf: settings.crf,
        preset: settings.preset, quality: settings.hardwareQuality, workers: settings.concurrency?.[engine],
        runs: settings.runs, warmup: settings.warmup, memory: settings.memory, entry: settings.entrySha256,
        imageFormat: settings.remotionImageFormat, gl: settings.remotionGl, source: data.sourceSha256,
        browser: versions.browser, remotion: versions.remotion,
        ffmpeg: versions.ffmpeg, range: item.frames, scale: item.scale, composition: item.composition,
        props: item.propsHash, geometry: raw.metadata && [raw.metadata.width, raw.metadata.height, raw.metadata.r_frame_rate]};
      measurements.push(engineRow(item.id + '/' + engine, `${item.composition} · ${item.tier} · ${name}`, raw, config, details));
    }
  }
  return {measurements, settings: profile};
}
function threeRows(data) {
  const settings = `H.264 · ${data.concurrency} workers · ${data.runs} measured / ${data.warmup} warmup`;
  const measurements = (data.results ?? []).flatMap(item => Object.entries(item.engines ?? {}).map(([engine, raw]) =>
    engineRow(`${item.id}:${item.tier}/${engine}`, `${item.id} · ${item.tier} · ${engineNames[engine]}`, raw,
      {pins: data.pins, scale: item.scale, settings, width: raw.width, height: raw.height, frames: raw.frames, engine},
      `${item.tier} · ${settings}`)));
  return {settings, measurements};
}
function lyricRows(data) {
  const settings = 'Metal · 1920 × 1080 · 60 fps · 240 frames · 5 paired runs after warmup';
  return {settings, measurements: (data.workloads ?? []).flatMap(work => work.metrics.map(metric => ({
    key: work.composition + '/' + metric.metric, label: work.composition + ' frame time · ' + metric.metric,
    config: fingerprint({settings, fixture: data.fixtureHash, metric: metric.metric}), settings,
    unit: 'ms', statistic: metric.metric, status: 'measured', value: metric.candidate, samples: metric.samples ?? [],
  })))};
}
function captureSuite(id, out, env) {
  const dir = path.join(out, locations[id]);
  const statusPath = path.join(dir, 'suite-status.txt');
  const job = fs.existsSync(statusPath) ? fs.readFileSync(statusPath, 'utf8').trim() : id === 'lyrics' ? env.LYRIC_RESULT : null;
  const file = ['results.json', 'results.partial.json'].map(name => path.join(dir, name)).find(file => fs.existsSync(file));
  const empty = (outcome, reason) => ({id, outcome, reason, measurements: []});
  if (!file) {
    if (job === 'skipped') return empty('skipped', 'Suite skipped by the workflow');
    if (['failure', 'cancelled'].includes(job)) return empty('failed', 'Job ' + job + ' before measurements were written');
    return empty('unavailable', 'No suite result file');
  }
  let data;
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return empty('unavailable', 'Unreadable suite result file'); }
  if (env.GITHUB_SHA && ((data.git?.sha && data.git.sha !== env.GITHUB_SHA) || (data.candidateSha && data.candidateSha !== env.GITHUB_SHA))) {
    return empty('unavailable', 'Suite result identifies another tested commit');
  }
  const {measurements, settings} = id === 'lyrics' ? lyricRows(data) : id === 'three' ? threeRows(data) : renderRows(data);
  const host = data.machine ?? data.host;
  const machine = host && [host.cpu, host.platform ?? host.os, host.arch, host.cores && host.cores + ' cores',
    host.memoryGB && host.memoryGB + ' GB'].filter(Boolean).join(' · ');
  if (!machine && measurements.length) return empty('unavailable', 'Missing machine class');
  const checkpointOnly = file.endsWith('.partial.json');
  const complete = data.pass === true && !checkpointOnly && (!job || job === 'success');
  const outcome = complete ? 'complete' : measurements.some(m => m.status === 'measured') ? 'partial' : 'failed';
  const reason = clean(data.error || (checkpointOnly ? 'Suite interrupted after its last checkpoint' : 'Suite did not pass all checks'));
  return {id, outcome, ...(!complete && {reason}), machine: machine || null, settings, measurements};
}
export function captureSuites(out, env) {
  return Object.keys(suites).map(id => {
    try {
      return validateSuite(captureSuite(id, out, env));
    } catch (error) {
      return {id, outcome: 'unavailable', reason: clean('Invalid suite result: ' + error.message), measurements: []};
    }
  });
}
export function captureReport(out, env) {
  const event = JSON.parse(fs.readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
  const pr = event.pull_request;
  const report = {version: 1, repository: env.GITHUB_REPOSITORY, runId: Number(env.GITHUB_RUN_ID),
    attempt: Number(env.GITHUB_RUN_ATTEMPT), prNumber: pr?.number ?? null, headSha: pr?.head.sha ?? env.GITHUB_SHA,
    baseSha: pr?.base.sha ?? event.before, testedSha: env.GITHUB_SHA,
    title: clean(pr?.title || event.head_commit?.message?.split('\n')[0] || 'main'), suites: captureSuites(out, env)};
  validateSource(report, env.GITHUB_REPOSITORY);
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report));
}
