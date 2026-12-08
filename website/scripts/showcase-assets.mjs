import fs from 'node:fs/promises';
import vm from 'node:vm';
import {browserRuntime} from '../../scripts/browser-runtime.mjs';
import {loadPortable,vendorInfo} from '../../tests/tools/portable.mjs';

const source = new URL('../../Examples/MotionShowcase/OpenSource/', import.meta.url);
const three = new URL('../../tests/three/src/', import.meta.url);
const output = new URL('../public/examples/', import.meta.url);

async function readSources(directory, prefix = '') {
  const names = (await fs.readdir(directory, {recursive:true})).filter(name => /\.tsx?$/.test(name));
  return Object.fromEntries(await Promise.all(names.map(async name =>
    [prefix + name, await fs.readFile(new URL(name, directory), 'utf8')])));
}

const files = {...await readSources(source), ...await readSources(three, 'three/')};
// Wrap the fixture camera in the browser bundle so Studio can edit its keys using the original rig.
files['three/scenes/fixture-camera.tsx'] = files['three/scenes/camera.tsx'];
files['three/scenes/camera.tsx'] = `
  import {createElement} from 'react';
  import {CameraRig as FixtureCamera, track} from './fixture-camera';
  export {track};
  export type {CameraKey, Vec3} from './fixture-camera';
  export function CameraRig({frame, keys}) {
    return createElement(FixtureCamera, {frame, keys: sampleShowcaseCamera(frame, keys, track)});
  }
`;
// Keep the existing source paths for saved project bindings and register the original 3D fixtures.
files['index.tsx'] = `
  import {registerRoot} from 'remotion';
  import {OpenSourceRoot} from './Root';
  import {Root as ThreeRoot} from './three/Root';
  registerRoot(() => <><OpenSourceRoot/><ThreeRoot/></>);
`;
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
const crystalOrbit = JSON.parse(worker.__ms_catalog()).find(item => item.id === 'CrystalOrbit');
if (!crystalOrbit) throw Error('The Crystal Orbit composition is missing from the 3D fixtures');
examples.push({...crystalOrbit, title:'Crystal Orbit', author:'MotionSwift', previewFrame:45,
  poster:'/media/ThreeCrystalOrbit.png'});
await fs.writeFile(new URL('catalog.json', output), JSON.stringify(examples));
const styles = {};
const timelines = new Map();
const vendor = vendorInfo().specifiers;

async function writeSourceTemplate(item) {
  const prefix = item.id === crystalOrbit.id ? 'three/' : '';
  const root = files[prefix+'Root.tsx'];
  const registration = root.match(/<Composition\b[\s\S]*?\/>/g)?.find(tag => tag.includes(`id="${item.id}"`));
  if (!registration) throw Error('Missing source composition ' + item.id);
  const identifiers = new Set(registration.match(/\b\w+\b/g));
  const imports = root.match(/^import\s+[^;]+;/gm).filter(line =>
    line.split(/\s+from\s+/)[0].match(/\b\w+\b/g).some(name => identifiers.has(name)) && !line.includes('"remotion"') && !line.includes("'remotion'"));
  const entry = prefix+'index.tsx';
  const inputs = {...files,
    'three/scenes/camera.tsx':files['three/scenes/fixture-camera.tsx'],
    [entry]:["import React from 'react';", "import {Composition, registerRoot} from 'remotion';", ...imports,
      `registerRoot(() => (${registration}));`].join('\n'),
  };
  const {modules} = JSON.parse(portable.compile(JSON.stringify({files:inputs,entry,vendor})));
  const sources = Object.fromEntries(Object.keys(modules).filter(name => Object.hasOwn(inputs,name)).map(name => [name,inputs[name]]));
  await fs.writeFile(new URL(item.id+'-source.json',output),JSON.stringify({entry,composition:item.id,files:sources}));
}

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
  await writeSourceTemplate(item);
  const {tree} = worker.showcaseFrame(item.id, item.previewFrame);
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
