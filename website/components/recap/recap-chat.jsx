'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ChevronDown,Film,Image as ImageIcon,LoaderCircle,MessageSquare,Music,RotateCcw,Sparkles,Wand2} from 'lucide-react';
import useFlowcyAccount from '@/components/editor/chat-account';
import AssistantMarkdown from '@/components/editor/markdown';
import Usage from '@/components/editor/usage';
import {FlowcyAccountGate} from '@/components/flowcy/account-gate';
import {FlowcyComposer} from '@/components/flowcy/composer';
import {useFlowcyChat} from '@/components/flowcy/use-flowcy-chat';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {recapMessages} from '@/lib/i18n/recap.mjs';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {runRecapTurn} from '@/lib/apps/recap-agent.mjs';

function toolIcon(name) {
  if (name === 'generate_image') return <ImageIcon size={13} aria-hidden="true"/>;
  if (name === 'generate_audio') return <Music size={13} aria-hidden="true"/>;
  if (name === 'generate_video') return <Film size={13} aria-hidden="true"/>;
  if (name === 'reset_recap') return <RotateCcw size={13} aria-hidden="true"/>;
  return <Wand2 size={13} aria-hidden="true"/>;
}

function toolLabel(call,t) {
  switch (call.name ?? call.toolName) {
    case 'update_recap_settings': return t.toolUpdateSettings;
    case 'edit_recap_scenes': return t.toolEditScenes;
    case 'generate_image': return t.toolGenerateImage;
    case 'generate_audio': return t.toolGenerateAudio;
    case 'generate_video': return t.toolGenerateVideo;
    case 'reset_recap': return t.toolResetRecap;
    case 'review_frame': return formatMessage(t.toolReviewFrame,{frame:call.arguments?.frame ?? call.input?.frame ?? ''});
    default: return t.toolDefault;
  }
}

export function RecapFloatingChat({
  locale,activity,answers,project,blobs,soundtrack,soundtrackBlob,
  turns,onResult,onClearHistory,onBusyStatus,reviewSource,
}) {
  const t = useMemo(() => recapMessages(locale),[locale]);
  const quickPrompts = useMemo(() => [
    {label:t.quickSwitchLabel,prompt:t.quickSwitchPrompt},
    {label:t.quickImageLabel,prompt:t.quickImagePrompt},
    {label:t.quickAudioLabel,prompt:t.quickAudioPrompt},
    {label:t.quickVideoLabel,prompt:t.quickVideoPrompt},
  ],[t]);
  const account = useFlowcyAccount();
  const [expanded,setExpanded] = useState(false);
  const [accountIssue,setAccountIssue] = useState('');
  const [statusLabel,setStatusLabel] = useState('');
  const transcriptRef = useRef(null);
  const inputRef = useRef(null);
  const returnTo = localizedPath(locale,'/examples/github-recap');

  const handleStatus = useCallback(label => {
    setStatusLabel(label || '');
    onBusyStatus?.(label || '');
  },[onBusyStatus]);

  const onTurn = useCallback(async ({prompt,modelId,signal,onText,onCalls,clearDraft}) => {
    setExpanded(true);
    handleStatus(t.statusThinking);
    try {
      const history = turns.flatMap(turn => [
        {role:'user',content:turn.prompt},
        {role:'assistant',content:turn.reply},
      ]);
      const result = await runRecapTurn({
        locale,prompt,history,activity,answers,project,blobs,soundtrack,soundtrackBlob,
        modelId,onText,onCalls,onStatus:handleStatus,reviewSource,signal,
      });
      clearDraft();
      onResult(prompt,result);
      return result;
    } finally {
      handleStatus('');
    }
  },[activity,answers,blobs,handleStatus,locale,onResult,project,reviewSource,soundtrack,soundtrackBlob,t.statusThinking,turns]);

  const chat = useFlowcyChat({
    draftKey:activity ? `motionswift.recap.draft.${activity.username}.${activity.year}` : '',
    account,
    onTurn,
  });

  useEffect(() => {
    if (expanded && transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  },[expanded,turns.length,chat.busy,chat.partial,statusLabel]);

  const canSend = account.state === 'ready' && Boolean(project);
  const hasHistory = turns.length > 0;

  async function sendPrompt(text) {
    setAccountIssue('');
    setExpanded(true);
    await chat.submit(text);
    requestAnimationFrame(() => inputRef.current?.focus({preventScroll:true}));
  }

  return <div className="ms-recap-dock" role="region" aria-label={t.assistantRegion}>
    {expanded && <div className="ms-recap-drawer">
      <header className="ms-recap-drawer-head">
        <div className="ms-recap-drawer-brand">
          <Sparkles size={15} aria-hidden="true"/>
          <strong>{t.flowcyDirector}</strong>
          <span className="ms-recap-drawer-tag">{t.directorTag}</span>
        </div>
        <div className="ms-recap-drawer-actions">
          <Usage meters={account.meters}/>
          {hasHistory && !chat.busy && <button type="button" className="ms-recap-drawer-btn" onClick={onClearHistory}
            title={t.clearChatHistory} aria-label={t.clearChatHistory}><RotateCcw size={14} aria-hidden="true"/></button>}
          <button type="button" className="ms-recap-drawer-btn" onClick={() => setExpanded(false)}
            title={t.minimizeChat} aria-label={t.minimizeChat}><ChevronDown size={16} aria-hidden="true"/></button>
        </div>
      </header>
      <div className="ms-recap-drawer-body" ref={transcriptRef} role="log" aria-live="polite">
        {!hasHistory && !chat.busy && <div className="ms-recap-drawer-empty">
          <p>{t.chatEmptyPrompt}</p>
          {canSend && <div className="ms-recap-suggestions">
            {quickPrompts.map(item => <button key={item.label} type="button" onClick={() => sendPrompt(item.prompt)}>
              {item.label}</button>)}
          </div>}
        </div>}
        {turns.map((turn,i) => <article key={i} className="ms-recap-turn">
          <p className="ms-recap-turn-user">{turn.prompt}</p>
          {!!turn.summaries?.length && <div className="ms-recap-turn-chips">
            {turn.summaries.map((summary,j) => <span key={j}><Wand2 size={12} aria-hidden="true"/>{summary}</span>)}
          </div>}
          <div className="ms-recap-turn-reply"><AssistantMarkdown text={turn.reply}/></div>
        </article>)}
        {chat.busy && <article className="ms-recap-turn ms-recap-turn-pending">
          <p className="ms-recap-turn-user">{chat.sending}</p>
          {!!chat.pendingCalls.length && <div className="ms-recap-turn-chips">
            {chat.pendingCalls.map(call => <span key={call.id}>
              {toolIcon(call.name)} {toolLabel(call,t)}
            </span>)}
          </div>}
          {statusLabel && <p className="ms-recap-turn-status">
            <LoaderCircle className="ms-spin" size={13} aria-hidden="true"/>{statusLabel}</p>}
          {chat.partial && <div className="ms-recap-turn-reply"><AssistantMarkdown text={chat.partial}/></div>}
        </article>}
      </div>
    </div>}

    <div className="ms-recap-floating-shell" data-expanded={expanded || undefined}>
      {(chat.issue || accountIssue) && <p className="ms-recap-dock-error" role="alert">{chat.issue || accountIssue}</p>}
      {account.state === 'ready' || account.state === 'loading' ? (
        <FlowcyComposer
          variant="floating"
          inputId="ms-recap-prompt"
          inputRef={inputRef}
          draft={chat.draft}
          onDraftChange={chat.setDraft}
          model={account.model}
          models={account.models}
          onModelChange={account.selectModel}
          canSend={canSend}
          busy={chat.busy}
          onSend={sendPrompt}
          onStop={chat.stop}
          maxLength={4000}
          promptLabel={t.promptLabel}
          placeholder={t.promptPlaceholder}
          leading={<button type="button" className="ms-recap-dock-toggle" onClick={() => setExpanded(v => !v)}
            aria-expanded={expanded} aria-label={expanded ? t.hideConversation : t.openConversation}
            title={expanded ? t.hideConversation : t.openConversation}>
            <Sparkles size={15} aria-hidden="true"/>
            {hasHistory && <span className="ms-recap-dock-badge">{turns.length}</span>}
          </button>}
          trailing={<button type="button" className="ms-recap-dock-history" onClick={() => setExpanded(v => !v)}
            aria-label={t.toggleChatDrawer} title={t.toggleChatDrawer}>
            <MessageSquare size={14} aria-hidden="true"/>
          </button>}
        />
      ) : (
        <div className="ms-recap-dock-gate">
          <div className="ms-recap-dock-gate-copy">
            <Sparkles size={16} aria-hidden="true"/>
            <span>{t.gateCopy}</span>
          </div>
          <FlowcyAccountGate account={account} returnTo={returnTo} onError={setAccountIssue} compact/>
        </div>
      )}
    </div>
  </div>;
}
