import fs from 'node:fs';
import path from 'node:path';
import {resources, vendorInfo} from '../tests/tools/portable.mjs';

// Compile trusted repository examples ahead of time for a dedicated MotionRuntime worker.
export function browserRuntime(portable, files, sample) {
  const {modules} = JSON.parse(portable.compile(JSON.stringify({
    files, entry: 'index.tsx', stamp: true, vendor: vendorInfo().specifiers,
  })));
  const definitions = Object.entries(modules).map(([id, mod]) =>
    `${JSON.stringify(id)}:[function(module,exports,require){\n${mod.code}\n},${JSON.stringify(mod.dependencies)}]`);
  return [
    runtimeScripts(),
    `const definitions = {${definitions.join(',\n')}};`,
    `const __ms_ids = {react:'vendor:react',reconciler:'vendor:react-reconciler',shim:'vendor:remotion',entry:'index.tsx'};`,
    moduleLoader,
    '__ms_resetModules(); __ms_start();',
    sample,
  ].join('\n');
}

function runtimeScripts() {
  return [
    fs.readFileSync(new URL('../Sources/MotionRuntime/JavaScript/engine.js', import.meta.url), 'utf8'),
    fs.readFileSync(path.join(resources, 'vendor.js'), 'utf8'),
  ].join('\n');
}

export function browserFilesRuntime() {
  return [
    runtimeScripts(),
    fs.readFileSync(path.join(resources, 'portable.js'), 'utf8'),
    `const vendorSpecifiers = ${JSON.stringify(vendorInfo().specifiers)};`,
    "const __ms_ids = {react:'vendor:react', reconciler:'vendor:react-reconciler', shim:'vendor:remotion'};",
    'let definitions;',
    moduleLoader,
    fs.readFileSync(new URL('../js/browser/files-worker.js', import.meta.url), 'utf8'),
  ].join('\n');
}

// Only the file-map worker constructs module factories at runtime. Catalog workers stay precompiled.
const moduleLoader = `let cache;
function __ms_require(id) {
  if (id.startsWith('vendor:')) return __ms_vendor[id.slice(7)];
  if (cache.has(id)) return cache.get(id).exports;
  const [factory, imports] = definitions[id];
  const module = {exports:{}};
  cache.set(id,module);
  factory(module,module.exports,specifier => __ms_require(imports[specifier]));
  return module.exports;
}
function __ms_resetModules() { cache = new Map(); globalThis.__ms_root = null; }`;
