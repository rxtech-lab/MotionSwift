'use client';

import {useEffect, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {compareURL} from '../../../lib/compare.mjs';
import {useLocale} from '@/components/locale';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';

export function CopyLink({url}) {
  const {copy} = useLocale();
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''),6000);
    return () => clearTimeout(timer);
  },[feedback]);
  return <><button type="button" onClick={async () => {
    try { await navigator.clipboard.writeText(url); setFeedback(copy.copied); }
    catch { setFeedback(url); }
  }}>{copy.copyLink}</button>{feedback && <div role="status" className="toast">{feedback}</div>}</>;
}

// Runs already in the comparison keep their order (the first stays the reference); new picks join oldest first.
function ordered(selected, checked, options) {
  const kept = selected.filter(id => checked.has(id));
  const added = options.filter(o => checked.has(o.id) && !selected.includes(o.id)).sort((a,b) => a.runNumber - b.runNumber).map(o => o.id);
  return [...kept, ...added];
}
function PickerForm({options, selected, max, suite, onCancel}) {
  const {locale, copy} = useLocale();
  const router = useRouter();
  const [checked, setChecked] = useState(() => new Set(selected));
  const [query, setQuery] = useState('');
  const [pullRequest, setPullRequest] = useState('');
  const [headBranch, setHeadBranch] = useState('');
  const [pending, setPending] = useState(false);
  const pullRequests = [...new Set(options.map(o => o.prNumber).filter(n => n !== null))].sort((a,b) => b - a);
  const branches = [...new Set(options.map(o => o.headBranch).filter(Boolean))].sort();
  const needle = query.trim().toLowerCase();
  const visible = options.filter(o =>
    (!pullRequest || String(o.prNumber) === pullRequest) &&
    (!headBranch || o.headBranch === headBranch) &&
    (!needle || [o.label,o.title,o.sha,o.headBranch].some(t => t?.toLowerCase().includes(needle))));
  const full = checked.size >= max;
  return <form className="picker" action={localizedPath(locale,'/compare')} onSubmit={event => {
    event.preventDefault();
    setPending(true);
    router.push(localizedPath(locale,compareURL(ordered(selected, checked, options), suite)));
  }}>
    <div className="picker-filters">
      <label className="search">{copy.searchRuns}<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={copy.searchHint}/></label>
      <label>{copy.filterPullRequest}<select value={pullRequest} onChange={e => setPullRequest(e.target.value)}>
        <option value="">{copy.all}</option>
        {pullRequests.map(number => <option key={number} value={number}>#{number}</option>)}
      </select></label>
      <label>{copy.filterBranch}<select value={headBranch} onChange={e => setHeadBranch(e.target.value)}>
        <option value="">{copy.all}</option>
        {branches.map(name => <option key={name} value={name}>{name}</option>)}
      </select></label>
    </div>
    <ul>{visible.map(o => <li key={o.id}><label>
      <input type="checkbox" name="run" value={o.id} checked={checked.has(o.id)} disabled={full && !checked.has(o.id)}
        onChange={e => setChecked(c => {const next = new Set(c); e.target.checked ? next.add(o.id) : next.delete(o.id); return next;})}/>
      <span><b>{o.label}</b> · <code>{o.sha}</code>
        {o.prNumber && o.headBranch && <> · <code className="muted">{o.headBranch}</code></>}<br/>{o.title}</span></label></li>)}
      {!visible.length && <li className="muted">{copy.noMatchingRuns}</li>}</ul>
    {suite && <input type="hidden" name="suite" value={suite}/>}
    <div className="picker-footer"><span className="muted">{formatMessage(copy.selection,{count:checked.size,max})}</span>
      {onCancel && <button type="button" onClick={onCancel}>{copy.cancel}</button>}
      <button className="prominent" disabled={pending}>{pending ? copy.opening : copy.compareSelected}</button></div>
    {pending && <div role="status" className="toast">{copy.loadingComparison}</div>}
  </form>;
}
export function RunPicker({options, selected, max, suite, inline}) {
  const {copy} = useLocale();
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  if (inline) return <section className="feature picker-inline"><PickerForm options={options} selected={selected} max={max} suite={suite}/></section>;
  return <>
    <button type="button" className="prominent" onClick={() => {setOpen(true); dialog.current.showModal();}}>{copy.changeSelection}</button>
    <dialog ref={dialog} className="picker-dialog" aria-labelledby="picker-title" onClose={() => setOpen(false)}
      onClick={e => {if (e.target === dialog.current) dialog.current.close();}}>
      <h2 id="picker-title">{copy.chooseRuns}</h2>
      <p className="muted">{formatMessage(copy.maxRuns,{max})}</p>
      {open && <PickerForm options={options} selected={selected} max={max} suite={suite} onCancel={() => dialog.current.close()}/>}
    </dialog></>;
}
