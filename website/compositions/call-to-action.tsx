import React from 'react';
import {AbsoluteFill, Composition, registerRoot} from 'remotion';

const palette = {
  light: {background: '#fbf8f0', foreground: '#121a2e', accent: '#d0602a', grid: 'rgba(18,26,46,0.06)'},
  dark: {background: '#141d33', foreground: '#f3eedd', accent: '#f0894f', grid: 'rgba(243,238,221,0.05)'},
};

const typography = {
  en: {fontFamily: 'Press Start 2P', fontSize: 36, width: 596},
  'zh-CN': {fontFamily: 'PingFang SC, Hiragino Sans GB', fontSize: 48, width: 256},
  'zh-TW': {fontFamily: 'PingFang TC, Hiragino Sans GB', fontSize: 48, width: 256},
  ja: {fontFamily: 'Hiragino Sans', fontSize: 48, width: 656},
};

type Theme = keyof typeof palette;
type TitleProps = {
  theme: Theme;
  locale: keyof typeof typography;
  before: string;
  native: string;
  after: string;
};

const columns = 12;
const columnWidth = 96;

function Backdrop({theme}: {theme: Theme}) {
  const colors = palette[theme];
  return <AbsoluteFill style={{backgroundColor: colors.background}}>
    {Array.from({length: columns}, (_, index) => <div key={index} style={{
      position: 'absolute', top: 0, bottom: 0, left: index * columnWidth, width: 1,
      backgroundColor: colors.grid,
    }}/>)}
  </AbsoluteFill>;
}

function Title({theme, locale, before, native, after}: TitleProps) {
  const colors = palette[theme];
  const {fontFamily, fontSize} = typography[locale];
  return <AbsoluteFill style={{justifyContent: 'center'}}>
    <div style={{fontFamily, fontSize, color: colors.foreground, textAlign: 'center', whiteSpace: 'nowrap'}}>
      {before}<span style={{color: colors.accent}}>{native}</span>{after}
    </div>
  </AbsoluteFill>;
}

registerRoot(() => <>
  <Composition id="CallToActionBackdrop" component={Backdrop} width={columns * columnWidth} height={2}
    fps={30} durationInFrames={1} defaultProps={{theme: 'dark'}}/>
  {(Object.keys(typography) as TitleProps['locale'][]).map(locale => <Composition
    key={locale} id={`CallToAction-${locale}`} component={Title} width={typography[locale].width} height={64}
    fps={30} durationInFrames={1} defaultProps={{theme: 'dark', locale, before: '', native: '', after: ''}}/>)}
</>);
