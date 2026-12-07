'use client';

import {
  MotionSwiftProvider,
  MotionSwiftPlayer,
  MotionSwiftTimeline,
  MotionSwiftInspector,
  useMotionSwift,
} from '@motionswift/wasm/react';

export default function MotionPreview() {
  return (
    <MotionSwiftProvider files={files} composition="Pulse">
      <MotionSwiftPlayer />
      <MotionSwiftTimeline />
      <JumpToMidpoint />
      <MotionSwiftInspector />
    </MotionSwiftProvider>
  );
}

function JumpToMidpoint() {
  const {composition, seek} = useMotionSwift();
  return (
    <button
      type="button"
      disabled={!composition}
      onClick={() => seek(Math.floor(composition.durationInFrames / 2))}
    >
      Jump to midpoint
    </button>
  );
}

// The browser compiles these virtual files and resolves their relative imports.
const files = {
  'index.tsx': `import {Composition, registerRoot} from 'remotion';
import {Pulse} from './Pulse';

registerRoot(() => (
  <Composition id="Pulse" component={Pulse}
    width={320} height={180} fps={30} durationInFrames={90} />
));`,

  'Pulse.tsx': `import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {accent} from './theme';

export function Pulse() {
  const frame = useCurrentFrame();
  const size = 48 + 32 * Math.sin(Math.PI * frame / 90);
  return (
    <AbsoluteFill style={{backgroundColor: '#14213d', alignItems: 'center', justifyContent: 'center'}}>
      <div style={{width: size, height: size, backgroundColor: accent}} />
    </AbsoluteFill>
  );
}`,

  'theme.ts': "export const accent: string = '#fca311';",
};
