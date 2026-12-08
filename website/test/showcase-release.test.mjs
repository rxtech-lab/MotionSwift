import assert from 'node:assert/strict';
import {test} from 'node:test';
import {showcaseRelease} from '../lib/showcase-release.mjs';

const dmg = 'https://github.com/rxtech-lab/MotionSwift/releases/download/v9.8.7/MotionSwift-Showcase-v9.8.7-macOS-arm64.dmg';
const feed = `<rss xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle" version="2.0"><channel><item>
  <sparkle:version>123456</sparkle:version>
  <sparkle:shortVersionString>9.8.7</sparkle:shortVersionString>
  <enclosure length="1000" url="${dmg}" type="application/octet-stream"/>
</item></channel></rss>`;

test('the Showcase appcast supplies the marketing version and exact DMG URL', async ({mock}) => {
  const fetch = mock.method(globalThis, 'fetch', async () => new Response(feed));

  assert.deepEqual(await showcaseRelease(), {version:'9.8.7', dmg});
  const [endpoint] = fetch.mock.calls[0].arguments;
  assert.equal(endpoint, 'https://update.motion.rxfilm.app/appcast.xml');
});

test('an appcast without a DMG leaves release data unavailable', async ({mock}) => {
  mock.method(globalThis, 'fetch', async () => new Response(feed.replace(dmg, dmg + '.sha256')));
  assert.equal(await showcaseRelease(), null);
});

test('an appcast HTTP error leaves release data unavailable', async ({mock}) => {
  mock.method(globalThis, 'fetch', async () => new Response(null, {status:503}));
  assert.equal(await showcaseRelease(), null);
});
