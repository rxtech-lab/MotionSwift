export type Example = 'Blank' | 'Pulse' | 'Title';
export interface Layer {
  id: string;
  name: string;
  kind: 'shape' | 'text' | 'video';
  from: number;
  duration: number;
  x: number;
  y: number;
  expressions: Record<string, string>;
  source?: string;
  width?: number;
  height?: number;
  radius?: number;
  color?: string;
  text?: string;
  fontSize?: number;
  assetId?: string;
  entrance?: 'none' | 'rise';
}
export interface Scene {
  id: string;
  name: string;
  composition: Example;
  duration: number;
  background: string;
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
export function sceneAt(project: Project, frame: number): {scene:Scene; local:number; start:number};
export function totalFrames(project: Project): number;
export interface Renderer {
  applyRevision(project: Project): void;
  renderFrame(canvas: HTMLCanvasElement, frame: number): Promise<boolean>;
  release(): void;
}
export function loadProject(project: Project, options?: {
  assetBase?: string;
  signal?: AbortSignal;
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
}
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
