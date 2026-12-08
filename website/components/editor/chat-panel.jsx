'use client';

import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowUp,ChevronDown,Cpu,MessageSquare,Plus,Square} from 'lucide-react';
import {useLocale} from '@/components/locale';
import {startFlowcyCheckout} from './chat-account';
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

  async function checkout() {
    setAccountIssue('');
    try {await startFlowcyCheckout();}
    catch {setAccountIssue(flowcy.checkoutUnavailable);account.refresh();}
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
      {account.state === 'signed_out' && <a className="ms-account-action" href={'/api/flowcy/sign-in?returnTo='+encodeURIComponent(returnTo)}>{flowcy.signIn}</a>}
      {account.state === 'free' && <div className="ms-entitlement"><p>{flowcy.requiresSubscription}</p>
        <button type="button" className="ms-account-action" onClick={checkout}>{flowcy.purchase}</button></div>}
      {account.state.endsWith('_unavailable') && <div className="ms-entitlement" role="status"><p>{flowcy[account.state]}</p>
        <button type="button" onClick={account.refresh}>{flowcy.refresh}</button></div>}
      {pendingMessage ? <p className="ms-chat-hint">{pendingMessage}</p>
        : <ChatComposer {...composer} inputRef={promptInput} model={account.model} models={account.models}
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

function ChatComposer({draft,onDraftChange,model,models,onModelChange,canSend,busy,
  onSend,onStop,inputRef,promptLabel,maxLength}) {
  const {copy:{flowcy,cancel}} = useLocale();
  const ready = canSend && !busy && !!draft.trim();
  return <form className="ms-composer" onSubmit={event => {
    event.preventDefault();
    if (ready) onSend(draft.trim());
  }}>
    <textarea id="ms-prompt" ref={inputRef} aria-label={promptLabel ?? flowcy.prompt} value={busy ? '' : draft}
      readOnly={busy} maxLength={maxLength} rows={2} placeholder={flowcy.message}
      onChange={event => onDraftChange(event.target.value)} onKeyDown={event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault();
          if (ready) event.currentTarget.form.requestSubmit();
        }
      }}/>
    <div className="ms-compose-bar">
      <label className="ms-model-picker">
        <Cpu size={16} aria-hidden="true"/>
        <select aria-label={flowcy.flowcyModel} value={model} disabled={!canSend || busy || !models.length}
          onChange={event => onModelChange(event.target.value)}>
          {!models.length && <option value="">{flowcy.model}</option>}
          {models.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <ChevronDown size={13} aria-hidden="true"/>
      </label>
      {busy && onStop
        ? <button type="button" className="ms-send" aria-label={cancel} title={flowcy.stop} onClick={onStop}>
            <Square size={13} aria-hidden="true"/>
          </button>
        : <button type="submit" className="ms-send" aria-label={flowcy.send} title={flowcy.sendMessage}
            disabled={!ready}><ArrowUp size={18} aria-hidden="true"/></button>}
    </div>
  </form>;
}
