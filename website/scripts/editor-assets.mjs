import {copyFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {copyAssets} from '@motionswift/wasm/assets';

await copyAssets(fileURLToPath(new URL('../public/',import.meta.url)));
const directory = new URL('../public/examples/',import.meta.url);
await mkdir(directory,{recursive:true});
for (const name of ['Pulse-15','Title-15']) {
  await copyFile(new URL('../../tests/browser-package/references/'+name+'.png',import.meta.url), new URL(name+'.png',directory));
}
await import('./showcase-assets.mjs');
