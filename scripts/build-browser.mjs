import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadPortable, resources} from '../tests/tools/portable.mjs';

import {browserFilesRuntime, browserRuntime} from './browser-runtime.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const dest = path.join(root, 'npm/wasm');
const assets = path.join(dest, 'assets');
fs.mkdirSync(assets, {recursive: true});
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const portable = loadPortable();
const files = {};
for (const [prefix, dir] of [['sample', 'Examples/MotionStudio/SampleProject/src'], ['titles', 'Examples/BrowserTitles/src']]) {
  for (const file of fs.readdirSync(path.join(root, dir))) files[prefix + '/' + file] = read(dir + '/' + file);
}
files['index.tsx'] = [
  "import {registerRoot} from 'remotion';",
  "import {Root} from './sample/Root';",
  "import {TitleRoot} from './titles/index';",
  "registerRoot(() => <><Root/><TitleRoot/></>);",
].join('\n');
const bundle = browserRuntime(portable, files, read('js/browser/sample-frame.js'));
const worker = vm.createContext({self: {}});
vm.runInContext(bundle, worker);
const compositions = JSON.parse(worker.__ms_catalog());
const catalog = {};
const layerIds = {};
for (const [id, entries] of Object.entries({
  Pulse:[['pulse-spring','Spring'], ['pulse-light','Light square']],
  Title:[['title-accent','Accent'], ['title-text','Title']],
})) {
  const {width, height, fps, durationInFrames} = compositions.find(comp => comp.id === id);
  const {background, layers} = worker.sampleComposition(id, 0);
  if (layers.length !== entries.length) throw Error('Review the live preview layers for ' + id);
  catalog[id] = {width, height, fps, duration: durationInFrames, background, layers: layers.map((layer, index) => {
    const key = layer.source.split(':')[0];
    const summary = JSON.parse(portable.styles(files[key], layer.source));
    const namesByProp = {left:'x', top:'y', width:'width', height:'height'};
    const expressions = {};
    for (const prop of summary.properties) {
      if (prop.kind !== 'static' && namesByProp[prop.key]) expressions[namesByProp[prop.key]] = prop.raw;
    }
    if (layer.centered) Object.assign(expressions, {x:'Centered in scene', y:'Centered in scene'});
    const {centered, stamp, ...values} = layer;
    const [source,name] = entries[index];
    layerIds[stamp] = source;
    return {...values, source, name, expressions};
  })};
}
catalog.Blank = {...catalog.Title, background:'#132923', layers:[]};
fs.writeFileSync(path.join(assets,'runtime.js'),bundle + '\nglobalThis.__ms_layerIds = ' + JSON.stringify(layerIds) + ';\n');
fs.writeFileSync(path.join(dest, 'catalog.js'), 'export const catalog = ' + JSON.stringify(catalog, null, 2) + ';\n');
fs.writeFileSync(path.join(assets, 'files-worker.js'), browserFilesRuntime());
const target = path.join(root, 'native/target');
execFileSync(process.env.CARGO || 'cargo', ['build','--manifest-path', path.join(root,'native/Cargo.toml'),
  '--locked','-p','motionswift-browser','--target','wasm32-unknown-unknown','--release','--target-dir',target], {stdio:'inherit'});
fs.copyFileSync(path.join(target, 'wasm32-unknown-unknown/release/motionswift_browser.wasm'), path.join(assets,'renderer.wasm'));
for (const name of ['PressStart2P-Regular.ttf','PressStart2P-LICENSE.txt','PressStart2P-32.mask']) fs.copyFileSync(path.join(root,'Examples/BrowserTitles/public',name),path.join(assets,name));
fs.copyFileSync(path.join(resources,'THIRD-PARTY-LICENSES.txt'),path.join(assets,'THIRD-PARTY-LICENSES.txt'));
