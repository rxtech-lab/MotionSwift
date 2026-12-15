import React from 'react';
import {AbsoluteFill, Audio, Composition, Img, registerRoot, staticFile, useCurrentFrame} from 'remotion';

function Clip() {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{backgroundColor: frame < 12 ? '#173255' : '#bb5533'}}>
    <Img src={staticFile('badge.png')} style={{width: 64, height: 64, marginLeft: frame * 6}}/>
    <Audio src={staticFile('tone.wav')}/>
  </AbsoluteFill>;
}
registerRoot(() => <Composition id="Sample" component={Clip} durationInFrames={24} fps={24} width={320} height={180}/>);
