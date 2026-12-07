import {access, cp, mkdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export async function copyAssets(publicDirectory) {
  const {version} = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'));
  const route = '/motionswift/' + version + '/';
  const dest = path.join(publicDirectory, route);
  const assets = new URL('assets/', import.meta.url);
  await access(new URL('renderer.wasm', assets)).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    throw new Error('Build the WASM package with node scripts/build-browser.mjs before installing the website dependencies.');
  });
  await mkdir(dest, {recursive:true});
  await cp(fileURLToPath(assets), dest, {recursive:true});
  return route;
}
