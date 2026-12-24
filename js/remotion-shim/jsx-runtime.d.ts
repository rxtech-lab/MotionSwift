import type * as React from 'react';
import type {BoxProps} from './index';
import type {ThreeElements} from './three-elements';
export declare function jsx(type: any,props: any,key?: React.Key): React.ReactElement;
export declare const jsxs: typeof jsx;
export declare const Fragment: typeof React.Fragment;
export namespace JSX {
  type Element = React.ReactElement;
  type ElementType = keyof IntrinsicElements | React.JSXElementConstructor<any>;
  interface ElementChildrenAttribute {children: {}}
  interface IntrinsicAttributes {key?: React.Key | null}
  // Inline SVG is an atomic vector island; descendants have no Yoga/editor boxes.
  interface IntrinsicElements extends ThreeElements, SVGElements {
    div: BoxProps; span: BoxProps; p: BoxProps;
    h1: BoxProps; h2: BoxProps; h3: BoxProps; h4: BoxProps; h5: BoxProps; h6: BoxProps;
    br: BoxProps; section: BoxProps; header: BoxProps; footer: BoxProps; main: BoxProps;
    strong: BoxProps; b: BoxProps; em: BoxProps; i: BoxProps;
    img: BoxProps & {src: string};
  }
}

// SVG presentation CSS is handled inside the vector document. Only the outer
// SVG participates in MotionSwift layout. Scripts and DOM events are unavailable.
type SVGTag = 'svg' | 'g' | 'defs' | 'path' | 'rect' | 'circle' | 'ellipse' | 'line' | 'polyline' | 'polygon' | 'linearGradient' | 'radialGradient'
  | 'stop' | 'clipPath' | 'mask' | 'use' | 'pattern' | 'text' | 'tspan' | 'textPath' | 'title' | 'desc' | 'style' | 'filter'
  | 'feBlend' | 'feColorMatrix' | 'feComponentTransfer' | 'feComposite' | 'feDiffuseLighting' | 'feDisplacementMap'
  | 'feDistantLight' | 'feFlood' | 'feFuncA' | 'feFuncB' | 'feFuncG' | 'feFuncR' | 'feGaussianBlur' | 'feMerge' | 'feMergeNode'
  | 'feMorphology' | 'feOffset' | 'fePointLight' | 'feSpecularLighting' | 'feSpotLight' | 'feTurbulence';
type SVGElements = Record<SVGTag, SVGHostProps>;
export type SVGHostProps = Omit<React.SVGAttributes<SVGElement>,
  keyof React.DOMAttributes<SVGElement> | 'style'> & {
  key?: React.Key | null;
  children?: React.ReactNode;
  style?: React.CSSProperties & {[variable: `--${string}`]: string | number};
};
