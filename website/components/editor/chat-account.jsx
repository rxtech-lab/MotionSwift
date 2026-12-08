'use client';

import {useCallback,useEffect,useRef,useState} from 'react';
import {usageWindows} from './usage';

async function query(path,options) {
  const response = await fetch('/api/v1/'+path,{cache:'no-store',...options});
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error('Flowcy service unavailable'),{detail:data});
  return data;
}

export default function useFlowcyAccount() {
  const [state,setState] = useState('loading');
  const [meters,setMeters] = useState([]);
  const [models,setModels] = useState([]);
  const [model,setModel] = useState('');
  const lookup = useRef(null);

  const refresh = useCallback(async () => {
    lookup.current?.abort();
    const request = new AbortController();
    lookup.current = request;
    const {signal} = request;
    try {
      const sub = await query('subscriptions',{signal});
      if (signal.aborted) return;
      if (sub.tier === 'free') {setState('free');setMeters([]);return;}
      const [meterResult,modelResult] = await Promise.allSettled([query('agent/usage',{signal}),query('agent/models',{signal})]);
      if (signal.aborted) return;
      const windows = meterResult.status === 'fulfilled' ? meterResult.value.meters : usageWindows.map(window => ({window,state:'unavailable'}));
      const choices = modelResult.status === 'fulfilled' ? modelResult.value.models : [];
      setMeters(windows);
      setModels(choices);
      setModel(old => {
        let preferred = old;
        if (!preferred) try {preferred = localStorage.getItem('motionswift.flowcy.model');} catch {}
        return choices.some(item => item.id === preferred) ? preferred : choices[0]?.id || '';
      });
      setState(windows.some(meter => meter.state === 'unavailable') ? 'metering_unavailable' : choices.length ? 'ready' : 'models_unavailable');
    } catch (error) {
      if (signal.aborted) return;
      setState(error.detail?.code === 'signed_out' ? 'signed_out' : 'subscription_unavailable');
      setMeters([]);
    }
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener('focus',refresh);
    return () => {lookup.current?.abort();window.removeEventListener('focus',refresh);};
  }, [refresh]);

  const markSignedOut = useCallback(() => {
    lookup.current?.abort();
    setState('signed_out');
    setMeters([]);
  }, []);

  function selectModel(value) {
    setModel(value);
    try {localStorage.setItem('motionswift.flowcy.model',value);} catch {}
  }

  return {state,meters,models,model,selectModel,refresh,markSignedOut};
}

export async function startFlowcyCheckout() {
  const tab = window.open('about:blank','_blank');
  if (tab) tab.opener = null;
  try {
    const {url} = await query('subscriptions/checkout',{method:'POST'});
    if (tab) tab.location.replace(url);
    else location.assign(url);
  } catch (error) {
    tab?.close();
    throw error;
  }
}
