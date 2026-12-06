// Verify the bytes npm receives. Actions' artifact digest covers a different (zip) envelope.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream, readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

export const platforms = ['darwin-arm64', 'linux-x64', 'linux-arm64'];
export const packages = ['cli', ...platforms.map(platform => 'cli-' + platform)];

export async function fingerprint(file) {
  const hash = createHash('sha512');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return 'sha512-' + hash.digest('base64');
}

export async function verify(directory, version, expected) {
  assert.deepEqual(Object.keys(expected).sort(), [...packages].sort(), 'Require four independent archive digests');
  const archives = readdirSync(directory).filter(name => name.endsWith('.tgz')).sort();
  assert.deepEqual(archives, packages.map(name => `motionswift-${name}-${version}.tgz`).sort());
  for (const name of packages) {
    const file = join(directory, `motionswift-${name}-${version}.tgz`);
    assert.equal(await fingerprint(file), expected[name], `SHA-512 mismatch for ${file}`);
    const manifest = JSON.parse(execFileSync('tar', ['-xOzf', file, 'package/package.json']));
    assert.equal(manifest.name, '@motionswift/' + name);
    assert.equal(manifest.version, version);
    assert.ok(!manifest.private);
    if (name === 'cli') {
      const pins = Object.fromEntries(platforms.map(platform => ['@motionswift/cli-' + platform, version]));
      assert.deepEqual(manifest.optionalDependencies, pins, 'Launcher must pin the three exact native versions');
    } else {
      const [, os, cpu] = name.split('-');
      assert.deepEqual(manifest.os, [os]);
      assert.deepEqual(manifest.cpu, [cpu]);
      if (os === 'linux') {
        assert.deepEqual(manifest.libc, ['glibc']);
        assert.match(manifest.motionswift.minimumGlibc, /^\d+(\.\d+)+$/);
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [operation, path, version] = process.argv.slice(2);
  if (operation === 'digest') console.log(await fingerprint(path));
  else if (operation === 'verify') await verify(path, version, JSON.parse(process.env.EXPECTED_DIGESTS));
  else throw new Error('Expected digest FILE or verify DIRECTORY VERSION');
}
