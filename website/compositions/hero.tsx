import React from 'react';
import {AbsoluteFill, Composition, registerRoot, useCurrentFrame} from 'remotion';
import {FPS, HEIGHT, LOOP_FRAMES, WIDTH, captionFonts, heroFrame} from './hero-scene.js';

type HeroProps = {
  theme: 'light' | 'dark';
  locale: 'en' | keyof typeof captionFonts;
  captions: [string, string];
};

function Hero(props: HeroProps) {
  const {background, shapes, captionLines, captionBox} = heroFrame(useCurrentFrame(), props);
  const {locale} = props;
  return <AbsoluteFill style={{backgroundColor: background}}>
    {shapes.map(({x, y, width, height, radius, color}, index) => <div key={index} style={{
      position: 'absolute', left: x, top: y, width, height, borderRadius: radius, backgroundColor: color,
    }}/>)}
    {locale !== 'en' && <div style={{position: 'absolute', ...captionBox, overflow: 'hidden'}}>
      {captionLines.map(({caption, y, color}) => <div key={caption} style={{
        position: 'absolute', left: 0, top: y, width: captionBox.width, height: captionBox.height,
        lineHeight: `${captionBox.height}px`, fontFamily: captionFonts[locale],
        fontSize: 34, fontWeight: 600, whiteSpace: 'nowrap', color,
      }}>{caption}</div>)}
    </div>}
  </AbsoluteFill>;
}

registerRoot(() => <Composition id="LandingHero" component={Hero} width={WIDTH} height={HEIGHT}
  fps={FPS} durationInFrames={LOOP_FRAMES} defaultProps={{theme: 'dark', locale: 'en', captions: ['', '']}}/>);
