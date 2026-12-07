'use client';
import {StrictMode, useEffect, useState} from 'react';
import {loadFiles} from '@motionswift/wasm';
import {MotionSwiftProvider, MotionSwiftPlayer, MotionSwiftTimeline, MotionSwiftInspector, useMotionSwift} from '@motionswift/wasm/react';

const files = {
  'index.js': "import {registerRoot} from 'remotion'; import {Root} from './scenes/Root'; registerRoot(Root);",
  'scenes/Root.tsx': `import {Composition} from 'remotion';
    import {Moving} from './Moving';
    export const Root = () => <Composition id="Moving" component={Moving} width={96} height={48} fps={24} durationInFrames={12}/>;`,
  'scenes/Moving.jsx': `import {AbsoluteFill, useCurrentFrame} from 'remotion';
    import {accent} from '../theme';
    export const Moving = () => <AbsoluteFill style={{backgroundColor:'#102030'}}>
      <div style={{position:'absolute', left:useCurrentFrame()*4, top:0, width:10, height:10, backgroundColor:accent}}/>
    </AbsoluteFill>;`,
  'theme.ts': "export const accent: string = '#ff0000';",
};
const invalid = {...files, 'index.js':"import './missing';"};
const green = {...files, 'theme.ts':"export const accent: string = '#00ff00';"};

function Controls() {
  const {seek, renderedFrame} = useMotionSwift();
  return <><button onClick={() => seek(5)}>Seek to five</button><output id="rendered">{renderedFrame}</output></>;
}
export default function FilesProbe() {
  const [input, setInput] = useState(files);
  useEffect(() => {
    window.loadMotionFiles = loadFiles;
    return () => { delete window.loadMotionFiles; };
  }, []);
  return <StrictMode>
    <button onClick={() => setInput(invalid)}>Broken import</button>
    <button onClick={() => setInput(green)}>Update color</button>
    <MotionSwiftProvider files={input}>
      <MotionSwiftPlayer/>
      <MotionSwiftTimeline/>
      <MotionSwiftInspector/>
      <Controls/>
    </MotionSwiftProvider>
  </StrictMode>;
}
