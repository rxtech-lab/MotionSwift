import {copyFile, mkdir} from 'node:fs/promises';

const assets = new URL('../public/', import.meta.url);
await mkdir(assets, {recursive: true});
await copyFile(new URL('../../docs/images/rendering/motionswift.mp4', import.meta.url), new URL('motionswift.mp4', assets));
