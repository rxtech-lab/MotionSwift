import {execFileSync} from 'node:child_process';
import {copyFile, mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {copyAssets} from '@motionswift/wasm/assets';

const publicDirectory = fileURLToPath(new URL('../public/', import.meta.url));
const assetRoute = await copyAssets(publicDirectory);
const wasmDirectory = fileURLToPath(new URL('.', import.meta.resolve('@motionswift/wasm/package.json')));
execFileSync('npm', ['pack', wasmDirectory, '--ignore-scripts', '--quiet', '--pack-destination', join(publicDirectory, assetRoute)],
  {stdio: 'inherit'});

const directory = new URL('../public/examples/',import.meta.url);
await mkdir(directory,{recursive:true});
for (const name of ['Pulse-15','Title-15']) {
  await copyFile(new URL('../../tests/browser-package/references/'+name+'.png',import.meta.url), new URL(name+'.png',directory));
}
await import('./showcase-assets.mjs');
