import assert from 'node:assert/strict';
import {test} from 'node:test';

test('analytics reports each navigation with safe URLs, including localized private pages', async t => {
  const key = 'NEXT_PUBLIC_GA_MEASUREMENT_ID';
  const configuredId = process.env[key];
  process.env[key] = 'G-TEST012345';
  globalThis.window = {location: new URL('http://localhost:3000/ja/apps/shared/share-token?code=auth-code#section')};
  const scripts = [];
  globalThis.document = {
    referrer: 'http://localhost:3000/editor/video-id?example=private-example',
    createElement: tag => ({tag}),
    head: {append: script => scripts.push({script, queued: window.dataLayer.length})},
  };
  t.after(() => {
    if (configuredId === undefined) delete process.env[key];
    else process.env[key] = configuredId;
    delete globalThis.window;
    delete globalThis.document;
  });

  const {trackEvent, trackPageView} = await import('../lib/analytics.mjs');
  trackPageView(window.location.pathname);
  trackPageView(window.location.pathname);
  trackEvent('command_copy');
  window.location = new URL('http://localhost:3000/ja/compare?base=report-id');
  trackPageView(window.location.pathname);
  trackPageView(window.location.pathname, {restored: true});
  window.location = new URL('http://localhost:3000/ja/editor/new?example=Pulse');
  trackPageView(window.location.pathname);
  window.location = new URL('http://localhost:3000/ja/editor/saved-project-id');
  trackPageView(window.location.pathname);
  trackEvent('video_export_complete', {video_format: 'mp4'});

  const commands = window.dataLayer.map(entry => [...entry]);
  const [, id, config] = commands.find(([action]) => action === 'config');
  assert.equal(id, 'G-TEST012345');
  assert.equal(config.send_page_view, false);
  assert.equal(config.debug_mode, true);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].script.src, 'https://www.googletagmanager.com/gtag/js?id=G-TEST012345');
  assert.deepEqual(commands.slice(0, scripts[0].queued).map(([action]) => action), ['set', 'js', 'config', 'event']);
  const events = commands.filter(([action]) => action === 'event');
  assert.deepEqual(events.map(([, name]) => name), [
    'page_view', 'command_copy', 'page_view', 'page_view', 'page_view', 'video_export_complete',
  ]);
  assert.equal(events[0][2].page_location, 'http://localhost:3000/ja/apps/shared');
  assert.equal(events[0][2].page_referrer, 'http://localhost:3000/editor/project');
  assert.equal(events[2][2].page_location, 'http://localhost:3000/ja/compare');
  assert.equal(events[2][2].page_referrer, 'http://localhost:3000/ja/apps/shared');
  assert.equal(events[4][2].page_location, 'http://localhost:3000/ja/editor/project');
  assert.equal(events[5][2].video_format, 'mp4');
  assert.doesNotMatch(JSON.stringify(commands), /share-token|auth-code|section|video-id|private-example|report-id|saved-project-id/);
});
