export {ThreeCanvas} from './fiber';
export type {ThreeCanvasProps} from './fiber';
/** Not supported yet: video textures. */
export declare function useVideoTexture(...args: unknown[]): never;
export declare function useOffthreadVideoTexture(...args: unknown[]): never;

/** A live, linear RGBA16F pass. Reference it by name in later passes or in the main scene. */
export declare function RenderTexture(props: {
  name: string; width: number; height: number; camera?: import('./fiber').ThreeCanvasProps['camera'];
  children?: import('react').ReactNode;
}): import('react').ReactElement;
