# @motionswift/wasm

A browser renderer for the MotionSwift editor’s Pulse, fixed-font Title and Blank projects. Pulse uses the SampleProject TSX, portable compiler and MotionRuntime frame evaluator in a dedicated worker. The Rust WebAssembly surface rasterizes rectangles and composites text and decoded video into the final RGBA frame.

Install the exact framework release. During a Next.js prebuild, run the following from your app directory to serve the binary, worker and font from the same origin.

```js
import {copyAssets} from '@motionswift/wasm/assets';
await copyAssets('public');
```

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
