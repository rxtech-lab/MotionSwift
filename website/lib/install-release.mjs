import {repository} from '../components/landing/data.js';

const releaseAPI = `https://api.github.com/repos/${repository}/releases/latest`;
const registry = 'https://registry.npmjs.org/@motionswift';

async function readJSON(url, headers) {
  try {
    const response = await fetch(url, {headers, cache: 'no-store', signal: AbortSignal.timeout(4000)});
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function installRelease() {
  const token = process.env.GITHUB_READ_TOKEN;
  const release = await readJSON(releaseAPI, {
    Accept: 'application/vnd.github+json',
    ...(token && {Authorization: 'Bearer ' + token}),
  });
  const tag = release?.tag_name;
  const version = typeof tag === 'string' && tag.match(/^v?(\d+\.\d+\.\d+)$/)?.[1];
  if (!version) return null;

  // The npm publishing jobs can finish after GitHub publishes the release.
  const [cli, wasm] = await Promise.all([
    readJSON(`${registry}/cli/${version}`),
    readJSON(`${registry}/wasm/${version}`),
  ]);
  const wasmPublished = wasm?.version === version;
  return {
    version,
    cliVersion: cli?.version === version ? version : 'latest',
    wasmVersion: wasmPublished ? version : 'latest',
    wasmDownload: wasmPublished ? `${registry}/wasm/-/wasm-${version}.tgz` : null,
  };
}
