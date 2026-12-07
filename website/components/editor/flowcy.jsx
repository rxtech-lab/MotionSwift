'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowUp, ChevronDown, Cpu, MessageSquare, Square} from 'lucide-react';
import {ChangeRows,Turn} from './conversation';
import Usage,{usageWindows,usageTime} from './usage';
import AssistantMarkdown from './markdown';
import {sendTurn} from '../../lib/editor/chat.mjs';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {useLocale} from '@/components/locale';

async function query(path,options) {
  const response=await fetch('/api/v1/'+path,{cache:'no-store',...options});
  const data=await response.json();
  if(!response.ok) throw Object.assign(Error('Flowcy service unavailable'),{detail:data});
  return data;
}
function errorText(error, copy, locale) {
  if (error.code === 'allowance_insufficient') {
    const window = usageWindows.includes(error.window) ? copy[error.window] + '.' : '';
    const reset = error.resetsAt ? formatMessage(copy.resets,{time:usageTime(error.resetsAt,locale)}) + '.' : '';
    return [copy.allowance_insufficient, window, reset].filter(Boolean).join(' ');
  }
  if (error.code === 'rate_limited') {
    const retry = error.retryAt ? formatMessage(copy.retryAt,{time:usageTime(error.retryAt,locale)}) : copy.retrySoon;
    return copy.rate_limited + ' ' + retry;
  }
  return (Object.hasOwn(copy,error.code) && copy[error.code]) || copy.failed;
}
export default function Flowcy({session,scene,onApplied}) {
  const {locale, copy:{flowcy:copy,cancel}} = useLocale();
  const key='motionswift.draft.'+session.project.id;
  const [draft,setDraft]=useState('');
  const [account,setAccount]=useState('loading');
  const [meters,setMeters]=useState([]);
  const [models,setModels]=useState([]);
  const [model,setModel]=useState('');
  const [issue,setIssue]=useState('');
  const [sending,setSending]=useState('');
  const transcript=useRef(null), follow=useRef(true), promptInput=useRef(null);
  const turns=session.conversation;
  const [partial,setPartial]=useState('');
  const [proposal,setProposal]=useState([]);
  const [busy,setBusy]=useState(false);
  const controller=useRef(null), lookup=useRef(0);
  const refresh=useCallback(async()=>{
    const run=++lookup.current;
    try{
      const sub=await query('subscriptions');
      if(lookup.current!==run) return;
      if(sub.tier==='free'){setAccount('free');setMeters([]);return;}
      const [meterResult,modelResult]=await Promise.allSettled([query('agent/usage'),query('agent/models')]);
      if(lookup.current!==run) return;
      const windows=meterResult.status==='fulfilled'?meterResult.value.meters:usageWindows.map(window=>({window,state:'unavailable'}));
      setMeters(windows);
      const choices=modelResult.status==='fulfilled'?modelResult.value.models:[];
      setModels(choices);setModel(old=>{
        let preferred=old;
        if(!preferred) try {preferred=localStorage.getItem('motionswift.flowcy.model');} catch {}
        return choices.some(m=>m.id===preferred)?preferred:choices[0]?.id || '';
      });
      setAccount(windows.some(m=>m.state==='unavailable')?'metering_unavailable':choices.length?'ready':'models_unavailable');
    }catch(e){if(lookup.current===run){setAccount(e.detail?.code==='signed_out'?'signed_out':'subscription_unavailable');setMeters([]);}}
  },[]);
  useEffect(()=>{
    try {setDraft(sessionStorage.getItem(key) || '');} catch {}
    if(new URL(location.href).searchParams.get('account')==='unavailable') setIssue(copy.signInUnavailable);
    refresh();window.addEventListener('focus',refresh);
    return ()=>{lookup.current++;controller.current?.abort();window.removeEventListener('focus',refresh);};
  },[key,refresh,copy.signInUnavailable]);
  useEffect(()=>{
    const node=transcript.current;
    if(node && follow.current) node.scrollTop=node.scrollHeight;
  },[turns,sending,partial,proposal]);
  function selectModel(value){setModel(value);try{localStorage.setItem('motionswift.flowcy.model',value);}catch{}}
  function change(value){setDraft(value);try{sessionStorage.setItem(key,value);}catch{}}
  async function submit(event) {
    event.preventDefault();
    if(controller.current || !draft.trim() || account!=='ready') return;
    const request=new AbortController();
    const prompt=draft.trim();
    controller.current=request;follow.current=true;setSending(prompt);setBusy(true);setIssue('');setPartial('');
    try{
      const result=await sendTurn({session,scene,prompt,history:turns.slice(-8).flatMap(turn=>turn.messages),modelId:model,onText:setPartial,onProposal:setProposal,signal:request.signal});
      change('');
      if(result.operations.length) onApplied(result.operations.findLast(op=>op.layerId)?.layerId);
    }catch(e){
      setIssue(request.signal.aborted?copy.cancelled:e.detail?errorText(e.detail,copy,locale):e.message);
    }finally{controller.current=null;setBusy(false);setSending('');setPartial('');setProposal([]);refresh();requestAnimationFrame(()=>promptInput.current?.focus({preventScroll:true}));}
  }
  async function checkout() {
    const tab=window.open('about:blank','_blank');
    if(tab) tab.opener=null;
    try {const {url}=await query('subscriptions/checkout',{method:'POST'});if(tab)tab.location.replace(url);else location.assign(url);}
    catch{tab?.close();setIssue(copy.checkoutUnavailable);refresh();}
  }
  return <aside className="ms-chat" aria-label={copy.chat}>
    <header className="ms-panel-head ms-chat-head"><MessageSquare size={17} aria-hidden="true"/><h2>Flowcy</h2><Usage meters={meters}/></header>
    <div className="ms-conversation" ref={transcript} role="log" aria-label={copy.conversation} aria-live="polite"
      onScroll={e=>{const node=e.currentTarget; follow.current=node.scrollHeight-node.scrollTop-node.clientHeight<64;}}>
      {!turns.length && !busy && <div className="ms-chat-empty"><h3>{copy.ask}</h3><p>{copy.describe}</p></div>}
      {turns.map((turn,i)=><Turn key={i} turn={turn}/>)}
      {busy && <article className="ms-turn"><p className="ms-user-prompt" aria-label={copy.you}>{sending}</p>
        {partial?<AssistantMarkdown text={partial}/>:<p className="ms-answer ms-thinking">{copy.thinking}</p>}<ChangeRows operations={proposal} pending/></article>}
    </div>
    <div className="ms-chat-footer">
      {issue && <p className="ms-chat-error" role="alert">{issue}</p>}
      {account==='signed_out' && <a className="ms-account-action" href={'/api/flowcy/sign-in?returnTo='+encodeURIComponent(localizedPath(locale,'/editor/'+session.project.id))}>{copy.signIn}</a>}
      {account==='free' && <div className="ms-entitlement"><p>{copy.requiresSubscription}</p><button className="ms-account-action" onClick={checkout}>{copy.purchase}</button></div>}
      {account.endsWith('_unavailable') && <div className="ms-entitlement" role="status"><p>{errorText({code:account},copy,locale)}</p><button onClick={refresh}>{copy.refresh}</button></div>}
      <form className="ms-composer" onSubmit={submit}>
        <textarea id="ms-prompt" ref={promptInput} aria-label={copy.prompt} value={busy?'':draft} readOnly={busy}
          maxLength={8000} rows="2" placeholder={copy.message} onChange={e=>change(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();if(!busy)e.currentTarget.form.requestSubmit();}}}/>
        <div className="ms-compose-bar"><label className="ms-model-picker"><Cpu size={16} aria-hidden="true"/>
          <select aria-label={copy.flowcyModel} value={model} disabled={busy || !models.length || account!=='ready'} onChange={e=>selectModel(e.target.value)}>
            {!models.length && <option value="">{copy.model}</option>}{models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select><ChevronDown size={13} aria-hidden="true"/></label>
          {busy?<button type="button" className="ms-send" aria-label={cancel} title={copy.stop} onClick={()=>controller.current?.abort()}><Square size={13}/></button>
            :<button type="submit" className="ms-send" aria-label={copy.send} title={copy.sendMessage} disabled={!draft.trim() || account!=='ready'}><ArrowUp size={18}/></button>}
        </div>
      </form>
    </div>
  </aside>;
}
