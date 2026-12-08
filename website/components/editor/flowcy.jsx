'use client';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUp, ChevronDown, Cpu, MessageSquare, Plus, Square} from 'lucide-react';
import {ToolRows,Turn} from './conversation';
import Usage,{usageWindows,usageTime} from './usage';
import AssistantMarkdown from './markdown';
import {Dialog} from './shell';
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
  const {chatId,conversation:turns,previousChats}=session;
  const key='motionswift.draft.'+session.project.id+(chatId ? '.'+chatId : '');
  const [draft,setDraft]=useState('');
  const [account,setAccount]=useState('loading');
  const [meters,setMeters]=useState([]);
  const [models,setModels]=useState([]);
  const [model,setModel]=useState('');
  const [issue,setIssue]=useState('');
  const [sending,setSending]=useState('');
  const [animatedTurn,setAnimatedTurn]=useState(null);
  const [chatDialog,setChatDialog]=useState(false);
  const transcript=useRef(null), positionedChat=useRef(null), promptInput=useRef(null);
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
  },[key]);
  useEffect(()=>{
    if(new URL(location.href).searchParams.get('account')==='unavailable') setIssue(copy.signInUnavailable);
    refresh();window.addEventListener('focus',refresh);
    return ()=>{lookup.current++;controller.current?.abort();window.removeEventListener('focus',refresh);};
  },[refresh,copy.signInUnavailable]);
  useLayoutEffect(()=>{
    if(!sending && positionedChat.current===chatId) return;
    positionedChat.current=chatId;
    const node=transcript.current;
    const {firstElementChild:first,lastElementChild:last}=node;
    node.scrollTop=first ? last.offsetTop-first.offsetTop : 0;
  },[chatId,sending]);
  function selectModel(value){setModel(value);try{localStorage.setItem('motionswift.flowcy.model',value);}catch{}}
  function change(value){setDraft(value);try{sessionStorage.setItem(key,value);}catch{}}
  function openChat(id) {
    if(controller.current) return;
    session.openChat(id,Boolean(draft));
    setDraft('');setIssue('');setChatDialog(false);
    requestAnimationFrame(()=>promptInput.current?.focus({preventScroll:true}));
  }
  async function submit(event) {
    event.preventDefault();
    if(controller.current || !draft.trim() || account!=='ready') return;
    const request=new AbortController();
    const prompt=draft.trim();
    controller.current=request;setSending(prompt);setBusy(true);setIssue('');setPartial('');
    try{
      const result=await sendTurn({session,scene,prompt,history:turns.slice(-8).flatMap(turn=>turn.messages),modelId:model,
        onText:setPartial,onProposal:setProposal,editedReply:copy.sourceApplied,signal:request.signal});
      change('');
      setAnimatedTurn(session.conversation.at(-1));
      if(result.changed.length) onApplied();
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
    <header className="ms-panel-head ms-chat-head"><MessageSquare size={17} aria-hidden="true"/><h2>Flowcy</h2>
      <div className="ms-chat-actions"><Usage meters={meters}/>
        <button type="button" className="ms-new-chat" title={copy.newChat} aria-label={copy.newChat}
          aria-haspopup="dialog" disabled={busy} onClick={()=>setChatDialog(true)}><Plus size={16} aria-hidden="true"/></button>
      </div>
    </header>
    <div className="ms-conversation" ref={transcript} role="log" aria-label={copy.conversation} aria-live="polite">
      {!turns.length && !busy && <div className="ms-chat-empty"><h3>{copy.ask}</h3><p>{copy.describe}</p></div>}
      {turns.map((turn,i)=><Turn key={chatId+':'+i} turn={turn} animate={turn===animatedTurn}/>)}
      {busy && <article className="ms-turn"><p className="ms-user-prompt" aria-label={copy.you}>{sending}</p>
        <ToolRows calls={proposal} pending animate/>
        {partial?<AssistantMarkdown text={partial}/>:<p className="ms-answer ms-thinking">{copy.thinking}</p>}</article>}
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
    {chatDialog && <Dialog title={copy.chats} onClose={()=>setChatDialog(false)}>
      <button type="button" className="ms-primary" onClick={()=>openChat(null)}><Plus size={16} aria-hidden="true"/>{copy.newChat}</button>
      {!!previousChats.length && <ul className="ms-previous-chats" aria-label={copy.previousChats}>
        {previousChats.map(chat=>{
          const firstPrompt=chat.conversation[0]?.messages.find(message=>message.role==='user')?.content;
          return <li key={chat.id}><button type="button" onClick={()=>openChat(chat.id)}><span>{firstPrompt || copy.untitledChat}</span></button></li>;
        })}
      </ul>}
    </Dialog>}
  </aside>;
}
