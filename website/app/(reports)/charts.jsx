'use client';

import {Fragment, useEffect, useMemo, useRef, useState} from 'react';
import {Tooltip, TooltipContent, TooltipTrigger} from '@/components/ui/tooltip';
import {engineInfo, ratio} from '../../lib/engines.mjs';
import {useLocale} from '@/components/locale';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {reportText} from '@/lib/i18n/reports.mjs';

const number = value => Number(value.toPrecision(3)).toLocaleString('en-US', {maximumSignificantDigits: 3});
export const duration = ms => ms >= 1000 ? number(ms / 1000) + ' s' : number(ms) + ' ms';
const percent = pct => (pct > 0 ? '+' : pct < 0 ? '−' : '') + number(Math.abs(pct)) + '%';
const median = list => {
  const sorted = [...list].sort((a, b) => a - b), mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/* Hover or focus a renderer tag to see what that column measures, plus its numbers in the current view. */
export function RendererTip({id, label, slot, stats, children}) {
  const {copy} = useLocale();
  const info = engineInfo[id];
  if (!info) return children;
  return <Tooltip><TooltipTrigger asChild>{children}</TooltipTrigger>
    <TooltipContent side="bottom" sideOffset={6} className="renderer-tip">
      <p className="renderer-tip-title"><i style={{background: `var(--series-${slot})`}}/>{label}<span>{copy.rendererPipelines[id] ?? info.pipeline}</span></p>
      <p>{copy.rendererDetails[id] ?? info.detail}</p>
      {stats?.length > 0 && <dl>{stats.map(([term, value]) => <Fragment key={term}><dt>{term}</dt><dd>{value}</dd></Fragment>)}</dl>}
    </TooltipContent></Tooltip>;
}
// Per-renderer numbers for the rows on screen: wins, median time and geometric-mean speed against Remotion.
function rendererStats(rows, variants, copy) {
  const out = Object.fromEntries(variants.map(v => [v.id, {times: [], wins: 0, logs: []}]));
  let contested = 0;
  for (const row of rows) {
    const cells = variants.filter(v => row.cells[v.id]?.ms != null).map(v => [v.id, row.cells[v.id].ms]);
    for (const [id, ms] of cells) out[id].times.push(ms);
    if (cells.length < 2) continue;
    contested++;
    out[cells.reduce((a, b) => b[1] < a[1] ? b : a)[0]].wins++;
    const reference = row.cells.remotion?.ms;
    if (reference) for (const [id, ms] of cells) if (id !== 'remotion' && ms > 0) out[id].logs.push(Math.log(reference / ms));
  }
  return Object.fromEntries(variants.map(v => {
    const t = out[v.id];
    return [v.id, [
      ...(contested ? [[copy.fastestIn, formatMessage(copy.winsOf,{wins:t.wins,count:contested})]] : []),
      ...(t.times.length ? [[copy.medianTime, duration(median(t.times))]] : [[copy.measured, copy.notInRun]]),
      ...(t.logs.length ? [[copy.vsRemotion, formatMessage(copy.multiplier,{ratio:ratio(Math.exp(t.logs.reduce((a, b) => a + b, 0) / t.logs.length))})]] : []),
    ]];
  }));
}

function niceStep(span) {
  const raw = span / 4, power = 10 ** Math.floor(Math.log10(raw)), unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 2.5 ? 2.5 : unit <= 5 ? 5 : 10) * power;
}
// Maps a value onto 0–100% of the plot width and returns the tick marks for that axis.
function makeScale(values, kind) {
  if (kind === 'delta') {
    // Fit the data, always keeping zero in view, so an all-faster comparison uses the full width.
    const step = niceStep(Math.max(Math.max(0, ...values) - Math.min(0, ...values), 1));
    const low = Math.floor(Math.min(0, ...values) / step) * step, high = Math.ceil(Math.max(0, ...values) / step) * step;
    const at = v => 100 * (v - low) / (high - low || 1);
    const ticks = [];
    for (let v = low; v <= high + step / 2; v += step) ticks.push({v, x: at(v), text: percent(v)});
    return {at, origin: at(0), ticks};
  }
  if (kind === 'log') {
    const positive = values.filter(v => v > 0);
    const low = 10 ** Math.floor(Math.log10(Math.min(...positive))), high = 10 ** Math.ceil(Math.log10(Math.max(...positive)));
    const span = Math.log10(high / low) || 1;
    const at = v => 100 * Math.log10(Math.max(v, low) / low) / span;
    const ticks = [];
    for (let v = low; v <= high * 1.0001; v *= 10) ticks.push({v, x: at(v), text: duration(v)});
    return {at, origin: 0, ticks};
  }
  const step = niceStep(Math.max(...values, 1));
  const high = Math.ceil(Math.max(...values, 1) / step) * step;
  const at = v => 100 * v / high;
  const ticks = [];
  for (let v = 0; v <= high + step / 2; v += step) ticks.push({v, x: at(v), text: duration(v)});
  return {at, origin: 0, ticks};
}

/* Horizontal grouped bars. rows: [{id,label,bars:[{slot,series,value,text,tip?}]}]. Every bar carries its value at the tip. */
export function BarChart({rows, kind = 'linear', caption, tableId}) {
  const {copy} = useLocale();
  const box = useRef(null);
  const [tip, setTip] = useState(null);
  const values = rows.flatMap(r => r.bars.map(b => b.value));
  if (!values.length) return <p className="empty">{copy.noTimingFilters}</p>;
  const scale = makeScale(values, kind);
  function show(row, event) {
    const bounds = box.current.getBoundingClientRect();
    const target = event.currentTarget.getBoundingClientRect();
    const x = event.clientX ? event.clientX - bounds.left : target.left - bounds.left + target.width / 2;
    const y = event.clientY ? event.clientY - bounds.top : target.bottom - bounds.top;
    setTip({row, x, y, flip: x > bounds.width * .62});
  }
  return <figure className="chart" ref={box} aria-describedby={tableId} onPointerLeave={() => setTip(null)}>
    {caption && <figcaption>{caption}</figcaption>}
    <div className="chart-axis" aria-hidden="true"><span/><div>{scale.ticks.map(t =>
      <span key={t.v} style={{left: t.x + '%'}}>{t.text}</span>)}</div></div>
    <div className="chart-body">
      <div className="chart-grid" aria-hidden="true">{scale.ticks.map(t =>
        <i key={t.v} className={t.x === scale.origin && kind === 'delta' ? 'zero' : ''} style={{left: t.x + '%'}}/>)}</div>
      {rows.map(row => <div className="chart-row" key={row.id} tabIndex={0}
        aria-label={row.label + ': ' + row.bars.map(b => b.series + ' ' + b.text).join(', ')}
        onPointerEnter={e => show(row, e)} onPointerMove={e => show(row, e)} onFocus={e => show(row, e)} onBlur={() => setTip(null)}>
        <span className="chart-label">{row.label}</span>
        <div className="chart-bars">{row.bars.map(bar => {
          const end = scale.at(bar.value), left = Math.min(end, scale.origin), width = Math.max(Math.abs(end - scale.origin), .4);
          const negative = end < scale.origin;
          return <div className="chart-bar" key={bar.slot + bar.series}>
            <b className={negative ? 'negative' : ''} style={{left: left + '%', width: width + '%', background: `var(--series-${bar.slot})`}}/>
            <small className={negative ? 'negative' : ''} style={negative ? {right: (100 - left) + '%'} : {left: (left + width) + '%'}}>{bar.text}</small>
          </div>;
        })}</div>
      </div>)}
    </div>
    {tip && <div className={'chart-tip' + (tip.flip ? ' flip' : '')} role="tooltip" style={{left: tip.x, top: tip.y}}>
      <strong>{tip.row.label}</strong>
      {tip.row.bars.map(b => <p key={b.slot + b.series}><i style={{background: `var(--series-${b.slot})`}}/>{b.series}<span>{b.tip ?? b.text}</span></p>)}
      {tip.row.note && <p className="muted">{tip.row.note}</p>}
    </div>}
  </figure>;
}

function Segmented({label, value, options, onChange}) {
  return <div className="segmented" role="radiogroup" aria-label={label}>{options.map(o => {
    const button = <button type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>;
    return o.tip ? <RendererTip key={o.value} {...o.tip}>{button}</RendererTip> : <Fragment key={o.value}>{button}</Fragment>;
  })}</div>;
}
function Legend({items, hidden, onToggle, stats}) {
  const {copy} = useLocale();
  return <div className="legend" aria-label={copy.series}>{items.map(item => {
    const off = hidden?.has(item.id);
    const swatch = <i style={{background: `var(--series-${item.slot})`}}/>;
    const tag = onToggle ? <button type="button" aria-pressed={!off} className={off ? 'off' : ''} onClick={() => onToggle(item.id)}>
      {swatch}{item.label}</button> : <span tabIndex={stats ? 0 : undefined}>{swatch}{item.label}</span>;
    return <RendererTip key={item.id} id={item.id} label={item.label} slot={item.slot} stats={stats?.[item.id]}>{tag}</RendererTip>;
  })}</div>;
}

function ChartFilters({children}) {
  const ref = useRef(null);
  useEffect(() => {
    const filters = ref.current;
    const explorer = filters.parentElement;
    function updateHeight() {
      explorer.style.setProperty('--chart-filters-height', `${filters.getBoundingClientRect().height}px`);
    }
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(filters);
    filters.dataset.sticky = 'true';
    return () => {
      observer.disconnect();
      explorer.style.removeProperty('--chart-filters-height');
      delete filters.dataset.sticky;
    };
  }, []);
  return <div className="filters" ref={ref}>{children}</div>;
}

const facetOptions = (facets,copy) => [...facets.map(f => ({value: f, label: f})), {value: 'all', label: copy.all}];
const scaleOptions = copy => [{value: 'linear', label: copy.linear}, {value: 'log', label: copy.log}];
const variantLabel = (variant, copy) => variant?.id === 'value' ? copy.timeVariant : variant?.label;

/* One run: workloads grouped with each renderer side by side. */
export function EngineExplorer({suite, hasBaseline}) {
  const {copy} = useLocale();
  const measured = suite.variants.filter(v => v.measured);
  const missing = suite.variants.filter(v => !v.measured);
  const [facet, setFacet] = useState(suite.facets.length > 1 ? suite.facets[0] : 'all');
  const [hidden, setHidden] = useState(() => new Set());
  const [kind, setKind] = useState('linear');
  const rows = suite.rows.filter(r => facet === 'all' || r.facet === facet);
  const label = row => facet === 'all' ? row.label : row.name;
  const chartRows = rows.map(row => {
    const cells = measured.filter(v => !hidden.has(v.id) && row.cells[v.id]?.ms != null).map(v => ({v, cell: row.cells[v.id]}));
    const fastest = Math.min(...cells.map(c => c.cell.ms));
    return {id: row.id, label: label(row), bars: cells.map(({v, cell}) => ({slot: v.slot, series: variantLabel(v,copy), value: cell.ms, text: cell.text,
      tip: cell.text + (cells.length > 1 && cell.ms > fastest ? ' · ' + formatMessage(copy.slowerRatio,{ratio:number(cell.ms / fastest) + '×'}) : cells.length > 1 ? ' · ' + copy.fastest : '')}))};
  }).filter(r => r.bars.length);
  const stats = rendererStats(rows, measured, copy);
  const tableId = 'table-' + suite.id;
  return <div className="explorer">
    <ChartFilters>
      {suite.facets.length > 1 && <Segmented label={copy.resolution} value={facet} options={facetOptions(suite.facets,copy)} onChange={setFacet}/>}
      {measured.length > 0 && <Legend items={measured.map(v => ({...v,label:variantLabel(v,copy)}))} hidden={measured.length > 1 ? hidden : null} stats={stats}
        onToggle={measured.length > 1 ? id => setHidden(h => {const next = new Set(h); next.has(id) ? next.delete(id) : next.add(id); return next;}) : null}/>}
      {measured.length > 0 && <Segmented label={copy.scale} value={kind} options={scaleOptions(copy)} onChange={setKind}/>}
    </ChartFilters>
    {measured.length > 0 && <BarChart rows={chartRows} kind={kind} tableId={tableId}
      caption={measured.length > 1 ? copy.shorterGrouped : copy.shorter}/>}
    {missing.length > 0 && <p className="note">{copy.notMeasured} · {missing.map((v, i) => <Fragment key={v.id}>{i > 0 && ' · '}
      <RendererTip id={v.id} label={variantLabel(v,copy)} slot={v.slot}><span className="tag" tabIndex={0}>{variantLabel(v,copy)}</span></RendererTip></Fragment>)}</p>}
    <div className="table-scroll"><table className="timings pivot" id={tableId}>
      <thead><tr><th scope="col">{copy.workload}</th>{measured.map(v => <th scope="col" key={v.id}>
        <RendererTip id={v.id} label={variantLabel(v,copy)} slot={v.slot} stats={stats[v.id]}><span className="tag" tabIndex={0}>
          <i className="key" style={{background: `var(--series-${v.slot})`}}/>{variantLabel(v,copy)}</span></RendererTip></th>)}</tr></thead>
      <tbody>{rows.map(row => {
        const only = measured.length === 1 ? row.cells[measured[0].id] : null;
        const times = measured.map(v => row.cells[v.id]?.ms).filter(ms => ms != null);
        const fastest = times.length > 1 ? Math.min(...times) : null;
        return <tr className="workload-row" key={row.id}>
          <th scope="row">{only ? <a href={only.href}>{row.label}</a> : row.label}{only && <small>{only.statistic}</small>}</th>
          {measured.map(v => {
            const cell = row.cells[v.id];
            if (!cell) return <td key={v.id} className="muted">—</td>;
            return <td key={v.id} className={cell.ms != null && cell.ms === fastest ? 'best' : ''}>
              {only ? reportText(copy,cell.text) : <a href={cell.href}>{reportText(copy,cell.text)}</a>}
              {hasBaseline && cell.change && <small className={cell.change.tone}>{cell.change.signed ?? reportText(copy,cell.change.label)}</small>}
              {hasBaseline && cell.reason && <small>{reportText(copy,cell.reason)}</small>}
            </td>;
          })}
        </tr>;
      })}</tbody>
    </table></div>
  </div>;
}

/* Several runs: one renderer at a time, a bar per run. The first run is the reference. */
export function ComparisonExplorer({suite, runs}) {
  const {copy} = useLocale();
  const measured = suite.variants.filter(v => v.measured);
  const [variant, setVariant] = useState(measured[0]?.id ?? suite.variants[0]?.id);
  const [facet, setFacet] = useState(suite.facets.length > 1 ? suite.facets[0] : 'all');
  const [kind, setKind] = useState('linear');
  const rows = useMemo(() => suite.rows.filter(r => (suite.variants.length < 2 || r.variant === variant) && (facet === 'all' || r.facet === facet)),
    [suite, variant, facet]);
  const label = row => facet === 'all' ? row.label : row.name;
  const delta = kind === 'delta';
  const chartRows = rows.map(row => ({id: row.key, label: label(row),
    note: reportText(copy,row.values.find(v => v.reason)?.reason),
    bars: row.values.flatMap((v, i) => {
      if (delta) return i > 0 && v.change?.pct != null ? [{slot: i, series: runs[i].label, value: v.change.pct, text: percent(v.change.pct), tip: v.change.signed}] : [];
      return v.ms != null ? [{slot: i, series: runs[i].label, value: v.ms, text: v.text, tip: v.text + (i > 0 && v.change?.signed ? ' · ' + v.change.signed : '')}] : [];
    })})).filter(r => r.bars.length);
  const common = rows.filter(r => r.values.every(v => v.ms != null));
  const totals = runs.map((_, i) => common.reduce((sum, r) => sum + r.values[i].ms, 0));
  const tableId = 'compare-' + suite.id;
  const runsWith = id => runs.filter((_, i) => suite.rows.some(r => r.variant === id && r.values[i].ms != null)).length;
  const renderers = measured.map(v => ({value: v.id, label: variantLabel(v,copy), tip: {id: v.id, label: variantLabel(v,copy), slot: v.slot, stats: [
    [copy.workloads, String(new Set(suite.rows.filter(r => r.variant === v.id).map(r => r.group)).size)],
    [copy.measuredIn, formatMessage(copy.runCount,{measured:runsWith(v.id),count:runs.length})]]}}));
  return <div className="explorer">
    <ChartFilters>
      {renderers.length > 1 && <Segmented label={copy.renderer} value={variant} options={renderers} onChange={setVariant}/>}
      {suite.facets.length > 1 && <Segmented label={copy.resolution} value={facet} options={facetOptions(suite.facets,copy)} onChange={setFacet}/>}
      <Segmented label={copy.chartValues} value={kind} options={[...scaleOptions(copy), {value: 'delta', label: copy.changePercent}]} onChange={setKind}/>
    </ChartFilters>
    {common.length > 0 && <div className="stats">{runs.map((run, i) => <div key={run.id} className="stat">
      <p><i style={{background: `var(--series-${i})`}}/>{run.label}{i === 0 && <em>{copy.reference}</em>}</p>
      <strong>{duration(totals[i])}</strong>
      <small className={i && totals[i] < totals[0] ? 'faster' : i && totals[i] > totals[0] ? 'slower' : ''}>
        {i === 0 ? formatMessage(copy.commonSum,{count:common.length}) : totals[0] ? formatMessage(copy.vsReference,{percent:percent(100 * (totals[i] - totals[0]) / totals[0])}) : '—'}</small>
    </div>)}</div>}
    <Legend items={(delta ? runs.slice(1) : runs).map((run, i) => ({id: run.id, label: run.label, slot: delta ? i + 1 : i}))}/>
    <BarChart rows={chartRows} kind={kind} tableId={tableId}
      caption={delta ? formatMessage(copy.changeAgainst,{reference:runs[0].label}) : copy.shorter}/>
    <div className="table-scroll"><table className="timings paired" id={tableId} aria-label={copy.comparedWorkloads}>
      <thead><tr><th scope="col">{copy.workload}</th>{runs.map((run, i) => <th scope="col" key={run.id}>
        <i className="key" style={{background: `var(--series-${i})`}}/>{run.label}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr className="workload-row" key={row.key}>
        <th scope="row"><a href={row.href}>{label(row)}</a>
          {suite.variants.length > 1 && <small>{variantLabel(suite.variants.find(v => v.id === row.variant),copy)}</small>}</th>
        {row.values.map((v, i) => <td key={runs[i].id} className={v.change?.tone ?? ''}>{reportText(copy,v.text)}
          {i > 0 && v.change && <small><strong>{reportText(copy,v.change.label)}</strong></small>}
          {v.reason && <small>{reportText(copy,v.reason)}</small>}</td>)}
      </tr>)}</tbody>
    </table></div>
  </div>;
}
