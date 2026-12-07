import fs from 'node:fs/promises';
import vm from 'node:vm';
import {browserRuntime} from '../../scripts/browser-runtime.mjs';
import {loadPortable} from '../../tests/tools/portable.mjs';

const source = new URL('../../Examples/MotionShowcase/OpenSource/', import.meta.url);
const output = new URL('../public/examples/', import.meta.url);
const files = {};
for (const name of await fs.readdir(source, {recursive:true})) {
  if (/\.tsx?$/.test(name)) files[name] = await fs.readFile(new URL(name, source), 'utf8');
}
const sampler = await fs.readFile(new URL('showcase-frame.js', import.meta.url), 'utf8');
const portable = loadPortable();
const runtime = browserRuntime(portable, files, sampler);
const worker = vm.createContext({self:{}});
vm.runInContext(runtime, worker);
await fs.mkdir(output, {recursive:true});
await fs.writeFile(new URL('showcase-runtime.js', output), runtime);
const catalog = JSON.parse(await fs.readFile(new URL('provenance.json', source)));
const examples = catalog.compositions.map(({id, title, repositoryId, width, height, fps, previewFrame, durationInFrames}) => ({
  id, title, width, height, fps, previewFrame, durationInFrames,
  author:catalog.repositories.find(repository => repository.id === repositoryId).slug,
  poster:'/media/OpenSource-' + id + '-motionswift.png',
}));
await fs.writeFile(new URL('catalog.json', output), JSON.stringify(examples));
const styles = {};
const timelines = new Map();

function indexStyles(stamp, resolved) {
  if (!stamp || Object.hasOwn(styles, stamp)) return;
  const file = stamp.replace(/:\d+:\d+$/, '');
  if (!files[file]) return;
  const {editable, properties, declarations, domain} = JSON.parse(portable.styles(files[file], stamp));
  if (domain) return;

  if (!timelines.has(file)) {
    const tracks = JSON.parse(portable.timeline(files[file], file));
    timelines.set(file, new Map(tracks.map(track => [track.src, track.keyframes])));
  }
  const keyframes = timelines.get(file).get(stamp) ?? {};
  const keys = new Set(properties.map(property => property.key));
  const computed = !editable || properties.some(property => !/^[a-zA-Z][a-zA-Z0-9]*$/.test(property.key));
  if (computed) {
    for (const key of Object.keys(resolved ?? {})) {
      if (keys.has(key)) continue;
      properties.push({key, kind:'computed'});
      keys.add(key);
    }
  }
  for (const key of Object.keys(keyframes)) {
    if (!keys.has(key)) properties.push({key, kind:'animated'});
  }
  styles[stamp] = {editable, declarations, properties:properties
    .filter(({key}) => /^[a-zA-Z][a-zA-Z0-9]*$/.test(key))
    .map(property => Object.hasOwn(keyframes, property.key) ? {...property, kind:'animated'} : property)};
}

for (const item of examples) {
  const tree = worker.showcaseFrame(item.id, item.previewFrame);
  const layers = [];
  function visit(node, parent) {
    const isText = node.type === '#text' && node.text.trim();
    if (isText || node === tree) {
      const stamp = node.source || parent?.source;
      indexStyles(stamp, isText ? parent?.style : node.style);
      layers.push({binding:node.path, stamp, kind:isText ? 'text' : 'composition',
        name:isText ? node.text.slice(0,50) : item.title,
        ...(isText ? {text:node.text, originalText:node.text} : {}),
        from:0, duration:item.durationInFrames, x:0, y:0, expressions:{}});
    }
    node.children.forEach(child => visit(child, node));
  }
  visit(tree);
  await fs.writeFile(new URL(item.id + '.json', output), JSON.stringify(layers));
}
await fs.writeFile(new URL('properties.json', output), JSON.stringify(styles));
await fs.copyFile(new URL('THIRD-PARTY-LICENSES.txt', source), new URL('showcase-licenses.txt', output));
