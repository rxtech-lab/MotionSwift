import {copyFile, mkdir} from 'node:fs/promises';
import {showcaseExamples} from '../lib/editor/showcase.mjs';

const destination = new URL('../public/media/', import.meta.url);
const source = new URL('../../docs/images/rendering/', import.meta.url);
await mkdir(destination, {recursive:true});
const files = [...showcaseExamples.map(item => item.poster.split('/').at(-1)), 'OpenSourceShowcaseSwiftUI.png'];
await Promise.all(files.map(name => copyFile(new URL(name, source), new URL(name, destination))));
