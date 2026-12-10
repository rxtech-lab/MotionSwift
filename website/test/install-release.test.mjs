import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installRelease} from '../lib/install-release.mjs';

const github = 'https://api.github.com/repos/rxtech-lab/MotionSwift/releases/latest';
const registry = 'https://registry.npmjs.org/@motionswift';

test('install versions follow the GitHub tag as npm packages become available', async ({mock}) => {
  let tag = 'v9.8.7';
  const published = new Set([`${registry}/cli/9.8.7`, `${registry}/wasm/9.8.7`, `${registry}/cli/9.8.8`]);
  mock.method(globalThis, 'fetch', async url => {
    if (url === github) return Response.json({tag_name: tag});
    if (published.has(url)) return Response.json({version: url.split('/').at(-1)});
    return new Response(null, {status: 404});
  });

  assert.deepEqual(await installRelease(), {
    version: '9.8.7', cliVersion: '9.8.7', wasmVersion: '9.8.7', wasmDownload: `${registry}/wasm/-/wasm-9.8.7.tgz`,
  });
  tag = 'v9.8.8';
  assert.deepEqual(await installRelease(), {
    version: '9.8.8', cliVersion: '9.8.8', wasmVersion: 'latest', wasmDownload: null,
  });
  published.add(`${registry}/wasm/9.8.8`);
  assert.deepEqual(await installRelease(), {
    version: '9.8.8', cliVersion: '9.8.8', wasmVersion: '9.8.8', wasmDownload: `${registry}/wasm/-/wasm-9.8.8.tgz`,
  });
});

test('GitHub errors and invalid release tags leave versions unavailable', async ({mock}) => {
  const fetch = mock.method(globalThis, 'fetch', async () => new Response(null, {status: 503}));
  assert.equal(await installRelease(), null);
  fetch.mock.mockImplementation(async () => Response.json({tag_name: 'main'}));
  assert.equal(await installRelease(), null);
  assert.equal(fetch.mock.callCount(), 2);
});
