'use client';
import {useEffect,useState} from 'react';

const storageKey = 'motionswift.studio.layout';
export const layoutLimits = {
  left:{min:180,max:420,initial:240},
  right:{min:280,max:560,initial:340},
  bottom:{min:120,max:640,initial:220},
};
const clamp = (key,value) => Math.round(Math.max(layoutLimits[key].min,Math.min(layoutLimits[key].max,value)));
const initial = () => Object.fromEntries(Object.entries(layoutLimits).map(([k,v])=>[k,v.initial]));

const hiddenKey = 'motionswift.studio.hidden';

// Panel sizes persist per device so the studio reopens the way it was left.
export function usePanelLayout() {
  const [sizes,setSizes] = useState(initial);
  const [hidden,setHidden] = useState({left:false,right:false});
  useEffect(()=>{
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
      setSizes(old=>Object.fromEntries(Object.keys(old).map(k=>[k,Number.isFinite(saved[k])?clamp(k,saved[k]):old[k]])));
      const closed = JSON.parse(localStorage.getItem(hiddenKey) || '{}');
      setHidden({left:closed.left===true,right:closed.right===true});
    } catch {}
  },[]);
  function resize(key,value) {
    setSizes(old=>{
      const next = {...old,[key]:clamp(key,value)};
      try {localStorage.setItem(storageKey,JSON.stringify(next));} catch {}
      return next;
    });
  }
  function reset(key) { resize(key,layoutLimits[key].initial); }
  function toggle(key) {
    setHidden(old=>{
      const next = {...old,[key]:!old[key]};
      try {localStorage.setItem(hiddenKey,JSON.stringify(next));} catch {}
      return next;
    });
  }
  return [sizes,resize,reset,hidden,toggle];
}

/**
 * Drag handle between two panels. `edge` says which side of the resized panel it sits on:
 * 'left' panel grows rightwards, 'right' panel grows leftwards, 'bottom' panel grows upwards.
 */
export function Resizer({edge,label,value,onResize,onReset}) {
  const [dragging,setDragging] = useState(false);
  const vertical = edge !== 'bottom';
  const sign = edge === 'left' ? 1 : -1;
  const {min,max} = layoutLimits[edge];
  function down(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    const start = vertical ? event.clientX : event.clientY;
    const origin = value;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setDragging(true);
    const move = e => onResize(origin + sign * ((vertical ? e.clientX : e.clientY) - start));
    const up = () => {
      setDragging(false);
      handle.removeEventListener('pointermove',move);
      handle.removeEventListener('pointerup',up);
      handle.removeEventListener('pointercancel',up);
    };
    handle.addEventListener('pointermove',move);
    handle.addEventListener('pointerup',up);
    handle.addEventListener('pointercancel',up);
  }
  function key(event) {
    const step = event.shiftKey ? 48 : 12;
    const grow = vertical ? {ArrowRight:sign,ArrowLeft:-sign} : {ArrowUp:1,ArrowDown:-1};
    if (event.key in grow) {event.preventDefault();onResize(value + grow[event.key] * step);}
    else if (event.key === 'Home') {event.preventDefault();onResize(min);}
    else if (event.key === 'End') {event.preventDefault();onResize(max);}
  }
  return <div className="ms-resizer" data-edge={edge} data-dragging={dragging} role="separator" tabIndex={0}
    aria-label={label} aria-orientation={vertical?'vertical':'horizontal'} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
    title={label+' · double-click to reset'} onPointerDown={down} onKeyDown={key} onDoubleClick={onReset}/>;
}
