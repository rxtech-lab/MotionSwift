import assert from 'node:assert/strict';
import {execFile,execFileSync,spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {promisify} from 'node:util';
import {chromium,expect} from '@playwright/test';
import {BufferSource,Input,MP4,WEBM} from 'mediabunny';
import {appAudioChecks} from './app-audio-checks.mjs';
import {flowcyFixture} from './flowcy-fixture.mjs';
import {neonApp,yearWrapDefinition} from '../lib/apps/templates.mjs';
import {appProviderFixture,pins} from './app-provider-fixture.mjs';

const temp = mkdtempSync(path.join(tmpdir(),'ms-app-browser-'));
const screenshots = path.resolve('test-results/apps');
mkdirSync(screenshots,{recursive:true});
const call = (name,id,args) => [{type:'tool-call',name,id,arguments:args}];
let turns = 0;
const fake = await flowcyFixture({appTurn(turn) {
  turns++;
  const answer = turn.messages.at(-1);
  if (turns === 1) return call('ask_question','design',{questions:[{
    header:'Look and feel',question:'What should the neon sign feel like?',multiSelect:true,options:[
      {label:'Soft glow',description:'A steady, diffuse halo.'},{label:'Electric pink',description:'A bright magenta outline.'},
    ],
  }]});
  if (turns === 4) return call('ask_question','revision-look',{questions:[{
    header:'Glow',question:'How should the glow change?',multiSelect:false,options:[
      {label:'Soften the halo',description:'Keep the letters crisp.'},
      {label:'Brighten the edges',description:'Add a sharper outline.'},
    ],
  }]});
  if (turns === 5) {
    const app = yearWrapDefinition();
    Object.assign(app.steps[1].fields[0],{type:'Choice',initial:'never',
      options:[{label:'Never',value:'never'},{label:'Later',value:'later'}]});
    return call('request_confirmation','invalid-years',{name:'Unusable years',app});
  }
  if (turns === 2) assert.match(answer.content,/Soft glow.*Night market/);
  if (turns === 3) assert.match(answer.content,/Revise/);
  return call('request_confirmation','proposal-'+turns,{name:turns === 2 ? 'Neon sign draft' : 'Neon sign revision',
    app:{...neonApp,scene:{...neonApp.scene,color:turns === 2 ? '#ff82a0' : '#f65bd9'}}});
}});
fake.state.tier = 'plus';

const fixture = await appProviderFixture();
const runCommand = promisify(execFile);
const portProbe = createServer().listen(0,'127.0.0.1');
await once(portProbe,'listening');
const port = portProbe.address().port;
await new Promise(resolve => portProbe.close(resolve));
const site = 'http://127.0.0.1:'+port;
const env = {...process.env,
  TURSO_DATABASE_URL:'file:'+path.join(temp,'apps.db'),TURSO_AUTH_TOKEN:'',
  EDITOR_SITE_URL:site,EDITOR_SESSION_KEY:randomBytes(32).toString('base64'),
  FLOWCY_BASE_URL:fake.url,FLOWCY_AUTH_ISSUER:fake.url,FLOWCY_CLIENT_ID:'app-browser',FLOWCY_CLIENT_SECRET:'fixture-client-secret',
  APP_GITHUB_TOKEN:'fixture',APP_GITHUB_GRAPHQL_URL:fixture.url,
  AWS_REGION:'us-east-1',AWS_ACCESS_KEY_ID:'fixture',AWS_SECRET_ACCESS_KEY:'fixture',AWS_SESSION_TOKEN:'',
  AWS_ENDPOINT_URL_S3:fixture.url,APP_REVIEW_GATEWAY_URL:fixture.url+'/review',AI_GATEWAY_API_KEY:'local-fixture',
  APP_REVIEW_MODEL:'fixture/review',APP_REVIEW_POLICY:'Reject harmful fixture content.',APP_REVIEW_POLICY_ID:'fixture-policy',
};
execFileSync(process.execPath,['scripts/migrate.mjs'],{env});

const child = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{env});
let logs = '';
child.stdout.on('data',chunk => {logs+=chunk;});
child.stderr.on('data',chunk => {logs+=chunk;});
let browser;
const grab = (page,name) => page.screenshot({path:path.join(screenshots,name+'.png')});
const pixels = page => page.locator('.ms-app-stage canvas').evaluate(canvas => canvas.toDataURL());
const button = (page,name) => page.getByRole('button',{name,exact:true});
const next = page => button(page,'Continue').click();
const back = page => button(page,'Back').click();

async function provision(pin) {
  const {stdout} = await runCommand(process.execPath,['scripts/provision-year-wrap.mjs'],{env:{...env,
    APP_SOUNDTRACK_BUCKET:pin.bucket,APP_WRAP_SOUNDTRACK_KEY:pin.key,APP_WRAP_SOUNDTRACK_VERSION:pin.version}});
  const revision = JSON.parse(stdout);
  assert.equal(revision.status,'approved');
  return revision.id;
}

async function verifyMenu(page,mode) {
  for (const [choice,path] of [['開啟影片 Studio','/video-studio'],['開啟應用 Studio','/app-studio']]) {
    await page.goto(site+'/zh-TW');
    const menu = page.locator('summary').filter({hasText:'開啟 Studio'});
    const link = page.getByRole('link',{name:choice});
    if (mode === 'keyboard') {
      await menu.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      if (path === '/app-studio') await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await page.keyboard.press('Enter');
    } else {
      await menu.tap();
      await link.tap();
    }
    await expect(page).toHaveURL(site+'/zh-TW'+path);
    await expect(page.locator('html')).toHaveAttribute('lang','zh-TW');
  }
}

async function runYear(page,account) {
  await page.getByLabel('GitHub username').fill(account);
  await next(page);
  await expect(page.getByText('@'+account,{exact:true})).toBeVisible();
  await page.getByLabel('Year',{exact:true}).fill('2024');
  await next(page);
  await expect(page.locator('.ms-app-stage canvas')).toBeVisible();
  await next(page);
  await expect(button(page,'Export video')).toBeEnabled();
}

function sampleAccount(node) {
  const width = node.videoWidth ?? node.width;
  const height = node.videoHeight ?? node.height;
  const sample = document.createElement('canvas');
  sample.width = 128;
  sample.height = 48;
  const ctx = sample.getContext('2d');
  ctx.drawImage(node,0,height*(height > width ? .11 : .15),width,height*.2,0,0,sample.width,sample.height);
  return [...ctx.getImageData(0,0,sample.width,sample.height).data];
}

const previewAccount = page => page.locator('.ms-app-stage canvas').evaluate(sampleAccount);
const pixelError = (a,b) => a.reduce((sum,value,index) => sum+Math.abs(value-b[index]),0)/a.length;

async function downloadWrap(page,playback,{shape,account,obsolete}) {
  await expect(page.getByText('@'+account,{exact:true})).toBeVisible();
  const expected = await previewAccount(page);
  await button(page,'Export video').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Frame rate').selectOption('24');
  await button(dialog,'Export video').click();
  const download = dialog.getByRole('link',{name:'Download video'});
  await expect(download).toBeVisible({timeout:60000});
  const pending = page.waitForEvent('download');
  await download.click();
  const file = await pending;
  const destination = path.join(temp,shape+path.extname(file.suggestedFilename()));
  await file.saveAs(destination);
  const [width,height] = shape === 'portrait' ? [720,1280] : [1280,720];
  const input = new Input({formats:[MP4,WEBM],source:new BufferSource(readFileSync(destination))});
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    assert.ok(video && audio);
    assert.equal(await video.getDisplayWidth(),width);
    assert.equal(await video.getDisplayHeight(),height);
    assert.equal((await video.computePacketStats()).packetCount,216);
    assert.ok(Math.abs(await video.computeDuration()-await audio.computeDuration()) <= 1/24);
  } finally {input.dispose();}
  const tail = execFileSync('ffmpeg',['-v','error','-ss','8.7','-t','0.25','-i',destination,'-map','0:a:0',
    '-ac','1','-ar','8000','-f','s16le','-']);
  assert.ok(tail.length > 2000 && tail.some((_,index) => index%2 === 0 && Math.abs(tail.readInt16LE(index)) > 800),
    'The fixture soundtrack is audible near the end');
  const nativePage = site+'/download-playback/'+shape;
  const videoUrl = nativePage+path.extname(destination);
  const media = readFileSync(destination);
  const contentType = destination.endsWith('.mp4') ? 'video/mp4' : 'video/webm';
  await playback.route(videoUrl,route => {
    const part = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
    if (!part) return route.fulfill({body:media,contentType,headers:{'Accept-Ranges':'bytes'}});
    const start = Number(part[1]);
    const end = part[2] ? Math.min(Number(part[2]),media.length-1) : media.length-1;
    return route.fulfill({status:206,body:media.subarray(start,end+1),contentType,
      headers:{'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${media.length}`}});
  });
  await playback.route(nativePage,route => route.fulfill({contentType:'text/html',body:
    '<title>Downloaded Year Wrap</title><video controls preload="auto" style="max-width:100%;max-height:95vh" src="'+videoUrl+'"></video>'}));
  await playback.goto(nativePage);
  const video = playback.locator('video');
  await expect.poll(() => video.evaluate(node => node.readyState)).toBeGreaterThanOrEqual(2);
  const decoded = await video.evaluate(sampleAccount);
  const mean = pixelError(decoded,expected);
  assert.ok(mean < 6 && mean < pixelError(decoded,obsolete), 'Decoded '+shape+' output should match the current '+account+' preview. Mean pixel error '+mean);
  await playback.bringToFront();
  await video.evaluate(async node => {
    await new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('Could not seek to the downloaded ending.')),3000);
      node.addEventListener('seeked',() => {clearTimeout(timer);resolve();},{once:true});
      node.currentTime = 8.7;
    });
    await node.play();
  });
  const playbackStatus = () => video.evaluate(node => ({ended:node.ended,time:node.currentTime,duration:node.duration,ready:node.readyState}));
  await expect.poll(playbackStatus).toMatchObject({ended:true});
  const ending = await playbackStatus();
  assert.ok(ending.time >= 8.95 && Math.abs(ending.time-ending.duration) <= 1/24);
  await dialog.getByRole('button',{name:'Close dialog'}).click();
}

try {
  for (let i=0;i<100;i++) {
    try {if ((await fetch(site+'/examples')).ok) break;} catch {}
    await delay(100);
  }
  const original = await provision(pins[0]);
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined,args:['--autoplay-policy=no-user-gesture-required']});
  const owner = await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'dark'});
  const visitor = await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'dark'});
  const p = await owner.newPage();
  p.on('pageerror',error => console.error('App browser error:',error));
  p.setDefaultTimeout(10000);
  await p.goto(site+'/#examples');
  const menu = p.getByText('Open Studio',{exact:true});
  await menu.focus();
  await p.keyboard.press('Enter');
  const gallery = p.getByRole('link',{name:'Show more',exact:true});
  await p.locator('#examples').evaluate(element => element.scrollIntoView({behavior:'instant',block:'start'}));
  await expect(gallery).toBeInViewport();
  await expect(p.getByRole('link',{name:'Open App Studio'})).toBeVisible();
  await grab(p,'landing-gallery');
  await gallery.click();
  await expect(p).toHaveURL(site+'/examples');
  await expect(p.getByRole('link',{name:/GitHub Year Wrap · Run app/})).toBeVisible();
  await p.getByRole('link',{name:'Edit Crystal Orbit in Studio'}).click();
  await expect(p).toHaveURL(/\/editor\/[a-f0-9-]{36}$/);
  await expect(p.getByRole('button',{name:'Rename project'})).toContainText('Crystal Orbit');
  const mobile = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const phone = await mobile.newPage();
  await phone.goto(site+'/zh-TW');
  await phone.locator('summary').filter({hasText:'開啟 Studio'}).tap();
  // Tap page background, so dismissal cannot pass merely because a link received focus.
  assert.equal(await phone.evaluate(() => !!document.elementFromPoint(7,300)?.closest('button,a,summary,input')),false);
  await phone.touchscreen.tap(7,300);
  await expect(phone.getByRole('link',{name:'開啟應用 Studio'})).toBeHidden();
  await verifyMenu(p,'keyboard');
  await verifyMenu(phone,'touch');
  await p.goto(site+'/app-studio');
  await p.getByRole('link',{name:'Sign in with Flowcy'}).click();
  await button(p,'Make neon text I can control.').click();
  await expect(p.getByText('What should the neon sign feel like?')).toBeVisible();
  await grab(p,'flowcy-question');
  await p.reload();
  await expect(p.getByText('What should the neon sign feel like?')).toBeVisible();
  await p.getByLabel(/Soft glow/).check();
  await p.getByLabel('Custom answer').fill('Night market');
  await button(p,'Send answer').click();
  await button(p,'Review proposal').click();
  await button(p,'Revise').click();
  await expect(p.getByRole('heading',{name:'Neon sign revision'})).toBeVisible();
  await p.getByLabel('Sign text').fill('OPEN LATE');
  const before = await pixels(p);
  await p.getByRole('slider',{name:/Glow/}).fill('21');
  await expect.poll(() => pixels(p)).not.toBe(before);
  await grab(p,'app-studio-neon');
  await button(p,'Review proposal').click();
  await button(p,'Apply').click();
  await expect(p.getByLabel('Sign text')).toHaveValue('OPEN LATE');
  await button(p,'Save privately').click();
  await button(p,'Save version').click();
  await expect(p).toHaveURL(/\/app-studio\/[a-f0-9-]{36}$/);
  await button(p,'Share and publish').click();
  const privatePath = new URL(p.url()).pathname;
  const version = await p.getByLabel('Saved version').inputValue();
  const q = await visitor.newPage();
  q.on('pageerror',error => console.error('Visitor browser error:',error));
  q.setDefaultTimeout(10000);
  assert.equal((await q.request.get(site+'/api/apps?app='+privatePath.split('/').at(-1))).status(),401);
  await q.goto(site+'/apps/'+version);
  await expect(q.getByLabel('Sign text')).toHaveCount(0);
  await button(p,'Share link').click();
  const share = await p.getByLabel('Friend link',{exact:true}).inputValue({timeout:10000});
  await q.goto(share);
  await expect(q.getByLabel('Sign text')).toHaveValue('OPEN');
  const secondVisitor = await (await browser.newContext()).newPage();
  await secondVisitor.goto(share);
  await q.getByLabel('Sign text').fill('FRIEND ONE');
  await expect(secondVisitor.getByLabel('Sign text')).toHaveValue('OPEN');
  await button(p,'Revoke link').click();
  await expect(p.getByLabel('Friend link',{exact:true})).toHaveCount(0);
  await q.reload();
  await expect(q.getByRole('heading',{name:'404',exact:true})).toBeVisible();
  await expect(q.getByLabel('Sign text')).toHaveCount(0);

  await button(p,'Close dialog').click();
  await p.getByLabel('Describe your app').fill('Adjust the glow on the neon sign.');
  await button(p,'Send').click();
  await expect(p.getByText('How should the glow change?')).toBeVisible();
  await expect(p.getByRole('slider',{name:'Glow'})).toBeVisible();
  await expect(p.locator('.ms-app-stage canvas')).toBeVisible();
  await grab(p,'app-studio-question-preview');

  const workingPreview = await pixels(p);
  await p.getByLabel('Soften the halo').check();
  await button(p,'Send answer').click();
  await expect(p.getByText(/invalid change/)).toBeVisible();
  await expect(p.getByLabel('Sign text')).toHaveValue('OPEN');
  await expect(p.locator('.ms-app-stage canvas')).toBeVisible();
  await expect(button(p,'Review proposal')).toHaveCount(0);
  assert.equal(await pixels(p),workingPreview);

  // Drive the real publication endpoint and review model transport from the owner UI.
  await button(p,'Share and publish').click();
  await button(p,'Publish to Examples').click();
  await expect.poll(() => !!fixture.state.reviewHold).toBe(true);
  const revised = await owner.newPage();
  await revised.goto(site+privatePath);
  async function saveVersion(title) {
    await button(revised,'Save privately').click();
    await revised.getByLabel('App name').fill(title);
    await button(revised,'Save version').click();
    await expect(revised.getByRole('dialog')).toHaveCount(0);
    await button(revised,'Share and publish').click();
    return revised.getByLabel('Saved version').inputValue();
  }
  const newer = await saveVersion('Edited during review');
  assert.notEqual(newer,version);
  assert.equal((await q.request.get(site+'/apps/'+version)).status(),404);
  fixture.state.reviewHold();
  await expect(p.getByText('Publication status: approved')).toBeVisible();
  assert.equal((await q.request.get(site+'/apps/'+newer)).status(),404);
  await button(revised,'Close dialog').click();
  const rejected = await saveVersion('Harmful fixture');
  await button(revised,'Publish to Examples').click();
  await expect(revised.getByText('Publication status: rejected')).toBeVisible();
  await button(revised,'Revise app').click();
  await expect(revised.getByLabel('Describe your app')).toHaveValue(/violates the review policy/);
  const inconclusive = await saveVersion('Inconclusive fixture');
  await button(revised,'Publish to Examples').click();
  await expect(revised.getByText('Publication status: pending')).toBeVisible();
  for (const id of [rejected,inconclusive]) assert.equal((await q.request.get(site+'/apps/'+id)).status(),404);
  await q.goto(site+'/examples');
  const publicCard = q.getByRole('link',{name:'Neon Sign · Run app'});
  await expect(publicCard).toBeVisible();
  await expect(q.getByText(/Harmful fixture|Inconclusive fixture|Edited during review/)).toHaveCount(0);
  await publicCard.click();
  await expect(q.getByLabel('Sign text')).toHaveValue('OPEN');
  await button(p,'Withdraw listing').click();
  await expect(p.getByText('Publication status: withdrawn')).toBeVisible();
  assert.equal((await q.reload()).status(),404);
  await q.goto(site+'/examples');
  await expect(publicCard).toHaveCount(0);
  assert.deepEqual(fixture.state.reviews.filter(item => item.title !== 'GitHub Year Wrap').map(item => item.version),[version,rejected,inconclusive]);

  // The alias opens an immutable revision. Hold that run while a new pin is reviewed and approved.
  await q.goto(site+'/apps/github-year-wrap');
  await expect(q).toHaveURL(site+'/apps/'+original);
  await runYear(q,'original');
  const assetUrl = id => site+'/api/apps/'+id+'/soundtrack?public=1';
  const pinnedBytes = await (await q.request.get(assetUrl(original))).body();
  assert.deepEqual(pinnedBytes,fixture.tracks[0]);
  const updated = await provision(pins[1]);
  assert.notEqual(updated,original);
  await expect(q).toHaveURL(site+'/apps/'+original);
  assert.deepEqual(await (await q.request.get(assetUrl(original))).body(),pinnedBytes);
  assert.deepEqual(await (await q.request.get(assetUrl(updated))).body(),fixture.tracks[1]);
  assert.equal((await q.request.get(assetUrl('github-year-wrap'))).status(),404);
  await secondVisitor.goto(site+'/apps/github-year-wrap');
  await expect(secondVisitor).toHaveURL(site+'/apps/'+updated);
  await secondVisitor.goto(site+'/examples');
  await expect(secondVisitor.getByRole('link',{name:'GitHub Year Wrap · Run app'})).toHaveAttribute('href','/apps/'+updated);

  const username = q.getByLabel('GitHub username');
  await back(q);await back(q);await back(q);
  await username.fill('late-error');
  await expect(q.locator('.ms-app-stage canvas')).toHaveCount(0);
  await next(q);
  await expect.poll(() => !!fixture.state.lateError).toBe(true);
  await expect(button(q,'Export video')).toBeHidden();
  await expect(q.getByText('Waiting for GitHub…')).toBeVisible();
  await back(q);
  await runYear(q,'second');
  fixture.state.lateError();
  await expect.poll(() => fixture.state.lateErrorReleased).toBe(true);
  await expect(q.getByText('@second',{exact:true})).toBeVisible();
  await expect(q.locator('main').getByRole('alert')).toHaveCount(0);
  await expect(button(q,'Export video')).toBeEnabled();
  const obsoletePortrait = await previewAccount(q);
  await grab(q,'year-wrap-portrait');
  await back(q);
  await grab(q,'year-wrap-shape');
  await q.getByLabel('Landscape (16:9)').check();
  await next(q);
  const obsoleteLandscape = await previewAccount(q);
  await grab(q,'year-wrap-landscape');
  await q.setViewportSize({width:390,height:844});
  await q.evaluate(() => {
    window.scrollTo({top:0,behavior:'instant'});
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await grab(q,'year-wrap-phone');
  assert.ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await q.setViewportSize({width:1440,height:1000});

  const dialog = q.getByRole('dialog');
  const startExport = async () => {
    await button(q,'Export video').click();
    await button(dialog,'Export video').click();
  };
  fixture.state.invalidAudio = true;
  await startExport();
  await expect(dialog.getByRole('alert')).toHaveText('The soundtrack could not be loaded or decoded.');
  await button(dialog,'Close dialog').click();
  fixture.state.invalidAudio = false;
  fixture.state.holdNextAudio = true;
  await startExport();
  await expect.poll(() => !!fixture.state.assetHold).toBe(true);
  await button(dialog,'Cancel export').click();
  fixture.state.assetHold();
  await expect(dialog).toHaveCount(0);
  await expect(q.getByRole('link',{name:'Download video'})).toHaveCount(0);

  let obsoleteDownloads = 0;
  const countDownload = () => {obsoleteDownloads++;};
  q.on('download',countDownload);
  await button(q,'Export video').click();
  await dialog.getByLabel('Frame rate').selectOption('60');
  await button(dialog,'Export video').click();
  await expect.poll(() => dialog.locator('progress').evaluate(node => node.value)).toBeGreaterThan(0);
  await button(dialog,'Change answers').click();
  await expect(dialog).toHaveCount(0);
  await username.fill('current-account');
  await expect(q.locator('.ms-app-stage canvas')).toHaveCount(0);
  await expect(button(q,'Export video')).toBeHidden();
  await runYear(q,'current-account');
  await expect(q.getByRole('link',{name:'Download video'})).toHaveCount(0);
  assert.equal(obsoleteDownloads,0);
  q.off('download',countDownload);
  const playback = await visitor.newPage();
  await downloadWrap(q,playback,{shape:'landscape',account:'current-account',obsolete:obsoleteLandscape});
  assert.deepEqual(fixture.state.assets.at(-1),pins[0]);
  await back(q);
  await q.getByLabel('Portrait (9:16)').check();
  await next(q);
  await downloadWrap(q,playback,{shape:'portrait',account:'current-account',obsolete:obsoletePortrait});
  assert.deepEqual(fixture.state.assets.at(-1),pins[0]);

  await back(q);await back(q);
  await q.getByLabel('Year',{exact:true}).fill('2023');
  await expect(q.locator('.ms-app-stage canvas')).toHaveCount(0);
  await next(q);
  await expect(q.locator('.ms-app-stage canvas')).toBeVisible();
  await back(q);await back(q);
  for (const [value,message] of [['unknown',/account not found/i],['limited',/rate limiting/i]]) {
    await username.fill(value);
    await next(q);
    await expect(q.locator('main').getByRole('alert')).toHaveText(message);
    await expect(username).toHaveValue(value);
    await expect(q.locator('.ms-app-stage canvas')).toHaveCount(0);
  }

  await runCommand(process.execPath,['scripts/provision-year-wrap.mjs','--withdraw',original],{env});
  assert.equal((await q.reload()).status(),404);
  assert.equal((await q.request.get(assetUrl(original))).status(),404);
  assert.equal((await q.request.get(assetUrl(updated))).status(),200);
  assert.ifError(fixture.state.error);
  console.log('Verified immutable S3 pins across publication, withdrawal and both downloaded Year Wrap orientations.');
  const editor = await owner.newPage();
  await editor.goto(site+'/editor/new?example=Pulse');
  await expect(editor.locator('[data-save]')).toHaveAttribute('data-save','saved');
  await button(editor,'Export video').click();
  const videoDialog = editor.getByRole('dialog');
  await button(videoDialog,'Export video').click();
  const legacyLink = videoDialog.getByRole('link',{name:'Download video'});
  await expect(legacyLink).toBeVisible({timeout:60000});
  const legacyDownload = editor.waitForEvent('download');
  await legacyLink.click();
  const legacyFile = await legacyDownload;
  const legacyInput = new Input({formats:[MP4,WEBM],source:new BufferSource(readFileSync(await legacyFile.path()))});
  try {
    assert.equal(await legacyInput.getPrimaryAudioTrack(),null);
    assert.equal((await (await legacyInput.getPrimaryVideoTrack()).computePacketStats()).packetCount,90);
  } finally {legacyInput.dispose();}
  await appAudioChecks(await visitor.newPage(),site,temp);
  console.log('Passed App Studio, two visitor runs, revocation, GitHub lookup recovery, responsive previews and soundtrack export.');
} catch (error) {
  console.error(logs,fixture.state.error ?? '');
  throw error;
} finally {
  await browser?.close();
  child.kill();
  for (const server of [fixture.server,fake.server]) {server.closeAllConnections();server.close();}
  rmSync(temp,{recursive:true,force:true});
}
