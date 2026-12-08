export type Example = 'Blank' | 'Pulse' | 'Title';
export type TransitionType = 'none' | 'magic-move' | 'crossfade' | 'zoom-through' | 'slide-up' | 'slide-left' | 'wipe-reveal';
export interface SceneTransition {
  type: TransitionType;
  duration?: number;
  accent?: string;
}
export interface LayerGradient {
  type?: 'linear' | 'radial';
  angle?: number;
  colors: (string | [number, string])[];
}
export interface Layer {
  id: string;
  name: string;
  kind: 'shape' | 'text' | 'video' | 'image';
  from: number;
  duration: number;
  x: number;
  y: number;
  expressions: Record<string, string>;
  magicId?: string;
  source?: string;
  src?: string;
  fit?: 'cover' | 'contain' | 'fill';
  loop?: boolean;
  width?: number;
  height?: number;
  radius?: number;
  color?: string;
  gradient?: LayerGradient;
  opacity?: number;
  scale?: number;
  rotation?: number;
  align?: 'left' | 'center' | 'right';
  text?: string;
  fontSize?: number;
  maxWidth?: number;
  font?: string;
  assetId?: string;
  entrance?: 'none' | 'rise' | 'grow-up' | 'grow-right' | 'expand' | 'scale-pop' | 'slide-right' | 'fade' | 'count-up';
  countTo?: number;
  countPrefix?: string;
  countSuffix?: string;
  countLocale?: string;
  /** Polygon vertices relative to (x, y) for shape layers. */
  points?: [number, number][];
  stroke?: string;
  strokeWidth?: number;
}
export interface Scene {
  id: string;
  name: string;
  composition: Example;
  duration: number;
  background: string;
  transition?: SceneTransition;
  layers: Layer[];
}
export interface Project {
  version: 1;
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  revision: number;
  playhead: number;
  scenes: Scene[];
  assets: {id:string; name:string; type:string; blobKey?:string}[];
}
export const catalog: Record<Example, {width:number; height:number; fps:number; duration:number; background:string; layers: Omit<Layer,'id'|'from'|'duration'>[]}>;
export const assetBase: string;
export function createProject(example?: Example, id?: string): Project;
export function sceneAt(project: Project, frame: number): {scene:Scene; local:number; start:number; index:number};
export function totalFrames(project: Project): number;
export interface Renderer {
  applyRevision(project: Project): void;
  renderFrame(canvas: HTMLCanvasElement, frame: number): Promise<boolean>;
  release(): void;
}
export function loadProject(project: Project, options?: {
  assetBase?: string;
  signal?: AbortSignal;
  transparentBackground?: boolean;
  resolveAsset?: (id: string) => Blob | undefined | Promise<Blob | undefined>;
}): Promise<Renderer>;

export type SourceFiles = Readonly<Record<string, string>>;
export interface Composition {
  id: string;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
}
export interface FileOptions {
  entry?: string;
  composition?: string;
  assetBase?: string;
  signal?: AbortSignal;
  isolated?: boolean;
}
export interface SourceNode {
  path: string;
  type: string;
  text: string | null;
  src: string | null;
  source: string | null;
  style: Record<string, string | number | null>;
  children: SourceNode[];
}
export interface CompiledFiles {
  composition: Composition;
  compositions: Composition[];
  sampleFrame(frame: number): Promise<SourceNode[]>;
  release(): void;
}
export function compileFiles(files: SourceFiles, options?: FileOptions): Promise<CompiledFiles>;
export type FrameLayer = {
  id: string;
  name: string;
  source: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
} & ({ kind: 'shape'; radius: number } | { kind: 'text'; text: string; font: string });
export interface FileFrame {
  frame: number;
  background: string;
  layers: FrameLayer[];
}
export interface FileRenderer {
  composition: Composition;
  compositions: Composition[];
  renderFrame(canvas: HTMLCanvasElement, frame: number): Promise<FileFrame | false>;
  release(): void;
}
export function loadFiles(files: SourceFiles, options?: FileOptions): Promise<FileRenderer>;
