import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {packages, verify} from './npm-archives.mjs';

const registry = 'https://registry.npmjs.org';
const propagationWindow = 15 * 60_000;
const pollInterval = 10_000;

async function lookup(name, version) {
  const response = await fetch(`${registry}/@motionswift%2f${name}/${version}`, {signal: AbortSignal.timeout(15000)});
  if (response.status === 404) return null;
  if (response.status !== 200) throw new Error(`Registry returned HTTP ${response.status} for ${name}@${version}`);
  const metadata = await response.json();
  if (typeof metadata.dist?.integrity !== 'string') throw new Error(`Missing registry integrity for ${name}@${version}`);
  return metadata.dist.integrity;
}

export async function release(version, digests, publish, read = lookup, wait = delay, names = packages) {
  async function matches(name) {
    const integrity = await read(name, version);
    if (integrity === null) return false;
    if (integrity !== digests[name]) throw new Error(`@motionswift/${name}@${version} already exists with different bytes`);
    return true;
  }
  async function ensurePublished(name) {
    if (!await matches(name)) await publish(name);
  }
  async function confirm(pending) {
    for (let elapsed = 0; elapsed <= propagationWindow; elapsed += pollInterval) {
      const confirmed = await Promise.all(pending.map(matches));
      pending = pending.filter((_, index) => !confirmed[index]);
      if (pending.length === 0) return;
      if (elapsed < propagationWindow) await wait(pollInterval);
    }
    const missing = pending.map(name => `@motionswift/${name}@${version}`).join(', ');
    throw new Error(`Registry did not serve ${missing} within the propagation window`);
  }

  const [entryPoint, ...nativePackages] = names;
  for (const name of nativePackages) await ensurePublished(name);
  await confirm(nativePackages);
  await ensurePublished(entryPoint);
  await confirm([entryPoint]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, directory, version] = process.argv.slice(2);
  const digests = JSON.parse(process.env.EXPECTED_DIGESTS);
  await verify(directory, version, digests);
  // npm interprets "directory/archive.tgz" as a GitHub shorthand unless the path is absolute or dot-relative.
  const publish = name => execFileSync('npm', ['publish', resolve(directory, `motionswift-${name}-${version}.tgz`),
    '--access', 'public', '--ignore-scripts', '--registry', registry, ...(version.includes('-') ? ['--tag', 'next'] : []),
    ...(mode === 'dry-run' ? ['--dry-run', '--force'] : [])], {stdio: 'inherit'});
  if (mode === 'release') await release(version, digests, publish);
  else if (mode === 'dry-run') for (const name of packages) publish(name);
  else throw new Error('Expected dry-run or release');
}
