import React from 'react';
import {Composition, registerRoot, useCurrentFrame} from 'remotion';

const Drawing = () => {
  const frame = useCurrentFrame();
  return <svg xmlns="http://www.w3.org/2000/svg" width={240} height={120} viewBox="0 0 240 120"
    style={{display:'block', fill:'none', color:'#24d39a', '--ink':'hsl(220 100% 60%)'}}>
    <style>{'.draw > path { stroke: var(--ink); stroke-width: 8px } .label { font-size: 20px; fill: currentColor }'}</style>
    <defs>
      <circle id="dot" cx="20" cy="58" r="8" fill="currentColor" />
    </defs>
    <g className="draw" strokeDasharray={1}>
      <path d="M20 20 H220" pathLength={1} stroke="red" style={{strokeDashoffset:1-frame/2}} />
    </g>
    <use href="#dot" />
    <text className="label" x={40} y={65}>SVG <tspan fill="#ff8040">drawing</tspan></text>
    <rect x={20} y={82} width={200} height={16} rx={6} style={{fill:'rgba(60, 140, 255, 0.6)'}}/>
  </svg>;
};
registerRoot(() => <Composition id="Drawing" component={Drawing} width={240} height={120} fps={30} durationInFrames={3} />);
