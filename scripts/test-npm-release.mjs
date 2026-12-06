import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {packages} from './npm-archives.mjs';
import {release} from './publish-npm.mjs';

const {nativePackage, checkMinimum} = createRequire(import.meta.url)('../npm/cli/bin/motionswift.cjs');
assert.equal(nativePackage('linux', 'arm64', '2.39'), '@motionswift/cli-linux-arm64');
assert.equal(nativePackage('linux', 'x64', '2.39'), '@motionswift/cli-linux-x64');
assert.throws(() => nativePackage('linux', 'arm64'), /musl/);
assert.throws(() => checkMinimum('glibc', '2.9', '2.34'), /glibc 2.34/);
checkMinimum('glibc', '2.39', '2.9');

const expected = Object.fromEntries(packages.map(name => [name, 'sha512-' + name]));
const events = [];
const state = new Map([['cli-darwin-arm64', expected['cli-darwin-arm64']]]);
let delayed = true;
await release('1.0.0-next.1', expected, name => {
  events.push('publish ' + name);
  state.set(name, expected[name]);
}, async name => {
  events.push('read ' + name);
  if (state.has('cli-linux-arm64') && name === 'cli-linux-arm64' && delayed) {
    delayed = false;
    return null;
  }
  return state.get(name) ?? null;
}, async () => {});
assert.deepEqual(events.slice(events.indexOf('publish cli-linux-arm64') + 1),
  ['read cli-darwin-arm64', 'read cli-linux-x64', 'read cli-linux-arm64', 'read cli-linux-arm64', 'read cli', 'publish cli', 'read cli']);
await release('1.0.0', expected, () => assert.fail('Duplicate publish'), async name => expected[name]);
await assert.rejects(() => release('1.0.0', expected, () => assert.fail(), async () => 'different'), /different bytes/);
await assert.rejects(() => release('1.0.0', expected, name => assert.notEqual(name, 'cli'), async () => null, async () => {}),
  /propagation window/);
