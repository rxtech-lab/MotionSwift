import {suites} from './schema.mjs';
import {branch, compareRuns} from './compare.mjs';

// Engines keep their color slot wherever they appear, so a filter never repaints a series.
export const knownEngines = ['gpu', 'cpu', 'remotion', 'gpu-hw', 'gpu-shared'];
export const maxCompareRuns = 6;
// What each renderer column actually measures (see docs/benchmark.md), shown when hovering its tag.
export const engineInfo = {
  gpu: {pipeline: 'Metal → x264', detail: 'MotionSwift renders every frame on the GPU with Metal, then encodes in software with x264 (CRF 18, medium). The software encoder keeps this column a measure of rendering speed.'},
  cpu: {pipeline: 'CPU raster → x264', detail: 'MotionSwift renders every frame on the CPU, then encodes in software with x264 (CRF 18, medium).'},
  remotion: {pipeline: 'Headless Chrome → x264', detail: 'Remotion renders the same composition in headless Chrome and encodes with x264. This is the reference MotionSwift is measured against.'},
  'gpu-hw': {pipeline: 'Metal → FFmpeg VideoToolbox', detail: 'Metal rendering with Apple’s hardware H.264 encoder through FFmpeg. Frames still take a GPU readback, CPU pixel conversion and pipe transport.'},
  'gpu-shared': {pipeline: 'Metal → IOSurface → VideoToolbox', detail: 'Metal hands frames to AVFoundation and VideoToolbox through shared IOSurface buffers, with no CPU readback or pipe.'},
  p50: {pipeline: 'Median frame time', detail: 'Half of the rendered frames finished within this time.'},
  p95: {pipeline: '95th percentile frame time', detail: 'All but the slowest 5% of frames finished within this time: the tail latency a viewer notices as stutter.'},
};
const facetPattern = /^\d+(?:p|k)$/i;
const toMs = (value, unit) => unit === 's' ? value * 1000 : value;

// `core/solid@180p/gpu` + `Solid · 180p · Metal` → group `core/solid@180p`, engine `gpu` (Metal), facet `180p`.
export function splitWorkload({key, label}) {
  const slash = key.lastIndexOf('/');
  const parts = label.split(' · ');
  const grouped = slash > 0 && parts.length > 1;
  const groupLabel = grouped ? parts.slice(0, -1).join(' · ') : label;
  const groupParts = groupLabel.split(' · ');
  const facet = groupParts.find(p => facetPattern.test(p)) ?? null;
  return {group: grouped ? key.slice(0, slash) : key, variant: grouped ? key.slice(slash + 1) : 'value',
    variantLabel: grouped ? parts.at(-1) : 'Time', groupLabel, facet,
    name: facet ? groupParts.filter(p => p !== facet).join(' · ') || groupLabel : groupLabel};
}
function slots(ids) {
  const used = new Set(ids.map(id => knownEngines.indexOf(id)).filter(i => i >= 0));
  let next = 0;
  return Object.fromEntries(ids.map(id => {
    const known = knownEngines.indexOf(id);
    if (known >= 0) return [id, known];
    while (used.has(next)) next++;
    used.add(next);
    return [id, next];
  }));
}
function orderVariants(found) {
  const ids = [...found.keys()].sort((a, b) => {
    const [x, y] = [knownEngines.indexOf(a), knownEngines.indexOf(b)];
    return (x < 0 ? 99 : x) - (y < 0 ? 99 : y);
  });
  const slot = slots(ids);
  return ids.map(id => ({id, label: found.get(id).label, measured: found.get(id).measured, slot: slot[id]}));
}
const facetsOf = rows => [...new Set(rows.map(r => r.facet).filter(Boolean))];
const suiteProfile = s => s ? {outcome: s.outcome, machine: s.machine ?? null, settings: s.settings ?? null, reason: s.reason ?? null} : null;

// One run's suite pivoted into workload rows × engine columns. With a baseline each cell also carries its change.
export function engineSuites(run, baseline, cellHref) {
  return compareRuns(baseline, run).map(group => {
    const found = new Map(), rows = new Map();
    for (const row of group.rows) {
      const parts = splitWorkload(row.right ?? row.left);
      const measured = row.right?.status === 'measured';
      const variant = found.get(parts.variant) ?? {label: parts.variantLabel, measured: false};
      variant.measured ||= measured;
      found.set(parts.variant, variant);
      const entry = rows.get(parts.group) ?? {id: parts.group, label: parts.groupLabel, name: parts.name, facet: parts.facet, cells: {}};
      entry.cells[parts.variant] = {key: row.key, text: row.rightText, statistic: (row.right ?? row.left).statistic,
        value: measured ? row.right.value : null, ms: measured ? toMs(row.right.value, row.right.unit) : null,
        href: cellHref(group.id, row.key),
        ...(baseline && {baselineText: row.leftText, change: row.eligible ? {label: row.change.label, signed: row.change.signed,
          tone: row.change.tone, pct: row.change.pct} : {label: row.change.label}, reason: row.reason ?? null})};
      rows.set(parts.group, entry);
    }
    const variants = orderVariants(found);
    const list = [...rows.values()];
    return {id: group.id, name: suites[group.id], profile: suiteProfile(group.rightSuite),
      baselineProfile: baseline ? suiteProfile(group.leftSuite) : null,
      variants, facets: facetsOf(list), rows: list, matched: group.matched, totals: group.totals.map(t => t.change.label)};
  });
}

// Renderer standings across every suite: how often each engine is fastest, and its geometric-mean speed against Remotion.
export function engineSummary(run) {
  const tally = new Map();
  let compared = 0;
  for (const suite of engineSuites(run, null, () => '')) {
    for (const v of suite.variants) {
      if (v.measured && knownEngines.includes(v.id) && !tally.has(v.id)) tally.set(v.id, {id: v.id, label: v.label, slot: v.slot, wins: 0, measured: 0, logs: []});
    }
    for (const row of suite.rows) {
      // Lyric percentiles and other non-engine variants are not competing renderers.
      const cells = Object.entries(row.cells).filter(([id, c]) => c.ms !== null && tally.has(id));
      if (cells.length < 2) {
        for (const [id] of cells) tally.get(id).measured++;
        continue;
      }
      compared++;
      const fastest = cells.reduce((a, b) => b[1].ms < a[1].ms ? b : a)[0];
      const reference = row.cells.remotion?.ms;
      for (const [id, cell] of cells) {
        const t = tally.get(id);
        t.measured++;
        if (id === fastest) t.wins++;
        if (reference && id !== 'remotion' && cell.ms > 0) t.logs.push(Math.log(reference / cell.ms));
      }
    }
  }
  return {compared, engines: [...tally.values()].sort((a, b) => a.slot - b.slot).map(({logs, ...t}) => ({...t,
    vsRemotion: logs.length ? Math.exp(logs.reduce((a, b) => a + b, 0) / logs.length) : null, vsCount: logs.length}))};
}

export const runLabel = run => `${branch(run)} · #${run.runNumber}.${run.attempt}`;

// Several runs side by side. The first run is the reference every change is measured against.
export function compareMany(runs) {
  const reference = runs[0];
  const pairs = runs.map(run => compareRuns(reference, run));
  return Object.keys(suites).map((id, index) => {
    const found = new Map(), rows = new Map();
    const suiteOf = run => run.suites.find(s => s.id === id);
    for (const [r, run] of runs.entries()) {
      for (const row of pairs[r][index].rows) {
        const metric = row.right;
        if (!metric) continue;
        const parts = splitWorkload(metric);
        const variant = found.get(parts.variant) ?? {label: parts.variantLabel, measured: false};
        variant.measured ||= metric.status === 'measured';
        found.set(parts.variant, variant);
        const entry = rows.get(row.key) ?? {key: row.key, group: parts.group, variant: parts.variant, label: parts.groupLabel,
          name: parts.name, facet: parts.facet, values: runs.map(other => ({text: missingText(suiteOf(other)), ms: null}))};
        const measured = metric.status === 'measured';
        entry.values[r] = {text: row.rightText, ms: measured ? toMs(metric.value, metric.unit) : null,
          ...(r > 0 && {change: row.eligible ? {label: row.change.label, signed: row.change.signed, tone: row.change.tone, pct: row.change.pct}
            : {label: row.change.label}, reason: row.reason ?? null})};
        rows.set(row.key, entry);
      }
    }
    const list = [...rows.values()];
    return {id, name: suites[id], variants: orderVariants(found), facets: facetsOf(list), rows: list,
      profiles: runs.map(run => suiteProfile(suiteOf(run)))};
  });
}
function missingText(suite) {
  if (!suite || suite.outcome === 'skipped') return 'Suite missing';
  return {complete: 'Not in run', partial: 'Failed', failed: 'Failed', unavailable: 'Unavailable'}[suite.outcome];
}
export const ratio = value => (value >= 10 ? Math.round(value) : Number(value.toFixed(1))).toLocaleString('en-US') + '×';
