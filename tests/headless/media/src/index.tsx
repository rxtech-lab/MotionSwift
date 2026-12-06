import {AbsoluteFill, Audio, Composition, Img, OffthreadVideo, Sequence, registerRoot, staticFile} from 'remotion';

const Scene = () => <AbsoluteFill style={{backgroundColor: 'black'}}>
  <OffthreadVideo src={staticFile('seek.mp4')} trimBefore={2} muted
    style={{position: 'absolute', left: 0, top: 0, width: 64, height: 96}}/>
  <Img src={staticFile('alpha.png')} style={{position: 'absolute', left: 64, top: 0, width: 64, height: 96}}/>
  <div style={{position: 'absolute', left: 148, top: 40, width: 28, fontFamily: 'Fixture Sans', fontSize: 12, color: 'white'}}>X</div>
  <Sequence from={2} durationInFrames={1}><Audio src={staticFile('cue.wav')}/></Sequence>
</AbsoluteFill>;

registerRoot(() => <Composition id="Media" component={Scene} width={192} height={96} fps={8} durationInFrames={4}/>);
