import assert from 'node:assert/strict';
import path from 'node:path';
import {expect} from '@playwright/test';
import {showcaseExamples} from '../../lib/editor/showcase.mjs';

export async function checkCrystalWasm(page,screenshots) {
  const card = page.locator('article').filter({has:page.getByRole('heading',{name:'Crystal Orbit',exact:true})});
  const canvas = card.getByLabel('Crystal Orbit 3D render');
  await canvas.scrollIntoViewIfNeeded();
  const frame = async () => Number(await canvas.getAttribute('data-frame') ?? -1);
  await expect.poll(frame,{timeout:15000}).toBeGreaterThanOrEqual(0);
  await expect(card.locator('figure').locator('video,button,input')).toHaveCount(0);
  const original = await canvas.evaluate(element => element.toDataURL());
  await expect.poll(() => canvas.evaluate(element => element.toDataURL())).not.toBe(original);
  await expect.poll(async () => parseFloat(await card.getByLabel('Live frame rate').innerText())).toBeGreaterThan(0);
  await expect.poll(frame).toBeGreaterThan(40);
  await card.screenshot({path:path.join(screenshots,'landing-crystal-orbit-wasm.png')});
  await expect.poll(frame).toBeGreaterThan(60);
  await expect.poll(frame,{timeout:10000}).toBeLessThan(60);
}

async function checkInstallGuide(page, url, screenshots) {
  const install = page.locator('#install');
  if (await install.getByText('Could not load the latest release.', {exact:true}).isVisible()) {
    await expect(install.getByRole('link', {name:'View release on GitHub'})).toHaveAttribute('href',
      'https://github.com/rxtech-lab/MotionSwift/releases/latest');
    return;
  }
  await expect(install.locator('pre')).toContainText('@motionswift/cli');
  await expect(install.locator('pre .hljs-attr').first()).toBeVisible();
  const cliVersion = JSON.parse(await install.locator('pre code').textContent()).devDependencies['@motionswift/cli'];
  await expect(install.locator('ol')).toContainText('@motionswift/cli@' + cliVersion);
  await install.getByRole('button',{name:'React (WASM)',exact:true}).click();
  await expect(install.locator('pre')).toContainText('MotionSwiftProvider files={files}');
  await expect(install.locator('pre .hljs-name').filter({hasText:/^MotionSwiftPlayer$/})).toBeVisible();
  const source = install.getByRole('link',{name:'MotionPreview.jsx'});
  await expect(source).toHaveAttribute('download','MotionPreview.jsx');
  const example = await page.request.get(new URL(await source.getAttribute('href'), url).href);
  assert.equal(example.status(), 200);
  assert.equal((await example.text()).trimEnd(), await install.locator('pre code').textContent());
  const archive = install.getByRole('link',{name:'Download WASM package'});
  const installCommand = install.locator('ol li').first().locator('code');
  const wasmVersion = (await installCommand.textContent()).match(/@motionswift\/wasm@(\d+\.\d+\.\d+|latest)$/)?.[1];
  assert.ok(wasmVersion);
  if (wasmVersion === 'latest') {
    await expect(archive).toHaveCount(0);
  } else {
    const download = `https://registry.npmjs.org/@motionswift/wasm/-/wasm-${wasmVersion}.tgz`;
    await expect(archive).toHaveAttribute('href', download);
    assert.ok((await page.request.get(download)).ok());
  }
  await install.evaluate(el=>el.scrollIntoView({behavior:'instant'}));
  await page.screenshot({path:path.join(screenshots,'install-web.png')});
  await install.getByRole('button',{name:'Swift',exact:true}).click();
  const picker = install.getByLabel('Swift example file');
  await expect(install.locator('ol')).toContainText('swift package add-dependency');
  await expect(install.locator('pre')).toContainText('.product(name: "MotionSwiftUI"');
  const swiftVersion = (await installCommand.textContent()).match(/--from (\d+\.\d+\.\d+)$/)?.[1];
  assert.ok(swiftVersion);
  await expect(install.locator('pre')).toContainText(`from: "${swiftVersion}"`);
  if (cliVersion !== 'latest') assert.equal(cliVersion, swiftVersion);
  if (wasmVersion !== 'latest') assert.equal(wasmVersion, swiftVersion);
  await expect(install.locator('pre .hljs-keyword').first()).toBeVisible();
  await picker.selectOption('Render.swift');
  await expect(install.locator('pre')).toContainText('player.render(frame: 60)');
  await picker.selectOption('VideoPreview.swift');
  await expect(install.locator('pre')).toContainText('MotionCompositionView');
  await install.evaluate(el=>el.scrollIntoView({behavior:'instant'}));
  await page.screenshot({path:path.join(screenshots,'install-swift.png')});
  await install.getByRole('button',{name:'Node',exact:true}).click();
  await expect(install.locator('ol')).toContainText('npm install');
  await expect(picker).toHaveCount(0);
}

export async function checkShowcase(page, url, screenshots) {
  const nav = page.getByRole('navigation',{name:'Primary'});
  const options = nav.getByLabel('More options');
  const menu = nav.getByText('Open Studio',{exact:true});
  const studio = nav.getByRole('link',{name:'Open Video Studio'});
  const app = nav.getByRole('link',{name:'Open App Studio'});
  const github = nav.getByRole('link',{name:'GitHub',exact:true});
  await expect(github).toHaveAttribute('href','https://github.com/rxtech-lab/MotionSwift');
  await expect(github).toHaveText('');
  await expect(menu).toBeVisible();
  await options.click();
  await expect(nav.getByRole('group',{name:'Language'}).getByRole('link',{name:'English'})).toHaveAttribute('aria-current','page');
  await menu.focus();
  await page.keyboard.press('Enter');
  await expect(studio).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(studio).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(url+'/video-studio');
  await expect(options).toBeVisible();
  await page.goto(url);
  await nav.getByRole('link',{name:'Install'}).click();
  await checkInstallGuide(page, url, screenshots);
  const featured = page.locator('#examples');
  const featuredCards = featured.getByRole('link').filter({has:page.getByRole('heading',{level:3})});
  await expect(featuredCards).toHaveCount(9);
  await checkCrystalWasm(page,screenshots);
  await featured.getByRole('link',{name:'Show more'}).click();
  await expect(page).toHaveURL(url+'/examples');
  const cards = page.getByRole('link',{name:/ in Studio$/});
  await expect(cards).toHaveCount(showcaseExamples.length);
  await page.screenshot({path:path.join(screenshots,'native-examples.png')});
  const preview = cards.first().locator('video');
  await cards.first().hover();
  await expect.poll(() => preview.evaluate(video => video.currentTime)).toBeGreaterThan(0);
  await page.goto(url);
  const showcase = page.getByRole('heading',{name:'MotionSwift Showcase',exact:true}).locator('xpath=ancestor::section');
  const releaseLink = showcase.getByRole('link');
  const [platform, tag] = (await showcase.locator('p').first().innerText()).split(' · ');
  const releases = 'https://github.com/rxtech-lab/MotionSwift/releases/';
  assert.equal(platform, 'macOS');
  if (tag) {
    assert.match(tag, /^v\d+\.\d+\.\d+$/);
    const href = await releaseLink.getAttribute('href');
    assert.ok([tag, tag.slice(1)].some(releaseTag =>
      href === releases + `download/${releaseTag}/MotionSwift-Showcase-${releaseTag}-macOS-arm64.dmg`));
  } else {
    await expect(releaseLink).toHaveText('View release on GitHub');
    await expect(releaseLink).toHaveAttribute('href', releases + 'latest');
  }
  await showcase.screenshot({path:path.join(screenshots,'showcase-app.png')});
  for (const item of showcaseExamples) {
    await page.goto(url+'/examples');
    const link = page.getByRole('link',{name:'Edit '+item.title+' in Studio',exact:true});
    await link.click();
    await expect(page.locator('.ms-showcase-viewport')).toHaveAttribute('data-frame',String(item.previewFrame));
    await expect(page.getByRole('button',{name:'Rename project'})).toContainText(item.title);
    await expect(page.locator('[data-save]')).toHaveAttribute('data-save','saved');
    await expect(nav).toHaveCount(0);
    await expect(page.getByRole('link',{name:'Back to gallery'})).toBeVisible();
    assert.doesNotMatch(new URL(page.url()).pathname, /\/new$/);
    if (item.id === 'BackgroundAurora') {
      const canvas = page.locator('.ms-showcase-frame');
      await canvas.getByText('AURORA',{exact:true}).dblclick();
      const inline = page.getByRole('textbox',{name:'Edit text on canvas'});
      await expect(inline).toBeFocused();
      await inline.fill('Northern Sky');
      await inline.press('Tab');
      await expect(page.locator('.ms-showcase-frame')).toContainText('Northern Sky');
      await page.getByLabel('Playhead').fill('75');
      await expect(page.locator('.ms-showcase-viewport')).toHaveAttribute('data-frame','75');
      await expect(page.locator('[data-save]')).toHaveAttribute('data-save','saved');
      const savedURL = page.url();
      await page.reload();
      await expect(page.locator('.ms-showcase-frame')).toContainText('Northern Sky');
      await page.screenshot({path:path.join(screenshots,'editable-showcase.png')});
      await page.goto(url+'/examples');
      await link.click();
      await expect(page.locator('.ms-showcase-frame')).toContainText('AURORA');
      assert.notEqual(page.url(), savedURL);
    }
  }
  const desktop = page.viewportSize();
  await page.setViewportSize({width:390,height:844});
  await page.goto(url+'/#install');
  await expect(github).toBeVisible();
  await menu.click();
  await expect(app).toBeVisible();
  await app.click();
  await expect(page).toHaveURL(url+'/app-studio');
  await page.goto(url+'/#install');
  await nav.getByRole('link',{name:'Install'}).click();
  const install = page.locator('#install');
  const swift = install.getByRole('button',{name:'Swift',exact:true});
  if (await swift.isVisible()) {
    await swift.click();
    await expect(install.getByLabel('Swift example file')).toBeVisible();
  }
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await install.evaluate(el=>el.scrollIntoView({behavior:'instant'}));
  await page.screenshot({path:path.join(screenshots,'install-phone.png')});
  await page.setViewportSize(desktop);
  await page.goto(url);
  console.log('Verified installation controls, all native showcase editor links, saved text edits, and independent copies');
}
