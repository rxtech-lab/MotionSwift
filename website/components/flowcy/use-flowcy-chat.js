'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useLocale} from '@/components/locale';
import {formatFlowcyError} from '@/lib/flowcy/errors.mjs';

export function useFlowcyChat({draftKey,account,onTurn}) {
  const {locale,copy:{flowcy:copy}} = useLocale();
  const [draft,setDraft] = useState('');
  const [issue,setIssue] = useState('');
  const [sending,setSending] = useState('');
  const [partial,setPartial] = useState('');
  const [pendingCalls,setPendingCalls] = useState([]);
  const controller = useRef(null);
  const busy = Boolean(sending);

  useEffect(() => {
    if (!draftKey) return;
    let stored = '';
    try {stored = sessionStorage.getItem(draftKey) || '';} catch {}
    setDraft(stored);
  }, [draftKey]);

  useEffect(() => () => controller.current?.abort(), []);

  const changeDraft = useCallback(value => {
    setDraft(value);
    if (!draftKey) return;
    try {sessionStorage.setItem(draftKey,value);} catch {}
  }, [draftKey]);

  const stop = useCallback(() => {
    controller.current?.abort();
  }, []);

  const submit = useCallback(async prompt => {
    const trimmed = typeof prompt === 'string' ? prompt.trim() : '';
    if (!trimmed || controller.current || account.state !== 'ready') return null;
    const request = new AbortController();
    controller.current = request;
    setSending(trimmed);
    setIssue('');
    setPartial('');
    setPendingCalls([]);
    try {
      const result = await onTurn({
        prompt: trimmed,
        modelId: account.model,
        signal: request.signal,
        onText: setPartial,
        onCalls: setPendingCalls,
        clearDraft: () => changeDraft(''),
      });
      return result;
    } catch (error) {
      if (request.signal.aborted) {
        setIssue(copy.cancelled);
      } else {
        if (error?.detail?.code === 'signed_out') account.markSignedOut?.();
        setIssue(error?.detail ? formatFlowcyError(error,copy,locale) : (error?.message || copy.failed));
      }
      return null;
    } finally {
      if (controller.current === request) controller.current = null;
      setSending('');
      setPartial('');
      setPendingCalls([]);
      if (!request.signal.aborted) account.refresh?.();
    }
  }, [account,changeDraft,copy,locale,onTurn]);

  return {
    draft,
    setDraft: changeDraft,
    issue,
    setIssue,
    sending,
    busy,
    partial,
    pendingCalls,
    isRunning: () => Boolean(controller.current),
    submit,
    stop,
  };
}
