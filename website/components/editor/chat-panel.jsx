'use client';

import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {MessageSquare,Plus} from 'lucide-react';
import {useLocale} from '@/components/locale';
import {FlowcyAccountGate} from '@/components/flowcy/account-gate';
import {FlowcyComposer} from '@/components/flowcy/composer';
import {Dialog} from './shell';
import Usage from './usage';

export default function ChatPanel({id,chatId,chats,onOpenChat,turns,latestPrompt,busy,account,returnTo,
  description,suggestions=[],issue,pendingMessage,composer}) {
  const {copy:{flowcy}} = useLocale();
  const [showChats,setShowChats] = useState(false);
  const [accountIssue,setAccountIssue] = useState('');
  const transcript = useRef(null), promptInput = useRef(null);
  const turnCount = turns.length;
  const canSend = account.state === 'ready';

  useEffect(() => {
    if (new URL(location.href).searchParams.get('account') === 'unavailable') setAccountIssue(flowcy.signInUnavailable);
  }, [flowcy.signInUnavailable]);

  useLayoutEffect(() => {
    const node = transcript.current;
    const {firstElementChild:first,lastElementChild:last} = node;
    node.scrollTop = first ? last.offsetTop - first.offsetTop : 0;
  }, [chatId,turnCount,latestPrompt]);

  function focusPrompt() {
    requestAnimationFrame(() => promptInput.current?.focus({preventScroll:true}));
  }

  function openChat(chat) {
    onOpenChat(chat);
    setShowChats(false);
    setAccountIssue('');
    focusPrompt();
  }

  async function send(text) {
    setAccountIssue('');
    await composer.onSend(text);
    focusPrompt();
  }

  return <aside id={id} className="ms-chat" aria-label={flowcy.chat}>
    <header className="ms-panel-head ms-chat-head">
      <MessageSquare size={17} aria-hidden="true"/>
      <h2>Flowcy</h2>
      <div className="ms-chat-actions">
        <Usage meters={account.meters}/>
        <button type="button" className="ms-new-chat" title={flowcy.newChat} aria-label={flowcy.newChat}
          aria-haspopup="dialog" disabled={busy} onClick={() => setShowChats(true)}><Plus size={16} aria-hidden="true"/></button>
      </div>
    </header>
    <div className="ms-conversation" ref={transcript} role="log" aria-label={flowcy.conversation} aria-live="polite">
      {!turnCount && !busy && <div className="ms-chat-empty">
        <h3>{flowcy.ask}</h3>
        <p>{description ?? flowcy.describe}</p>
        {canSend && !!suggestions.length && <div className="ms-chat-suggestions">
          {suggestions.map(text => <button key={text} type="button" onClick={() => send(text)}>{text}</button>)}
        </div>}
      </div>}
      {turns}
    </div>
    <div className="ms-chat-footer">
      {(issue || accountIssue) && <p className="ms-chat-error" role="alert">{issue || accountIssue}</p>}
      <FlowcyAccountGate account={account} returnTo={returnTo} onError={setAccountIssue}/>
      {pendingMessage ? <p className="ms-chat-hint">{pendingMessage}</p>
        : <FlowcyComposer {...composer} inputRef={promptInput} model={account.model} models={account.models}
            onModelChange={account.selectModel} canSend={canSend} busy={busy} onSend={send}/>}
    </div>
    {showChats && <Dialog title={flowcy.chats} onClose={() => setShowChats(false)}>
      <button type="button" className="ms-primary" onClick={() => openChat(null)}><Plus size={16} aria-hidden="true"/>{flowcy.newChat}</button>
      {!!chats.length && <ul className="ms-previous-chats" aria-label={flowcy.previousChats}>
        {chats.map(chat => <li key={chat.id}><button type="button" aria-current={chat.id === chatId || undefined} onClick={() => openChat(chat.id)}>
          <span>{chat.title || flowcy.untitledChat}</span>{chat.detail && <small>{chat.detail}</small>}
        </button></li>)}
      </ul>}
    </Dialog>}
  </aside>;
}
