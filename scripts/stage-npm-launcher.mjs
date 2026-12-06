import {chmodSync, copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

const [version, destination] = process.argv.slice(2);
if (!version || !destination) throw new Error('Usage: stage-npm-launcher.mjs VERSION DIRECTORY');
const source = new URL('../npm/cli/', import.meta.url);
mkdirSync(destination, {recursive: true});
cpSync(new URL('bin', source), join(destination, 'bin'), {recursive: true});
chmodSync(join(destination, 'bin/motionswift.cjs'), 0o755);
copyFileSync(new URL('README.md', source), join(destination, 'README.md'));
copyFileSync(new URL('../LICENSE', import.meta.url), join(destination, 'LICENSE'));
const manifest = JSON.parse(readFileSync(new URL('package.json', source)));
delete manifest.private;
manifest.version = version;
for (const name of Object.keys(manifest.optionalDependencies)) manifest.optionalDependencies[name] = version;
writeFileSync(join(destination, 'package.json'), JSON.stringify(manifest, null, 2) + '\n');
