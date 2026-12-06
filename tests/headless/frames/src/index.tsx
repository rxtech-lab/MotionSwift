import {AbsoluteFill, Composition, registerRoot, useCurrentFrame} from 'remotion';

const Square = ({color}: {color: string}) => <AbsoluteFill style={{backgroundColor: 'black'}}>
  <div style={{position: 'absolute', top: 8, left: 8 + 32 * useCurrentFrame(), width: 16, height: 16, backgroundColor: color}}/>
</AbsoluteFill>;

registerRoot(() => <Composition id="MovingSquare" component={Square} width={96} height={32}
  fps={12} durationInFrames={3} defaultProps={{color: 'white'}}/>);
