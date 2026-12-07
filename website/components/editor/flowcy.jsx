'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ArrowUp, ChevronDown, Cpu, MessageSquare, Square} from 'lucide-react';
import {ChangeRows,Turn} from './conversation';
import Usage,{labels,time} from './usage';
import AssistantMarkdown from './markdown';
import {sendTurn} from '../../lib/editor/chat.mjs';

async function query(path,options) {
  const response=await fetch('/api/v1/'+path,{cache:'no-store',...options});
  const data=await response.json();
  if(!response.ok) throw Object.assign(Error('Flowcy service unavailable'),{detail:data});
  return data;
}
function errorText(e) {
  switch(e.code) {
  case 'invalid_chat': return 'Flowcy rejected this scene-edit request. Your draft is saved.';
  case 'model_unavailable': return 'This model is unavailable for chat. Choose another model and send your draft again.';
  case 'request_too_large': return 'This conversation exceeds Flowcy’s request size limit. Your draft is saved.';
  case 'signed_out': return 'Your Flowcy session expired. Sign in to send your draft.';
  case 'invalid_origin': return 'This editor address is not configured to send Flowcy requests. Your draft is saved.';
  case 'subscription_required': return 'A Flowcy subscription is required to send this draft.';
  case 'admission_unavailable': return 'Flowcy could not check whether this request can start. Your draft is saved.';
  case 'allowance_insufficient': return 'Insufficient allowance for this request.'+(labels[e.window]?' '+labels[e.window]+'.':'')+(e.resetsAt?' Resets '+time(e.resetsAt)+'.':'');
  case 'rate_limited': return 'Too many requests.'+(e.retryAt?' Try again '+time(e.retryAt)+'.':' Try again shortly.');
  case 'metering_unavailable': return 'Usage meters are temporarily unavailable.';
  case 'subscription_unavailable': return 'Subscription status is temporarily unavailable.';
  case 'models_unavailable': return 'Agent models are temporarily unavailable.';
  default: return 'Flowcy could not start this chat. Your draft is saved.';
  }
}
export default function Flowcy({session,scene,onApplied}) {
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
      const windows=meterResult.status==='fulfilled'?meterResult.value.meters:Object.keys(labels).map(window=>({window,state:'unavailable'}));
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
    if(new URL(location.href).searchParams.get('account')==='unavailable') setIssue('Flowcy sign-in is temporarily unavailable.');
    refresh();window.addEventListener('focus',refresh);
    return ()=>{lookup.current++;controller.current?.abort();window.removeEventListener('focus',refresh);};
  },[key,refresh]);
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
      setIssue(request.signal.aborted?'Turn cancelled. Your draft is saved.':e.detail?errorText(e.detail):e.message);
    }finally{controller.current=null;setBusy(false);setSending('');setPartial('');setProposal([]);refresh();requestAnimationFrame(()=>promptInput.current?.focus({preventScroll:true}));}
  }
  async function checkout() {
    const tab=window.open('about:blank','_blank');
    if(tab) tab.opener=null;
    try {const {url}=await query('subscriptions/checkout',{method:'POST'});if(tab)tab.location.replace(url);else location.assign(url);}
    catch{tab?.close();setIssue('Checkout is temporarily unavailable.');refresh();}
  }
  return <aside className="ms-chat" aria-label="Flowcy chat">
    <header className="ms-panel-head ms-chat-head"><MessageSquare size={17} aria-hidden="true"/><h2>Flowcy</h2><Usage meters={meters}/></header>
    <div className="ms-conversation" ref={transcript} role="log" aria-label="Conversation" aria-live="polite"
      onScroll={e=>{const node=e.currentTarget; follow.current=node.scrollHeight-node.scrollTop-node.clientHeight<64;}}>
      {!turns.length && !busy && <div className="ms-chat-empty"><h3>Ask Flowcy</h3><p>Describe a scene or a change to this project.</p></div>}
      {turns.map((turn,i)=><Turn key={i} turn={turn}/>)}
      {busy && <article className="ms-turn"><p className="ms-user-prompt" aria-label="You">{sending}</p>
        {partial?<AssistantMarkdown text={partial}/>:<p className="ms-answer ms-thinking">Thinking…</p>}<ChangeRows operations={proposal} pending/></article>}
    </div>
    <div className="ms-chat-footer">
      {issue && <p className="ms-chat-error" role="alert">{issue}</p>}
      {account==='signed_out' && <a className="ms-account-action" href={'/api/flowcy/sign-in?returnTo='+encodeURIComponent('/editor/'+session.project.id)}>Sign in to Flowcy ↗</a>}
      {account==='free' && <div className="ms-entitlement"><p>Flowcy chat requires a subscription.</p><button className="ms-account-action" onClick={checkout}>Purchase subscription ↗</button></div>}
      {account.endsWith('_unavailable') && <div className="ms-entitlement" role="status"><p>{errorText({code:account})}</p><button onClick={refresh}>Refresh account</button></div>}
      <form className="ms-composer" onSubmit={submit}>
        <textarea id="ms-prompt" ref={promptInput} aria-label="Prompt" value={busy?'':draft} readOnly={busy}
          maxLength={8000} rows="2" placeholder="Message Flowcy…" onChange={e=>change(e.target.value)}
          onKeyDown={e=>{if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();if(!busy)e.currentTarget.form.requestSubmit();}}}/>
        <div className="ms-compose-bar"><label className="ms-model-picker"><Cpu size={16} aria-hidden="true"/>
          <select aria-label="Flowcy model" value={model} disabled={busy || !models.length || account!=='ready'} onChange={e=>selectModel(e.target.value)}>
            {!models.length && <option value="">Model</option>}{models.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select><ChevronDown size={13} aria-hidden="true"/></label>
          {busy?<button type="button" className="ms-send" aria-label="Cancel" title="Stop response" onClick={()=>controller.current?.abort()}><Square size={13}/></button>
            :<button type="submit" className="ms-send" aria-label="Send" title="Send message" disabled={!draft.trim() || account!=='ready'}><ArrowUp size={18}/></button>}
        </div>
      </form>
    </div>
  </aside>;
}
