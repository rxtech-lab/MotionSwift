import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {closeSync, openSync, readdirSync, readFileSync, readSync, realpathSync} from 'node:fs';
import {join, resolve} from 'node:path';

const [directory, version] = process.argv.slice(2);
const platform = process.platform + '-' + process.arch;
const names = readdirSync(join(directory, 'node_modules/@motionswift')).sort();
assert.deepEqual(names, ['cli', 'cli-' + platform]);
const native = join(directory, 'node_modules/@motionswift/cli-' + platform);
assert.equal(JSON.parse(readFileSync(join(native, 'package.json'))).version, version);
const payload = realpathSync(join(native, 'payload'));
assert.equal(execFileSync(join(payload, 'motionswift'), ['--version'], {encoding: 'utf8'}).trim(), 'motionswift ' + version);
const binaries = [join(payload, 'motionswift'), join(payload, 'helpers/ffmpeg'), join(payload, 'helpers/ffprobe')];
function findTools(path) {
  for (const item of readdirSync(path, {withFileTypes: true})) {
    const file = join(path, item.name);
    if (item.name === 'tsc' || item.name === 'esbuild' && item.isFile()) binaries.push(file);
    else if (item.isDirectory()) findTools(file);
  }
}
findTools(join(payload, 'MotionSwift_MotionCompiler.' + (process.platform === 'linux' ? 'resources' : 'bundle')));
const tools = binaries.filter(p => /\/(typescript\/lib\/tsc|esbuild\/bin\/esbuild)$/.test(p));
assert.equal(tools.length, 2, 'Expected both compiler executables');
for (const binary of [...binaries.slice(0, 3), ...tools, ...readdirSync(join(payload, 'lib')).map(n => join(payload, 'lib', n))]) {
  if (process.platform === 'darwin') {
    execFileSync('lipo', ['-verify_arch', 'arm64', binary]);
    continue;
  }
  const fd = openSync(binary, 'r');
  const header = Buffer.alloc(20);
  try { assert.equal(readSync(fd, header), 20); } finally { closeSync(fd); }
  assert.equal(header.toString('hex', 0, 4), '7f454c46', binary);
  assert.equal(header[4], 2);
  assert.equal(header.readUInt16LE(18), process.arch === 'arm64' ? 183 : 62, binary);
  const result = spawnSync('ldd', [binary], {encoding: 'utf8'});
  const links = result.stdout + result.stderr;
  if (result.status !== 0) assert.match(links, /not a dynamic executable|statically linked/, binary);
  assert.doesNotMatch(links, /not found|\/usr\/lib\/swift\//, binary);
  for (const [, soname, location] of links.matchAll(/^\s*(\S+) => (\/\S+) \(/gm)) {
    if (/^lib(swift|Foundation|BlocksRuntime|dispatch)/.test(soname)) {
      assert.equal(realpathSync(location), resolve(payload, 'lib', soname), binary + ': ' + location);
    }
  }
}
