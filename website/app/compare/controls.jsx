'use client';

import {useEffect, useRef, useState} from 'react';

export function SplitView({children}) {
  const view = useRef(null);
  const [width, setWidth] = useState(50);
  const resize = value => setWidth(Math.round(Math.max(26, Math.min(74, value))));
  function move(event) {
    const bounds = view.current.getBoundingClientRect();
    resize(100 * (event.clientX - bounds.left) / bounds.width);
  }
  return <div className="split" ref={view} style={{'--split':width + '%'}}>{children}
    <div className="divider" role="separator" aria-label="Report divider" aria-orientation="vertical" aria-valuemin={26}
      aria-valuemax={74} aria-valuenow={width} tabIndex={0} onKeyDown={event => {
        const values = {ArrowLeft:width - 2,ArrowRight:width + 2,Home:26,End:74};
        if (Object.hasOwn(values,event.key)) {event.preventDefault(); resize(values[event.key]);}
      }} onPointerDown={event => {event.currentTarget.setPointerCapture(event.pointerId); move(event);}}
      onPointerMove={event => {if (event.currentTarget.hasPointerCapture(event.pointerId)) move(event);}}
      onPointerUp={event => {if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);}}>
      <span aria-hidden="true">↔</span>
    </div>
  </div>;
}
export function CopyLink({url}) {
  const [feedback, setFeedback] = useState('');
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(''),6000);
    return () => clearTimeout(timer);
  },[feedback]);
  return <><button type="button" onClick={async () => {
    try { await navigator.clipboard.writeText(url); setFeedback('Comparison link copied'); }
    catch { setFeedback(url); }
  }}>Copy comparison link</button>{feedback && <div role="status" className="toast">{feedback}</div>}</>;
}
