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

const cwd = fileURLToPath(new URL('../',import.meta.url));
const temp = mkdtempSync(path.join(os.tmpdir(),'ms-browser-'));
const screenshots = process.env.BENCHMARK_SCREENSHOTS || path.join(cwd,'test-results');
mkdirSync(screenshots,{recursive:true});
let pull = pullInfo();
const github = createServer((req,res) => {
  if (req.url !== '/repos/' + repo + '/pulls/27') {res.writeHead(404).end();return;}
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({number:pull.number,title:pull.title,head:{sha:pull.headSha}}));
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

  browser = await chromium.launch(process.env.BROWSER_CHANNEL ? {channel:process.env.BROWSER_CHANNEL} : {});
  const noJS = await browser.newContext({javaScriptEnabled:false});
  const staticPage = await noJS.newPage();
  await staticPage.goto(url + '/pr/27');
  assert.equal(await staticPage.getByRole('heading',{level:1}).innerText(),report.title);
  await staticPage.getByText('Render 150 frames',{exact:true}).first().waitFor({state:'visible'});
  assert.ok(await staticPage.getByRole('table').count() >= 4);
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
  const icon=await page.locator('link[rel="icon"]').getAttribute('href');
  assert.equal(await nav.locator('img').getAttribute('src'),icon);
  assert.equal(await nav.locator('img').evaluate(img=>img.naturalWidth),96);
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  // The hero keeps moving past its original 180-frame endpoint.
  await page.waitForFunction(()=>Number(document.querySelector('figcaption')?.innerText.match(/frame (\d+)/)?.[1]) > 180);
  await page.getByRole('button',{name:'Pause animation'}).click();
  await page.getByRole('button',{name:'Switch to light mode'}).waitFor();
  await page.mouse.move(0,0);
  await page.screenshot({path:path.join(screenshots,'landing.png')});
  await checkShowcase(page,url,screenshots);
  await nav.getByRole('link',{name:'Benchmarks'}).click();
  await page.getByRole('button',{name:'Switch to light mode'}).waitFor();
  assert.deepEqual(await nav.getByRole('link').allTextContents(),['MotionSwift','Benchmarks','Install','Examples','GitHub','Open in Studio']);
  await page.screenshot({path:path.join(screenshots,'benchmarks.png')});
  await page.getByRole('link',{name:report.title}).click();
  assert.equal(await nav.getByRole('link',{name:'Install'}).getAttribute('href'),'/#install');
  await page.screenshot({path:path.join(screenshots,'run-navigation.png')});
  await page.getByRole('link',{name:'Compare runs'}).click();
  const link=url + '/compare?baseline=8100-1&candidate=8103-2';
  assert.equal(page.url(),link);
  const sep=page.getByRole('separator',{name:'Report divider'});
  await sep.focus();await sep.press('ArrowRight');assert.equal(await sep.getAttribute('aria-valuenow'),'52');
  const box=await sep.boundingBox();await page.mouse.move(box.x + 10,box.y + 30);await page.mouse.down();
  await page.mouse.move(box.x + 120,box.y + 30);await page.mouse.up();
  assert.ok(Number(await sep.getAttribute('aria-valuenow')) > 55);
  await sep.press('Home');assert.equal(await sep.getAttribute('aria-valuenow'),'26');
  await page.getByRole('button',{name:'Copy comparison link'}).click();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),link);
  assert.equal(await page.getByRole('status').innerText(),'Comparison link copied');
  await page.getByRole('link',{name:'Swap runs'}).click();
  assert.match(await page.locator('table').first().innerText(),/2 seconds slower \(25%\)/);
  await page.getByLabel('Candidate run').selectOption('8098-2');
  await page.getByRole('button',{name:'Compare',exact:true}).click();
  assert.match(await page.locator('table').first().innerText(),/Different machine classes/);
  await page.goto(link);
  await page.getByRole('link',{name:'Render 150 frames',exact:true}).click();
  assert.match(await page.locator('body').innerText(),/Samples · 7.9 s · 8 s · 8.1 s/);
  await page.goto(link);
  await page.screenshot({path:path.join(screenshots,'comparison.png')});
  const og=await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal((await fetch(og)).headers.get('content-type'),'image/png');

  const touch=await browser.newContext({hasTouch:true,viewport:{width:1000,height:800}});
  const tablet=await touch.newPage();await tablet.goto(link);
  const divider=tablet.getByRole('separator');
  const b=await divider.boundingBox(), cdp=await touch.newCDPSession(tablet);
  const point={x:b.x + 10,y:b.y + 24};
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...point,x:point.x - 100}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.ok(Number(await divider.getAttribute('aria-valuenow')) < 45);
  await tablet.setViewportSize({width:390,height:844});
  await tablet.goto(link);
  assert.equal(await tablet.getByLabel('Baseline run').inputValue(),'8100-1');
  assert.equal(await tablet.getByLabel('Candidate run').inputValue(),'8103-2');
  assert.equal(await divider.isVisible(),false);
  assert.equal(await tablet.getByRole('table').count(),1);
  assert.equal(await tablet.locator('.workload-row').count(),5);
  assert.match(await tablet.locator('.workload-row').nth(1).innerText(),/0 ms[\s\S]*2 ms slower/);
  assert.equal(await tablet.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
  await tablet.screenshot({path:path.join(screenshots,'comparison-phone.png'),fullPage:true});
  await tablet.goto(url+'/editor/new?example=BackgroundAurora');
  const title=tablet.locator('.ms-showcase-frame').getByText('AURORA',{exact:true});
  await title.tap();await title.tap();
  const inline=tablet.getByRole('textbox',{name:'Edit text on canvas'});
  await expect(inline).toBeFocused();
  await inline.fill('Aurora on touch');await inline.press('Enter');
  await expect(tablet.locator('.ms-showcase-frame')).toContainText('Aurora on touch');
  console.log('No-JavaScript PR, previews, site icon, persistent theme, timing detail, swapped and shared comparisons, mouse, touch, keyboard and phone checks passed');
} catch (error) {console.error(logs, 'Server exit', child.exitCode, child.signalCode);throw error;}
finally {
  if (browser) await browser.close();
  if (child.exitCode === null) {const stopped=once(child,'exit');child.kill('SIGTERM');await stopped;}
  github.close();db.close();rmSync(temp,{recursive:true,force:true});
}
