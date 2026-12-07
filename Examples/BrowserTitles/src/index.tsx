import React from 'react';
import {AbsoluteFill, Composition, registerRoot} from 'remotion';

function Title() {
  return <AbsoluteFill style={{backgroundColor: '#173d36'}}>
    <div style={{position: 'absolute', left: 54, top: 125, width: 48, height: 5, backgroundColor: '#b4ecc7'}} />
    <div style={{position: 'absolute', left: 52, top: 153, fontFamily: 'Press Start 2P', fontSize: 32, color: '#f5f4e9'}}>Frame Study</div>
  </AbsoluteFill>;
}

export const TitleRoot = () => <Composition id="Title" component={Title} width={640} height={360} fps={30} durationInFrames={90} />;
registerRoot(TitleRoot);
