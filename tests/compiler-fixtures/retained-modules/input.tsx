import React, {useEffect, useState} from 'react';
import {Composition, registerRoot, useCurrentFrame, delayRender, continueRender} from 'remotion';

// Module-level work such as data parsing or layout tables runs once per evaluation.
let evaluations = 0;
evaluations++;
const table = Array.from({length: 40}, (_, index) => (index * 7 + Math.floor(Math.random() * 3)) % 16);
// A memo filled during render; retained modules reuse entries without changing output.
const memo = new Map<number, number>();
const widthAt = (frame: number) => {
  if (!memo.has(frame)) memo.set(frame, table[frame % table.length]);
  return memo.get(frame)!;
};
let renders = 0;

const View = () => {
  const frame = useCurrentFrame();
  const [ready, setReady] = useState(false);
  renders++;
  useEffect(() => {
    const handle = delayRender('retained asset');
    const timer = setTimeout(() => { setReady(true); continueRender(handle); }, 3);
    return () => clearTimeout(timer);
  }, []);
  return <div style={{left: frame, width: widthAt(frame), height: evaluations, opacity: ready ? 1 : 0}}>
    <div style={{width: renders}} />
  </div>;
};

registerRoot(() => <Composition id="Retained" component={View} width={16} height={16} fps={60} durationInFrames={30} />);
