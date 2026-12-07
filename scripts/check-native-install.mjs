import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {closeSync, existsSync, openSync, readdirSync, readFileSync, readSync, realpathSync} from 'node:fs';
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
// npm omits empty directories when the macOS media helpers link only system libraries.
const libraryDirectory = join(payload, 'lib');
const libraries = process.platform === 'darwin' && !existsSync(libraryDirectory)
  ? [] : readdirSync(libraryDirectory).map(name => join(libraryDirectory, name));
for (const helper of ['ffmpeg', 'ffprobe']) execFileSync(join(payload, 'helpers', helper), ['-version']);
for (const binary of [...binaries.slice(0, 3), ...tools, ...libraries]) {
  if (process.platform === 'darwin') {
    execFileSync('lipo', [binary, '-verify_arch', 'arm64']);
    continue;
  }
  const fd = openSync(binary, 'r');
  try {
    const header = Buffer.alloc(64);
    assert.equal(readSync(fd, header), header.length);
    assert.equal(header.toString('hex', 0, 6), '7f454c460201', binary); // ELF64, little endian
    assert.equal(header.readUInt16LE(18), process.arch === 'arm64' ? 183 : 62, binary);
    const entrySize = header.readUInt16LE(54);
    const count = header.readUInt16LE(56);
    assert.ok(entrySize >= 56 && count > 0, binary);
    const segments = Buffer.alloc(entrySize * count);
    assert.equal(readSync(fd, segments, 0, segments.length, Number(header.readBigUInt64LE(32))), segments.length);
    // Static Go helpers have no PT_DYNAMIC segment and no shared libraries for ldd to resolve.
    let dynamic = false;
    for (let i = 0; i < count; i++) if (segments.readUInt32LE(i * entrySize) === 2) dynamic = true;
    if (!dynamic) continue;
  } finally { closeSync(fd); }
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
