import React, {memo} from 'react';
import {
  AbsoluteFill, Composition, Easing, Img, OffthreadVideo, interpolate, registerRoot,
  spring, staticFile, useCurrentFrame,
} from 'remotion';

const width = 1920;
const height = 1080;
const fps = 60;
const duration = 240;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;
const ease = Easing.bezier(0.22, 1, 0.36, 1);
const font = 'Helvetica Neue, PingFang SC, Hiragino Sans, sans-serif';

type WordCue = readonly [text: string, start: number, end: number];
type LineCue = {
  start: number;
  end: number;
  language: 'zh' | 'en';
  subtitle: string;
  words: readonly WordCue[];
};

// Original synthetic lines and frame timings, including overlapping vocals and held syllables.
const lyrics: readonly LineCue[] = [
  {start: 6, end: 77, language: 'zh', subtitle: 'The morning spills across the windowsill.',
    words: [['清晨', 6, 20], ['把', 20, 29], ['一束', 29, 43], ['微光', 43, 56], ['留在', 56, 65], ['窗沿', 65, 77]]},
  {start: 61, end: 131, language: 'en', subtitle: '我们沿着河岸，把没说完的话交给风。',
    words: [['We ', 61, 67], ['follow ', 67, 76], ['the ', 76, 81], ['river ', 81, 90], ['past ', 90, 96],
      ['all ', 96, 103], ['the ', 103, 108], ['words ', 108, 116], ['we ', 116, 120], ['never ', 120, 125], ['said', 125, 131]]},
  {start: 114, end: 193, language: 'zh', subtitle: 'Let the tide hold the last note a little longer.',
    words: [['让', 114, 126], ['潮水', 126, 142], ['把', 142, 148], ['最后', 148, 157], ['一声', 157, 166], ['唱长', 166, 193]]},
  {start: 176, end: 237, language: 'en', subtitle: '天亮以前，再陪我走一段。',
    words: [['Stay ', 176, 186], ['until ', 186, 197], ['the ', 197, 202], ['sky ', 202, 213], ['turns ', 213, 224], ['gold', 224, 237]]},
];

const photos = [
  staticFile('layer-1.png'), staticFile('layer-2.png'),
  staticFile('layer-3.png'), staticFile('layer-4.png'),
];
const footage = staticFile('footage.mp4');

const wordSize = 70;
const advance = (text: string) => Array.from(text).reduce((sum, character) =>
  sum + (character.charCodeAt(0) >= 0x2e80 ? 1 : character === ' ' ? 0.3 : 0.56) * wordSize, 0);

const rows = lyrics.map(line => {
  const result: WordCue[][] = [[]];
  let available = 1360;
  for (const word of line.words) {
    const needed = advance(word[0]);
    if (needed > available && result[result.length - 1].length) {
      result.push([]);
      available = 1360;
    }
    result[result.length - 1].push(word);
    available -= needed;
  }
  return result;
});

const wordProgress = (word: WordCue, frame: number) => interpolate(frame, [word[1], word[2]], [0, 100], clamp);

const SungWord = memo(({word, frame}: {word: WordCue; frame: number}) => {
  const [content, start] = word;
  const glyphs = content.trimEnd();
  const fill = wordProgress(word, frame);
  const arrival = spring({frame: frame - start + 12, fps, config: {damping: 15, mass: 0.6}});
  const shift = (1 - arrival) * 12;
  const pulse = 1 + Math.sin(fill * Math.PI / 100) * 0.065;
  return <div style={{position: 'relative', flexShrink: 0, marginRight: advance(content.slice(glyphs.length)),
    whiteSpace: 'nowrap', transform: `translateY(${shift}px) scale(${pulse})`}}>
    <div style={{color: fill >= 100 ? '#ffd586' : '#e7e0ed'}}>{glyphs}</div>
    {fill > 0 && fill < 100 ? <div style={{position: 'absolute', left: 0, top: 0,
      width: '100%', color: '#ffd586', clipPath: `inset(0 ${100 - fill}% 0 0)`}}>{glyphs}</div> : null}
  </div>;
}, (previous, current) => previous.word === current.word
  && (previous.frame === current.frame || Math.min(previous.frame, current.frame) > current.word[2] + 24));

const Caption = ({index, frame}: {index: number; frame: number}) => {
  const line = lyrics[index];
  const entrance = interpolate(frame, [line.start - 14, line.start + 3], [0, 1], {...clamp, easing: ease});
  const exit = interpolate(frame, [line.end - 5, line.end + 15], [1, 0], clamp);
  const opacity = Math.min(entrance, exit);
  if (opacity <= 0) return null;

  const upper = index % 2 === 0;
  const alignment = upper ? 'flex-start' : 'flex-end';
  const translate = (1 - entrance) * 24 - (1 - exit) * 12;
  return <div style={{position: 'absolute', left: 140, right: 140, top: upper ? 565 : 798,
    opacity, transform: `translateY(${translate}px)`}}>
    {rows[index].map((words, row) => <div key={row} style={{display: 'flex', flexDirection: 'row',
      justifyContent: alignment, fontSize: wordSize, fontWeight: 800, lineHeight: 1.15}}>
      {words.map((word, i) => <SungWord key={i} word={word} frame={frame}/>)}
    </div>)}
    <div style={{marginTop: 12, textAlign: upper ? 'left' : 'right', fontSize: 33,
      fontWeight: 600, lineHeight: 1.18, color: '#faf3e7'}}>{line.subtitle}</div>
  </div>;
};

const ScenicLayers = ({frame, usesVideo}: {frame: number; usesVideo: boolean}) => {
  const blend = interpolate(frame, [88, 144], [0, 1], {...clamp, easing: ease});
  const turn = interpolate(frame, [167, 220], [0, 1], {...clamp, easing: ease});
  const layers = usesVideo ? photos.slice(1) : photos;
  return <>
    {usesVideo ? <OffthreadVideo src={footage} muted style={{position: 'absolute', left: 0, top: 0,
      width, height, objectFit: 'cover'}}/> : null}
    {layers.map((src, position) => {
      const index = position + (usesVideo ? 1 : 0);
      const x = 22 * Math.sin(frame / 76 + index) + (blend - 0.5) * index * 21;
      const y = 16 * Math.cos(frame / 88 + index) - turn * index * 8;
      const scale = 1.04 + index * 0.022 + Math.sin(frame / 100 + index) * 0.017;
      const opacity = [1, 0.81 - blend * 0.17, 0.43 + blend * 0.29, 0.32 + turn * 0.22][index];
      return <Img key={src} src={src} style={{position: 'absolute', left: 0, top: 0, width, height,
        objectFit: 'cover', opacity, transform: `translate(${x}px, ${y}px) scale(${scale})`}}/>;
    })}
    <AbsoluteFill style={{background: `radial-gradient(ellipse at ${36 + blend * 27}% ${29 + turn * 13}%,
      rgba(255,158,96,0.26) 0%, transparent 67%)`}}/>
    <AbsoluteFill style={{background: 'linear-gradient(180deg, transparent 28%, rgba(13,12,29,0.85) 100%)'}}/>
  </>;
};

const LyricScene = ({usesVideo}: {usesVideo: boolean}) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{backgroundColor: '#18152d', fontFamily: font, overflow: 'hidden'}}>
    <ScenicLayers frame={frame} usesVideo={usesVideo}/>
    {lyrics.map((_, index) => <Caption key={index} index={index} frame={frame}/>)}
  </AbsoluteFill>;
};

const LyricStills = () => <LyricScene usesVideo={false}/>;
const LyricVideo = () => <LyricScene usesVideo/>;

registerRoot(() => <>
  <Composition id="LyricStills" component={LyricStills} width={width} height={height}
    fps={fps} durationInFrames={duration}/>
  <Composition id="LyricVideo" component={LyricVideo} width={width} height={height}
    fps={fps} durationInFrames={duration}/>
</>);
