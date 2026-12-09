import {siteMessages} from '../lib/i18n/site.mjs';
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {setTimeout as pause} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';
import {createClient} from '@libsql/client';
import {checkShowcase} from './editor-checks/showcase.mjs';
import {fixture,mainFixture,pullInfo,repo,sha} from './fixtures.mjs';
import {githubRecapExample,showcaseEditorPath,videoExamples} from '../lib/examples.mjs';
import {marketingMessages} from '../lib/i18n/marketing.mjs';
import {recapMessages} from '../lib/i18n/recap.mjs';
import {locales,localizedPath} from '../lib/i18n/routing.mjs';

const cwd = fileURLToPath(new URL('../',import.meta.url));
const temp = mkdtempSync(path.join(os.tmpdir(),'ms-browser-'));
const screenshots = process.env.BENCHMARK_SCREENSHOTS || path.join(cwd,'test-results');
mkdirSync(screenshots,{recursive:true});
let pull = pullInfo();
const pullPath = '/repos/' + repo + '/pulls';
const github = createServer((req,res) => {
  let data;
  if (req.url === pullPath + '/27') {
    data = {number:pull.number,title:pull.title,head:{sha:pull.headSha}};
  } else if (req.url === pullPath + '?state=all&per_page=100&page=1') {
    data = [
      {number:27,state:'closed',head:{ref:'feat/live-preview',repo:{full_name:repo}}},
      {number:24,head:{ref:'feat/intel-preview',label:'contributor:feat/intel-preview',repo:{full_name:'contributor/MotionSwift'}}},
    ];
  } else {res.writeHead(404).end();return;}
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify(data));
});
async function listen(server) {
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return server.address().port;
}
const githubPort = await listen(github);
const socket = createServer();
const port = await listen(socket);
await new Promise(done => socket.close(done));
const url = 'http://127.0.0.1:' + port;
const token = randomBytes(32).toString('hex');
const env = {...process.env, TURSO_DATABASE_URL:'file:' + path.join(temp,'history.db'), TURSO_AUTH_TOKEN:'',
  BENCHMARK_REPOSITORY:repo, BENCHMARK_UPLOAD_TOKEN:token, BENCHMARK_SITE_URL:url, BENCHMARK_GITHUB_API:'http://127.0.0.1:' + githubPort};
execFileSync(process.execPath,['scripts/migrate.mjs'],{cwd,env});
const db = createClient({url:env.TURSO_DATABASE_URL});
const child = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{cwd,env,stdio:['ignore','pipe','pipe']});
let logs = '';
child.stdout.on('data',b => {logs += b;});
child.stderr.on('data',b => {logs += b;});
const count = async () => (await db.execute('SELECT count(*) AS n FROM attempts')).rows[0].n;
const queries = () => logs.split('benchmark.summary.query').length - 1;
const post = (route,payload,bearer=token) => fetch(url + route,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer ' + bearer},body:JSON.stringify(payload)});
let browser;
try {
  for (let tries=0; ; tries++) {
    try {if ((await fetch(url)).ok) break;} catch {}
    if (tries === 120 || child.exitCode !== null) throw Error('Next server failed to start');
    await pause(200);
  }
  const summary = async () => (await fetch(url + '/benchmarks')).text();
  const initialQueries = queries();
  assert.match(await summary(),/Waiting for the first main report/);
  assert.match(await summary(),/Waiting for the first main report/);
  assert.equal(queries() - initialQueries,1,'two visits should issue one summary query');
  let resp=await fetch(url + '/runs/8103-2');
  assert.match(resp.headers.get('cache-control'),/no-store/);
  assert.match(await resp.text(),/Report not found/);
  assert.equal((await post('/api/reports',fixture(),'invalid')).status,401);
  assert.equal((await post('/api/reports',{version:2})).status,400);
  assert.equal(await count(),0);
  assert.equal((await post('/api/reports',mainFixture())).status,201);
  const report=fixture(), failed=fixture({id:8101,attempt:1,head:'e',title:'Cache preview frames',outcome:'failure'});
  failed.hasArtifact=false;failed.suites=failed.suites.map(s=>({id:s.id,outcome:'unavailable',reason:'No report artifact',measurements:[]}));
  for (const r of [report,fixture({attempt:1,time:8.2,outcome:'failure'}),failed,fixture({id:8098,number:8098,tested:'9',pr:24,cpu:'Intel Core i7',title:'Measure Intel preview rendering'})]) {
    assert.equal((await post('/api/reports',r)).status,201);
  }
  const replay=await post('/api/reports',report);
  assert.equal(replay.status,200);assert.equal((await replay.json()).url,url + '/runs/8103-2');
  assert.equal((await post('/api/reports',{...report,title:'conflict'})).status,409);assert.equal(await count(),5);
  assert.equal((await (await post('/api/pulls',pull)).json()).winner.id,'8103-2');
  resp=await fetch(url + '/runs/8103-2');
  assert.equal(resp.status,200);assert.match(await resp.text(),/2 seconds faster/);
  assert.match(await summary(),/Reuse decoded frames/);
  assert.equal(queries() - initialQueries,2,'the next summary visit should refresh after a commit');
  console.log('HTTP, immutable replay, current-head winner, exact-run freshness and query-log cache checks passed');

  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined,
    args:process.platform === 'linux' ? ['--enable-unsafe-swiftshader'] : []});
  const noJS = await browser.newContext({javaScriptEnabled:false});
  const staticPage = await noJS.newPage();
  for (const [locale, title, gallery, benchmarks] of [
    ['zh-CN','原生速度。','你的工作室','性能基准'],
    ['zh-TW','原生速度。','你的工作室','效能基準'],
    ['ja','ネイティブの速さで。','あなたのスタジオ','ベンチマーク'],
  ]) {
    const path = '/' + locale;
    const response = await staticPage.goto(url + path);
    assert.equal(response.status(),200);
    assert.match(response.headers()['cache-control'] ?? '', /\bs-maxage=[1-9]\d*/);
    assert.equal(await staticPage.locator('html').getAttribute('lang'),locale);
    await expect(staticPage.getByRole('heading',{level:1})).toContainText(title);
    const hero = staticPage.locator('main > section').first();
    await expect(hero.getByRole('img',{name:marketingMessages(locale).heroAnimation})).toHaveAttribute('width','1280');
    await expect(hero.locator('noscript p')).toContainText(title);
    const canonical = await staticPage.locator('link[rel="canonical"]').getAttribute('href');
    assert.equal(new URL(canonical).pathname,path);
    for (const alt of ['en','zh-CN','zh-TW','ja','x-default']) {
      const alternate = await staticPage.locator('link[rel="alternate"][hreflang="'+alt+'"]').getAttribute('href');
      assert.equal(new URL(alternate).pathname,alt==='en' || alt==='x-default' ? '/' : '/'+alt);
    }
    const galleryResponse = await staticPage.goto(url + path + '/examples');
    assert.match(galleryResponse.headers()['cache-control'] ?? '', /\bs-maxage=[1-9]\d*/);
    await expect(staticPage.getByRole('heading',{level:1})).toHaveText(siteMessages(locale).examples);
    await staticPage.goto(url + path + '/video-studio');
    await expect(staticPage.getByRole('heading',{level:1})).toHaveText(gallery);
    await staticPage.goto(url + path + '/benchmarks');
    await expect(staticPage.getByRole('heading',{level:1})).toHaveText(benchmarks);
    assert.ok(await staticPage.locator('a[href="'+path+'/pr/27"]').count());
  }
  assert.equal((await fetch(url + '/es')).status,404);
  const sitemapResponse = await fetch(url + '/sitemap.xml');
  assert.equal(sitemapResponse.status,200);
  const sitemap = await sitemapResponse.text();
  assert.match(sitemap,/hreflang="ja"/);
  assert.match(sitemap,/hreflang="x-default"/);
  const sitemapPaths = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), ([,href]) => new URL(href).pathname);
  assert.equal(new Set(sitemapPaths).size,sitemapPaths.length);
  assert.ok(sitemapPaths.every(path => !path.includes('/editor/')));
  for (const locale of locales) {
    const galleryPath = localizedPath(locale,'/examples');
    assert.ok(sitemapPaths.includes(galleryPath));
    await staticPage.goto(url + galleryPath);
    for (const path of [githubRecapExample.href, ...videoExamples.map(item => item.detailPath)]) {
      const localized = localizedPath(locale,path);
      assert.ok(sitemapPaths.includes(localized),localized);
      await expect(staticPage.locator(`a[href="${localized}"]`)).toHaveCount(1);
    }

    const recapPath = localizedPath(locale,githubRecapExample.href);
    assert.equal((await staticPage.goto(url + recapPath)).status(),200);
    await expect(staticPage.getByText(recapMessages(locale).metaDescription,{exact:true})).toBeVisible();
    assert.equal(new URL(await staticPage.locator('link[rel="canonical"]').getAttribute('href')).pathname,recapPath);
  }
  const videoExample = videoExamples[0];
  assert.equal((await staticPage.goto(url + videoExample.detailPath)).status(),200);
  await expect(staticPage.getByRole('heading',{level:1})).toHaveText(videoExample.title);
  await expect(staticPage.getByRole('link',{name:`Edit ${videoExample.title} in Studio`})).toHaveAttribute('href',showcaseEditorPath(videoExample.id));
  const missingExample = await fetch(url + '/examples/missing-video-example');
  assert.ok(missingExample.status === 404 || /<meta name="robots" content="noindex"/.test(await missingExample.text()));
  console.log('All locales serve crawlable HTML with their own paths, language metadata and sitemap entries');

  await staticPage.goto(url + '/pr/27');
  assert.equal(await staticPage.getByRole('heading',{level:1}).innerText(),report.title);
  await staticPage.getByText('Render 150 frames',{exact:true}).first().waitFor({state:'visible'});
  assert.equal(await staticPage.getByRole('table').count(),1);
  assert.equal(await staticPage.getByRole('navigation',{name:'Suites'}).getByRole('link').count(),5);
  await staticPage.getByRole('navigation',{name:'Suites'}).getByRole('link',{name:/^Sustained/}).click();
  assert.match(await staticPage.locator('.workload-row').first().innerText(),/Longest playback stall[\s\S]*2 ms/);
  assert.match(await staticPage.locator('body').innerText(),/ddddddd/);
  assert.deepEqual(await staticPage.locator('meta[property="og:image"]').getAttribute('content'),url + '/runs/8103-2/preview.png');
  console.log('PR commit, table and preview metadata visible with JavaScript disabled');
  const png = Buffer.from(await (await fetch(url + '/runs/8103-2/preview.png')).arrayBuffer());
  assert.equal(png.toString('ascii',1,4),'PNG');
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1200,630]);
  pull=pullInfo('f');
  await staticPage.reload();
  assert.match(await staticPage.locator('body').innerText(),/Waiting for a report for fffffff/);
  pull=pullInfo();
  await staticPage.goto(url + '/runs/8101-1');
  assert.match(await staticPage.locator('body').innerText(),/Unavailable · No artifact/);
  const runSections = staticPage.getByRole('navigation',{name:'Run sections'});
  assert.deepEqual(await runSections.getByRole('link').allTextContents(),['Overview','Details','Timings','History']);
  for (const section of await runSections.getByRole('link').all()) {
    const anchor = await section.getAttribute('href');
    assert.equal(await staticPage.locator(anchor).count(),1);
    await section.click();
    assert.equal(new URL(staticPage.url()).hash,anchor);
  }
  await noJS.close();

  const desktop=await browser.newContext({viewport:{width:1320,height:920},colorScheme:'light',permissions:['clipboard-read','clipboard-write']});
  const page=await desktop.newPage();
  await page.goto(url);
  const nav=page.getByRole('navigation',{name:'Primary'});
  const options=nav.getByLabel('More options');
  const icon=await page.locator('link[rel="icon"]').getAttribute('href');
  assert.equal(await nav.locator('img').getAttribute('src'),icon);
  assert.equal(await nav.locator('img').evaluate(img=>img.naturalWidth),96);
  await options.press('Enter');
  await nav.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(nav.getByRole('button',{name:'Switch to light mode'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(options).toBeFocused();
  await expect(nav.getByRole('button',{name:'Switch to light mode'})).toBeHidden();
  const hero=page.locator('main > section').first();
  const heroCanvas=hero.locator('canvas');
  const frame=async()=>Number(await heroCanvas.getAttribute('data-frame') ?? -1);
  const pixel=canvas=>canvas.evaluate(node=>Array.from(node.getContext('2d').getImageData(0,0,1,1).data));
  const fps=hero.getByLabel('Live frame rate');
  await expect(hero.locator('video')).toHaveCount(0);
  await expect.poll(frame).toBeGreaterThan(5);
  await expect.poll(()=>pixel(heroCanvas)).toEqual([14,21,38,255]);
  await expect.poll(async()=>parseFloat(await fps.innerText())).toBeGreaterThan(0);
  await hero.getByRole('button',{name:'Pause animation'}).click();
  await expect(fps).toHaveText('— fps');
  const pausedFrame=await frame();
  await pause(150);
  assert.equal(await frame(),pausedFrame);
  await hero.getByRole('button',{name:'Play animation'}).click();
  await expect.poll(frame).toBeGreaterThan(pausedFrame);
  await expect.poll(async()=>parseFloat(await fps.innerText())).toBeGreaterThan(0);
  await page.mouse.move(0,0);
  await page.screenshot({path:path.join(screenshots,'landing.png')});

  await page.route('**/renderer.wasm',route=>route.abort());
  await page.reload();
  await expect(hero.getByText('The animation could not render.',{exact:true})).toBeVisible();
  await page.unroute('**/renderer.wasm');
  await hero.getByRole('button',{name:'Retry animation'}).click();
  await expect.poll(frame).toBeGreaterThan(5);

  const reduced=await browser.newContext({viewport:{width:390,height:844},colorScheme:'light',reducedMotion:'reduce'});
  const still=await reduced.newPage();
  await still.goto(url + '/ja');
  const stillHero=still.locator('main > section').first();
  const japanese=marketingMessages('ja');
  const stillCanvas=stillHero.getByRole('img',{name:japanese.heroAnimation});
  await expect(stillCanvas).toHaveAttribute('data-frame','0');
  assert.deepEqual(await pixel(stillCanvas),[245,240,228,255]);
  await expect(stillHero.getByRole('button',{name:japanese.pause})).toBeHidden();
  await expect(stillHero.getByLabel(japanese.heroFrameRate)).toBeHidden();
  await reduced.close();
  console.log('Landing canvas, live frame rate, pause and resume, WASM retry, and reduced motion passed');

  await checkShowcase(page,url,screenshots);
  await nav.getByRole('link',{name:'Benchmarks'}).click();
  await options.click();
  await expect(nav.getByRole('button',{name:'Switch to light mode'})).toBeVisible();
  await options.click();
  await expect(nav.getByRole('link',{name:'GitHub',exact:true})).toBeVisible();
  await page.screenshot({path:path.join(screenshots,'benchmarks.png')});
  await page.getByRole('link',{name:report.title}).click();
  assert.equal(await nav.getByRole('link',{name:'Install'}).getAttribute('href'),'/#install');
  await page.screenshot({path:path.join(screenshots,'run-navigation.png')});
  await page.getByRole('link',{name:'Compare runs'}).click();
  const link=url + '/compare?baseline=8100-1&candidate=8103-2';
  await expect(page).toHaveURL(link);
  await expect(page.locator('.chart-row').first()).toBeVisible();
  await page.getByRole('button',{name:'Copy comparison link'}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),link);
  assert.equal(await page.getByRole('status').innerText(),'Comparison link copied');
  await page.getByRole('link',{name:'Make reference'}).click();
  await page.waitForURL(url + '/compare?baseline=8103-2&candidate=8100-1');
  assert.match(await page.locator('table').first().innerText(),/2 seconds slower \(25%\)/);
  await page.getByRole('button',{name:'Add or remove runs'}).click();
  const pickerDialog = page.getByRole('dialog');
  await pickerDialog.getByRole('combobox',{name:'Branch'}).selectOption('contributor:feat/intel-preview');
  await expect(pickerDialog.getByRole('checkbox')).toHaveCount(1);
  await pickerDialog.getByLabel(/Measure Intel preview rendering/).check();
  await page.getByRole('button',{name:'Compare selected runs'}).click();
  await page.waitForURL(url + '/compare?run=8103-2&run=8100-1&run=8098-2');
  assert.equal(await page.locator('.run-strip li').count(),3);
  assert.match(await page.locator('table').first().innerText(),/Different machine classes/);

  await page.goto(url + '/compare?run=8100-1');
  const inlinePicker = page.locator('.picker-inline');
  const pullFilter = inlinePicker.getByRole('combobox',{name:'Pull request'});
  const branchFilter = inlinePicker.getByRole('combobox',{name:'Branch'});
  const runChoices = inlinePicker.getByRole('checkbox');
  await pullFilter.selectOption('27');
  await expect(runChoices).toHaveCount(3);
  await inlinePicker.getByRole('checkbox',{name:/#8103\.2/}).check();
  await branchFilter.selectOption('main');
  await expect(inlinePicker.getByText('No runs match these filters.')).toBeVisible();
  await pullFilter.selectOption('');
  await expect(runChoices).toHaveCount(1);
  await expect(runChoices.first()).toBeChecked();
  await branchFilter.selectOption('feat/live-preview');
  await expect(runChoices).toHaveCount(3);
  await inlinePicker.getByRole('searchbox',{name:'Search runs'}).fill('cache');
  await expect(runChoices).toHaveCount(1);
  await expect(inlinePicker.getByRole('checkbox',{name:/Cache preview frames/})).toBeVisible();
  await expect(inlinePicker.getByText('2 of 6 selected')).toBeVisible();
  await inlinePicker.getByRole('button',{name:'Compare selected runs'}).click();
  await expect(page).toHaveURL(link);

  await page.goto(link);
  await page.getByRole('link',{name:'Render 150 frames',exact:true}).click();
  assert.match(await page.locator('body').innerText(),/Samples · 7.9 s · 8 s · 8.1 s/);
  await page.goto(link);
  await page.screenshot({path:path.join(screenshots,'comparison.png')});
  const og=await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal((await fetch(og)).headers.get('content-type'),'image/png');

  await page.goto(url + '/pr/27?suite=sustained#suite-timings');
  await options.click();
  await nav.getByRole('group',{name:'Language'}).getByRole('link',{name:'日本語'}).click();
  await expect(page).toHaveURL(url + '/ja/pr/27?suite=sustained#suite-timings');
  await expect(page.locator('html')).toHaveAttribute('lang','ja');
  await expect(page.getByRole('navigation',{name:'テストスイート'}).getByRole('link',{name:/^持続負荷/})).toHaveAttribute('aria-current','page');
  console.log('Switching languages preserves the open report, suite query, and anchor');

  const touch=await browser.newContext({hasTouch:true,viewport:{width:390,height:844}});
  const tablet=await touch.newPage();await tablet.goto(link);
  assert.equal(await tablet.locator('.run-strip li').count(),2);
  assert.equal(await tablet.getByRole('table').count(),1);
  assert.equal(await tablet.locator('.workload-row').count(),1);
  await tablet.getByRole('navigation',{name:'Suites'}).getByRole('link',{name:/^Sustained/}).tap();
  await tablet.waitForURL(/suite=sustained/);
  assert.match(await tablet.locator('.workload-row').first().innerText(),/0 ms[\s\S]*2 ms slower/);
  await tablet.setViewportSize({width:1000,height:800});
  assert.equal(await tablet.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
  await tablet.screenshot({path:path.join(screenshots,'comparison-phone.png'),fullPage:true});
  await tablet.goto(url+'/editor/new?example=BackgroundAurora');
  const title=tablet.locator('.ms-showcase-frame').getByText('AURORA',{exact:true});
  await title.tap();await title.tap();
  const inline=tablet.getByRole('textbox',{name:'Edit text on canvas'});
  await expect(inline).toBeFocused();
  await inline.fill('Aurora on touch');await inline.press('Enter');
  await expect(tablet.locator('.ms-showcase-frame')).toContainText('Aurora on touch');
  console.log('No-JavaScript PR, previews, site icon, persistent theme, timing detail, multi-run and shared comparisons, suite tabs, touch and phone checks passed');
} catch (error) {console.error(logs, 'Server exit', child.exitCode, child.signalCode);throw error;}
finally {
  if (browser) await browser.close();
  if (child.exitCode === null) {const stopped=once(child,'exit');child.kill('SIGTERM');await stopped;}
  github.close();db.close();rmSync(temp,{recursive:true,force:true});
}
