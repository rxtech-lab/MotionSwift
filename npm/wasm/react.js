'use client';
import {createContext, createElement as h, useContext, useEffect, useRef, useState} from 'react';
import {loadFiles} from './files.js';

const MotionSwiftContext = createContext(null);

export function useMotionSwift() {
  const state = useContext(MotionSwiftContext);
  if (!state) throw Error('Wrap MotionSwift components in <MotionSwiftProvider>');
  return state;
}

export function MotionSwiftProvider({files, entry, composition: id, assetBase, isolated, children}) {
  const [session, setSession] = useState(null);
  const [frame, setFrame] = useState(0);
  const [drawn, setDrawn] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [selection, selectLayer] = useState(null);
  const clock = useRef(0);

  useEffect(() => {
    const abort = new AbortController();
    const inputs = {files, entry, id, assetBase, isolated};
    setFrame(0);
    setPlaying(false);
    selectLayer(null);
    setDrawn(null);
    setSession(null);
    loadFiles(files, {entry, composition:id, assetBase, isolated, signal:abort.signal}).then(renderer => {
      if (!abort.signal.aborted) setSession({...inputs, renderer, canvas:document.createElement('canvas')});
    }, error => {
      if (!abort.signal.aborted) setSession({...inputs, error});
    });
    return () => abort.abort();
  }, [files, entry, id, assetBase, isolated]);

  const current = session?.files === files && session?.entry === entry && session?.id === id &&
    session?.assetBase === assetBase && session?.isolated === isolated ? session : null;
  const composition = current?.renderer?.composition;
  const snapshot = drawn?.session === current ? drawn?.snapshot : null;
  const error = current?.error ?? (drawn?.session === current && drawn?.frame === frame ? drawn.error : null);
  useEffect(() => {
    if (!current?.renderer) return;
    let active = true;
    current.renderer.renderFrame(current.canvas, frame).then(snapshot => {
      if (active && snapshot) setDrawn({session:current, frame, snapshot});
    }, error => {
      if (active) {
        setPlaying(false);
        setDrawn({session:current, frame, error});
      }
    });
    return () => { active = false; };
  }, [current, frame]);

  function seek(next) {
    if (!composition || !Number.isFinite(next)) return;
    setPlaying(false);
    setFrame(Math.max(0, Math.min(composition.durationInFrames - 1, Math.trunc(next))));
  }
  function play() {
    if (!composition || playing || error) return;
    const start = frame === composition.durationInFrames - 1 ? 0 : frame;
    clock.current = performance.now() - start * 1000 / composition.fps;
    setFrame(start);
    setPlaying(true);
  }

  // Wait for the preceding frame to paint before requesting another sample on slower devices.
  useEffect(() => {
    if (!playing || !composition || snapshot?.frame !== frame) return;
    const last = composition.durationInFrames - 1;
    if (frame === last) { setPlaying(false); return; }
    let request;
    function tick(now) {
      const next = Math.min(last, Math.floor((now - clock.current) * composition.fps / 1000));
      if (next > frame) setFrame(next);
      else request = requestAnimationFrame(tick);
    }
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [playing, composition, frame, snapshot]);

  const layers = snapshot?.layers ?? [];
  const selectedLayer = layers.find(layer => layer.id === selection) ?? null;
  return h(MotionSwiftContext.Provider, {value:{
    composition:composition ?? null, frame, renderedFrame:snapshot?.frame ?? null, playing,
    layers, selectedLayer, selectLayer, seek, play, pause:() => setPlaying(false),
    error:error ?? null, status:error ? 'error' : snapshot ? 'ready' : 'loading',
    canvas:snapshot ? current.canvas : null,
  }}, children);
}

export function MotionSwiftPlayer({style, onClick, ...props}) {
  const {canvas, status, error, layers, selectLayer, renderedFrame} = useMotionSwift();
  const ref = useRef(null);
  useEffect(() => {
    if (!canvas) return;
    const target = ref.current;
    if (target.width !== canvas.width) target.width = canvas.width;
    if (target.height !== canvas.height) target.height = canvas.height;
    target.getContext('2d').drawImage(canvas, 0, 0);
  }, [canvas, renderedFrame]);
  function select(event) {
    onClick?.(event);
    if (!canvas || event.defaultPrevented) return;
    const rect = ref.current.getBoundingClientRect();
    const x = (event.clientX - rect.left) * canvas.width / rect.width;
    const y = (event.clientY - rect.top) * canvas.height / rect.height;
    const hit = layers.findLast(layer => x >= layer.x && x < layer.x + layer.width && y >= layer.y && y < layer.y + layer.height);
    selectLayer(hit?.id ?? null);
  }
  return h('div', {style:{position:'relative'}},
    h('canvas', {'aria-label':'MotionSwift preview', ...props, ref, onClick:select,
      style:{display:'block', maxWidth:'100%', height:'auto', ...style, visibility:canvas ? style?.visibility : 'hidden'}}),
    status !== 'ready' && h('div', {role:error ? 'alert' : 'status', style:{position:'absolute', inset:0}},
      error?.message ?? 'Loading composition…'));
}

export function MotionSwiftTimeline(props) {
  const {composition, frame, playing, play, pause, seek, layers, selectedLayer, selectLayer} = useMotionSwift();
  const last = (composition?.durationInFrames ?? 1) - 1;
  return h('section', {'aria-label':'Timeline', ...props},
    h('button', {type:'button', disabled:!composition, onClick:playing ? pause : play}, playing ? 'Pause' : 'Play'),
    h('input', {type:'range', 'aria-label':'Frame', min:0, max:last, value:frame, disabled:!composition,
      onChange:event => seek(Number(event.target.value))}),
    h('output', null, frame + ' / ' + last),
    h('select', {'aria-label':'Inspect layer', value:selectedLayer?.id ?? '', onChange:event => selectLayer(event.target.value || null)},
      h('option', {value:''}, 'Composition'),
      layers.map(layer => h('option', {key:layer.id, value:layer.id}, layer.name + (layer.source ? ' · ' + layer.source : '')))));
}

export function MotionSwiftInspector(props) {
  const {composition, renderedFrame, selectedLayer} = useMotionSwift();
  const fields = selectedLayer ?? composition;
  return h('section', {'aria-label':'Inspector', ...props},
    fields && h('dl', null, Object.entries({...fields, frame:renderedFrame})
      .filter(([,value]) => value != null)
      .flatMap(([key, value]) => [h('dt', {key:key+'-label'}, key), h('dd', {key}, String(value))])));
}

export {MotionSwiftTimeline as MotionSiwftTimeline};
