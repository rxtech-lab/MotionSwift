'use client';
import {useEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {useLocale} from '@/components/locale';

export function usePreviewScale(width) {
  const viewport = useRef(null);
  const [scale,setScale] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / width));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, [width]);
  return [viewport,scale];
}

export function useTextActivation(onEdit) {
  const touch = useRef(false);
  const previousTap = useRef(null);
  const layerAt = event => event.target.closest('[data-text-layer]')?.dataset.textLayer;
  return {
    onPointerDown(event) {
      if (event.isPrimary) touch.current = event.pointerType === 'touch';
    },
    onPointerCancel() {
      touch.current = false;
      previousTap.current = null;
    },
    onDoubleClick(event) {
      const id = layerAt(event);
      if (id && !touch.current) onEdit(id);
    },
    onClick(event) {
      const id = layerAt(event);
      const previous = previousTap.current;
      previousTap.current = null;
      if (!touch.current || !id) return;
      const {timeStamp,clientX,clientY} = event;
      if (previous?.id === id && timeStamp - previous.timeStamp <= 350 &&
          Math.hypot(clientX - previous.clientX,clientY - previous.clientY) <= 24) {
        // Focus the field within the tap so mobile browsers can open the keyboard.
        flushSync(() => onEdit(id));
        navigator.vibrate?.(10);
      } else {
        previousTap.current = {id,timeStamp,clientX,clientY};
      }
    },
  };
}

export function PreviewText({id, text, style, ghost, editingText, finishText}) {
  const editing = editingText === id;
  return <span className="ms-preview-text" style={style} data-text-layer={editing ? undefined : id}
    aria-hidden={ghost && !editing ? true : undefined}>
    {editing ? <InlineField text={text} finish={value => finishText(id,value)}/> : text}
  </span>;
}

function InlineField({text, finish}) {
  const {copy} = useLocale();
  const [draft,setDraft] = useState(text);
  const initial = useRef(text);
  const finished = useRef(false);
  function end(value) {
    if (finished.current) return;
    finished.current = true;
    finish(value === initial.current ? null : value);
  }
  return <span className="ms-inline-edit">
    <span className="ms-inline-measure" aria-hidden="true">{draft}</span>
    <input className="ms-inline-input" aria-label={copy.canvasEdit} maxLength={240} enterKeyHint="done"
      autoFocus onFocus={event => event.currentTarget.select()} value={draft} onChange={event => setDraft(event.target.value)}
      onBlur={event => end(event.currentTarget.value)} onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          end(event.key === 'Enter' ? event.currentTarget.value : null);
        }
      }}/>
  </span>;
}
