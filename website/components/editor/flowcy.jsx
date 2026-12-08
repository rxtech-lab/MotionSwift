'use client';
import {useEffect,useRef,useState} from 'react';
import ChatPanel from './chat-panel';
import useFlowcyAccount from './chat-account';
import {ChatTurn,StreamingReply,ToolRows,Turn} from './conversation';
import {usageWindows,usageTime} from './usage';
import {sendTurn} from '../../lib/editor/chat.mjs';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {useLocale} from '@/components/locale';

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
  const {locale, copy:{flowcy:copy}} = useLocale();
  const {chatId,conversation:turns,previousChats}=session;
  const key='motionswift.draft.'+session.project.id+(chatId ? '.'+chatId : '');
  const [draft,setDraft]=useState('');
  const account=useFlowcyAccount();
  const [issue,setIssue]=useState('');
  const [sending,setSending]=useState('');
  const [animatedTurn,setAnimatedTurn]=useState(null);
  const [partial,setPartial]=useState('');
  const [proposal,setProposal]=useState([]);
  const controller=useRef(null);
  const busy=Boolean(sending);
  useEffect(()=>{
    try {setDraft(sessionStorage.getItem(key) || '');} catch {}
  },[key]);
  useEffect(()=>()=>controller.current?.abort(),[]);
  function change(value){setDraft(value);try{sessionStorage.setItem(key,value);}catch{}}
  function openChat(id) {
    if(controller.current) return;
    session.openChat(id,Boolean(draft));
    setDraft('');setIssue('');
  }
  async function submit(prompt) {
    if(controller.current || account.state!=='ready') return;
    const request=new AbortController();
    controller.current=request;setSending(prompt);setIssue('');setPartial('');
    try{
      const result=await sendTurn({session,scene,prompt,history:turns.slice(-8).flatMap(turn=>turn.messages),modelId:account.model,
        onText:setPartial,onProposal:setProposal,editedReply:copy.sourceApplied,reviewing:copy.reviewingVideo,
        reviewUnavailable:copy.reviewUnavailable,signal:request.signal});
      change('');
      setAnimatedTurn(session.conversation.at(-1));
      if(result.changed.length) onApplied();
    }catch(e){
      setIssue(request.signal.aborted?copy.cancelled:e.detail?errorText(e.detail,copy,locale):e.message);
    }finally{controller.current=null;setSending('');setPartial('');setProposal([]);account.refresh();}
  }
  const conversation=turns.map((turn,i)=><Turn key={chatId+':'+i} turn={turn} animate={turn===animatedTurn}/>);
  if (busy) conversation.push(<ChatTurn key="sending" prompt={sending}>
    <ToolRows calls={proposal} pending animate/>
    <StreamingReply text={partial}/>
  </ChatTurn>);
  const chats=previousChats.map(chat=>({id:chat.id,title:chat.conversation[0]?.messages.find(message=>message.role==='user')?.content}));
  return <ChatPanel chatId={chatId} chats={chats} onOpenChat={openChat} turns={conversation} busy={busy} account={account}
    returnTo={localizedPath(locale,'/editor/'+session.project.id)} issue={issue}
    composer={{draft,onDraftChange:change,onSend:submit,onStop:()=>controller.current?.abort(),maxLength:8000}}/>;
}
