import {cp, mkdir, readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export async function copyAssets(publicDirectory) {
  const {version} = JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8'));
  const route = '/motionswift/' + version + '/';
  const dest = path.join(publicDirectory, route);
  await mkdir(dest, {recursive:true});
  await cp(fileURLToPath(new URL('assets/', import.meta.url)), dest, {recursive:true});
  return route;
}
