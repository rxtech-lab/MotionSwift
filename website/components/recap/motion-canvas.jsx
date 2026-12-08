'use client';
import {useEffect,useRef,useState} from 'react';
import {loadProject} from '@motionswift/wasm';
import {useLocale} from '@/components/locale';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {recapMessages} from '@/lib/i18n/recap.mjs';

export function MotionCanvas({project,frame,resolveAsset}) {
  const locale = useLocale()?.locale ?? 'en';
  const t = recapMessages(locale);
  const canvas = useRef(null);
  const [renderer,setRenderer] = useState(null);
  const [error,setError] = useState('');
  const resolver = useRef(resolveAsset);
  resolver.current = resolveAsset;

  useEffect(() => {
    const load = new AbortController();
    setError('');
    loadProject(project,{signal:load.signal,resolveAsset:id => resolver.current?.(id)}).then(value => {
      if (!load.signal.aborted) setRenderer({project,value});
    }).catch(failure => {if (!load.signal.aborted) setError(failure.message);});
    return () => load.abort();
  },[project]);
  useEffect(() => {
    if (renderer?.project !== project) return;
    let current = true;
    renderer.value.renderFrame(canvas.current,frame).catch(failure => {if (current) setError(failure.message);});
    return () => {current=false;};
  },[project,frame,renderer]);
  return <>
    <canvas ref={canvas} width={project.width} height={project.height} aria-label={formatMessage(t.videoPreviewLabel,{name:project.name})}/>
    {error && <p role="alert">{error}</p>}
  </>;
}
