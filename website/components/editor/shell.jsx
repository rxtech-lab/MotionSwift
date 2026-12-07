'use client';
import {useEffect,useRef} from 'react';

export function openKeyboardMenu(event) {
  if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
  event.preventDefault();
  const {left,bottom} = event.target.getBoundingClientRect();
  event.target.dispatchEvent(new MouseEvent('contextmenu',{
    bubbles:true,cancelable:true,button:2,clientX:left+8,clientY:bottom,
  }));
}

export function Dialog({title,onClose,children}) {
  const ref = useRef(null);
  useEffect(()=>{const d=ref.current; d.showModal(); return ()=>d.close();},[]);
  return <dialog ref={ref} className="ms-dialog" aria-label={title} onCancel={onClose}>
    <div className="ms-dialog-head"><h2>{title}</h2><button aria-label="Close dialog" onClick={onClose}>×</button></div>
    {children}</dialog>;
}
