'use client';
import {useCallback,useState} from 'react';
import ChatPanel from './chat-panel';
import useFlowcyAccount from './chat-account';
import {ChatTurn,StreamingReply,ToolRows,Turn} from './conversation';
import {useFlowcyChat} from '@/components/flowcy/use-flowcy-chat';
import {sendTurn} from '../../lib/editor/chat.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {useLocale} from '@/components/locale';

export default function Flowcy({session,scene,onApplied}) {
  const {locale, copy:{flowcy:copy}} = useLocale();
  const {chatId,conversation:turns,previousChats}=session;
  const key='motionswift.draft.'+session.project.id+(chatId ? '.'+chatId : '');
  const account=useFlowcyAccount();
  const [animatedTurn,setAnimatedTurn]=useState(null);

  const onTurn = useCallback(async ({prompt,modelId,signal,onText,onCalls,clearDraft}) => {
    const result=await sendTurn({session,scene,prompt,history:turns.slice(-8).flatMap(turn=>turn.messages),modelId,
      onText,onProposal:onCalls,editedReply:copy.sourceApplied,reviewing:copy.reviewingVideo,
      reviewUnavailable:copy.reviewUnavailable,signal});
    clearDraft();
    setAnimatedTurn(session.conversation.at(-1));
    if(result.changed.length) onApplied();
    return result;
  },[session,scene,turns,copy.sourceApplied,copy.reviewingVideo,copy.reviewUnavailable,onApplied]);

  const chat=useFlowcyChat({draftKey:key,account,onTurn});

  function openChat(id) {
    if(chat.isRunning()) return;
    session.openChat(id,Boolean(chat.draft));
    chat.setDraft('');chat.setIssue('');
  }

  const conversation=turns.map((turn,i)=><Turn key={chatId+':'+i} turn={turn} animate={turn===animatedTurn}/>);
  if (chat.busy) conversation.push(<ChatTurn key="sending" prompt={chat.sending}>
    <ToolRows calls={chat.pendingCalls} pending animate/>
    <StreamingReply text={chat.partial}/>
  </ChatTurn>);
  const chats=previousChats.map(item=>({id:item.id,title:item.conversation[0]?.messages.find(message=>message.role==='user')?.content}));
  return <ChatPanel chatId={chatId} chats={chats} onOpenChat={openChat} turns={conversation} busy={chat.busy} account={account}
    returnTo={localizedPath(locale,'/editor/'+session.project.id)} issue={chat.issue}
    composer={{draft:chat.draft,onDraftChange:chat.setDraft,onSend:chat.submit,onStop:chat.stop,maxLength:8000}}/>;
}
