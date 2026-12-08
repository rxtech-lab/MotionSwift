# @motionswift/wasm

Render a MotionSwift composition from an in-memory map of filenames to source strings. The portable compiler resolves local JS, JSX, TS, TSX and JSON imports inside a browser worker. The entry module registers a root with the MotionSwift Remotion shim.

Install the package in your app.

| Package manager | Install |
| --- | --- |
| npm | `npm install @motionswift/wasm` |
| Bun | `bun add @motionswift/wasm` |
| pnpm | `pnpm add @motionswift/wasm` |

During your app build, copy the package assets to a same-origin public directory:

```js
import {copyAssets} from '@motionswift/wasm/assets';
await copyAssets('public');
```

A file map can contain an entire composition and its dependencies:

```js
export const files = {
  'index.tsx': `import {Composition, registerRoot} from 'remotion';
    import {Slide} from './Slide';
    registerRoot(() => <Composition id="Slide" component={Slide}
      width={320} height={180} fps={30} durationInFrames={90}/>);`,
  'Slide.jsx': `import {useCurrentFrame, AbsoluteFill} from 'remotion';
    import {accent} from './theme';
    export function Slide() {
      const frame = useCurrentFrame();
      return <AbsoluteFill style={{backgroundColor: '#101820'}}>
        <div style={{position:'absolute', left:frame, top:60,
          width:60, height:60, backgroundColor:accent}}/>
      </AbsoluteFill>;
    }`,
  'theme.ts': "export const accent: string = '#ffd166';",
};
```

### React player, timeline and inspector

The [single-file React example](../../website/public/samples/MotionPreview.jsx) includes the composition source, playback controls and a custom button that seeks to the midpoint through `useMotionSwift()`.

```jsx
'use client';
import {MotionSwiftProvider, MotionSwiftPlayer, MotionSwiftTimeline, MotionSwiftInspector}
  from '@motionswift/wasm/react';
import {files} from './composition';

export function Preview() {
  return <MotionSwiftProvider files={files} composition="Slide">
    <MotionSwiftPlayer />
    <MotionSwiftTimeline />
    <MotionSwiftInspector />
  </MotionSwiftProvider>;
}
```

The components can live anywhere under the same provider. The timeline controls playback and seeking. Clicking a shape in the player or choosing a layer in the timeline shows its sampled geometry, color and source location in the inspector. The inspector is read-only. Use `useMotionSwift()` for custom controls. It exposes `play()`, `pause()`, `seek(frame)`, `selectLayer(id)`, composition metadata, the requested and last rendered frames, visible layers, selection, loading status and errors.

Keep the file map reference stable between edits. Pass a new map to recompile and restart at frame zero. Changing `entry`, `composition` or `assetBase` also reloads the provider. Unmounting releases the worker and surface.

### Rendering to a canvas directly

```js
import {loadFiles} from '@motionswift/wasm';
import {files} from './composition';

const renderer = await loadFiles(files, {entry:'index.tsx', composition:'Slide'});
try {
  const snapshot = await renderer.renderFrame(canvas, 15);
  if (snapshot) console.log(snapshot.layers);
} finally {
  renderer.release();
}
```

The default entry is a single root-level `index` module, or the only source module in the map. Set `entry` for other layouts. The first registered composition is the default. The returned `compositions` array lists the available IDs and metadata. Frame numbers start at zero and end at `durationInFrames - 1`. A superseded render resolves to `false`. Pass `signal` to cancel loading or release a loaded renderer. Use `assetBase` to set the directory containing the copied assets.

File maps execute as trusted application code in a same-origin worker. Its content security policy must allow runtime JavaScript compilation (`'unsafe-eval'`). Imports resolve against the map and bundled vendor modules. The browser surface currently paints synchronous compositions with opaque sRGB rectangles, uniform rounded corners, and single-line text. Browser layout handles nested flex and absolutely positioned elements. Media, SVG, 3D, transforms and wrapped text require other rendering paths.

Pass `isolated: true` to compile user-supplied files in an opaque-origin worker with network access disabled. `compileFiles(files, options)` exposes `sampleFrame(frame)` for applications that need the structured host tree for their own preview. The returned tree contains source-controlled data. Validate allowed elements, styles and asset references before rendering it. Call `release()` when the composition is no longer needed.

### Studio project documents

In a client component after mount, load a personal copy and render an integer frame.

```js
import {createProject, loadProject} from '@motionswift/wasm';

const project = createProject('Pulse');
const renderer = await loadProject(project);
try {
  await renderer.renderFrame(canvas, 15);
  const edited = structuredClone(project);
  edited.scenes[0].layers[1].x = 96;
  edited.revision++;
  renderer.applyRevision(edited);
  await renderer.renderFrame(canvas, 45);
} finally {
  renderer.release();
}
```

Pass `resolveAsset(id)` to supply a local video Blob and `assetBase` to override the default `/motionswift/<package-version>/` asset directory. Each `loadProject` owns a surface, worker and decoded resources. A superseded render resolves to `false`. A missing resource rejects with its name. Release the renderer and load the project again to retry.

The version 1 document stores scenes in playback order. Layer timings are scene-local and their end frame is exclusive. `expressions` identifies properties owned by the original composition. The supported scene types, fields and return values are exported in `index.d.ts`.

The Title example bundles Press Start 2P. At its 32 px design size, WebAssembly draws printable ASCII from native glyph masks. Other characters and sizes use the bundled face through the browser text API. To regenerate the masks after changing the face, build the native CLI, then run `node scripts/browser-font.mjs`, `node scripts/build-browser.mjs` and `node scripts/browser-references.mjs` from the repository root.
