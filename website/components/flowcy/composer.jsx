'use client';
import {ArrowUp,ChevronDown,Cpu,Square} from 'lucide-react';
import {useLocale} from '@/components/locale';

export function FlowcyComposer({
  draft,onDraftChange,model,models,onModelChange,canSend,busy,
  onSend,onStop,inputRef,promptLabel,placeholder,maxLength=8000,
  inputId='ms-prompt',rows=2,variant='panel',leading,trailing,
}) {
  const {copy:{flowcy,cancel}} = useLocale();
  const ready = canSend && !busy && !!draft.trim();
  const floating = variant === 'floating';
  return <form className={floating ? 'ms-composer ms-composer-floating' : 'ms-composer'} onSubmit={event => {
    event.preventDefault();
    if (ready) onSend(draft.trim());
  }}>
    <div className={floating ? 'ms-composer-floating-input' : undefined}>
      {floating && leading}
      <textarea id={inputId} ref={inputRef} aria-label={promptLabel ?? flowcy.prompt} value={busy ? '' : draft}
        readOnly={busy} maxLength={maxLength} rows={floating ? 1 : rows}
        placeholder={placeholder ?? flowcy.message}
        onChange={event => onDraftChange(event.target.value)} onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (ready) event.currentTarget.form.requestSubmit();
          }
        }}/>
    </div>
    <div className="ms-compose-bar">
      {!floating && leading}
      <label className="ms-model-picker">
        <Cpu size={15} aria-hidden="true"/>
        <select aria-label={flowcy.flowcyModel} value={model} disabled={!canSend || busy || !models.length}
          onChange={event => onModelChange(event.target.value)}>
          {!models.length && <option value="">{flowcy.model}</option>}
          {models.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <ChevronDown size={13} aria-hidden="true"/>
      </label>
      <div className="ms-compose-end">
        {trailing}
        {busy && onStop
          ? <button type="button" className="ms-send" aria-label={cancel} title={flowcy.stop} onClick={onStop}>
              <Square size={13} aria-hidden="true"/>
            </button>
          : <button type="submit" className="ms-send" aria-label={flowcy.send} title={flowcy.sendMessage}
              disabled={!ready}><ArrowUp size={18} aria-hidden="true"/></button>}
      </div>
    </div>
  </form>;
}
