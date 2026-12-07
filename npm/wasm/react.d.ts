import type {CanvasHTMLAttributes, HTMLAttributes, ReactElement, ReactNode} from 'react';
import type {Composition, FileOptions, FrameLayer, SourceFiles} from './index.js';

export type MotionSwiftProviderProps = Omit<FileOptions, 'signal'> & {files: SourceFiles; children?: ReactNode};
export interface MotionSwiftState {
  composition: Composition | null;
  frame: number;
  renderedFrame: number | null;
  playing: boolean;
  status: 'loading' | 'ready' | 'error';
  error: Error | null;
  layers: FrameLayer[];
  selectedLayer: FrameLayer | null;
  canvas: HTMLCanvasElement | null;
  seek(frame: number): void;
  play(): void;
  pause(): void;
  selectLayer(id: string | null): void;
}
export function useMotionSwift(): MotionSwiftState;
export function MotionSwiftProvider(props: MotionSwiftProviderProps): ReactElement;
export function MotionSwiftPlayer(props: CanvasHTMLAttributes<HTMLCanvasElement>): ReactElement;
export function MotionSwiftTimeline(props: HTMLAttributes<HTMLElement>): ReactElement;
export function MotionSwiftInspector(props: HTMLAttributes<HTMLElement>): ReactElement;
export {MotionSwiftTimeline as MotionSiwftTimeline};
