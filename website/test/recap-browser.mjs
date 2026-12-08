import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {mkdirSync,mkdtempSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';
import {seal} from '../lib/editor/account.mjs';
import {recapDefaults,recapProject,sampleActivity} from '../lib/apps/recap-template.mjs';
import {recapMessages} from '../lib/i18n/recap.mjs';

const evidence = path.resolve(process.env.RECAP_TEST_OUTPUT || 'test-results/github-recap');
mkdirSync(evidence,{recursive:true});

function fixtureActivity(year) {
  const activity = sampleActivity(year);
  for (const cell of activity.cells) cell.level = Math.min(4,Math.ceil(cell.count/5));
  return activity;
}

function pixelProbe({name,x,y,width,height,color}) {
  return {name,x:Math.floor(x+width/2),y:Math.floor(y+height/2),
    rgb:color.slice(1).match(/../g).map(channel => parseInt(channel,16))};
}

function calendarProbes(scene) {
  const colors = [0,4].map(level => scene.layers.find(layer => layer.name === 'Intensity '+level).color);
  const tiles = scene.layers.filter(layer => /^\d{4}-\d{2}-\d{2}$/.test(layer.name));
  return [false,true].flatMap(secondHalf => colors.map(color => {
    const tile = tiles.find(layer => (layer.name.slice(5,7)>'06') === secondHalf && layer.color === color);
    assert.ok(tile,'Expected a calendar day with color '+color+' in '+scene.name);
    return pixelProbe(tile);
  }));
}

async function waitForPixels(page,probes) {
  await page.waitForFunction(probes => {
    const context = document.querySelector('canvas')?.getContext('2d');
    return context && probes.every(({x,y,rgb}) => {
      const pixel = context.getImageData(x,y,1,1).data;
      return rgb.every((channel,index) => channel === pixel[index]);
    });
  },probes);
}

function assertExportedPixels(filename,time,project,probes) {
  const frame = execFileSync('ffmpeg',['-v','error','-ss',String(time),'-i',filename,'-frames:v','1',
    '-pix_fmt','rgb24','-threads','1','-f','rawvideo','-'],{maxBuffer:project.width*project.height*3+65536});
  for (const {name,x,y,rgb} of probes) {
    const offset = 3*(y*project.width+x);
    // Video encoding can shift channel values slightly from the preview canvas.
    assert.ok(rgb.every((channel,index) => Math.abs(channel-frame[offset+index])<=24),
      `${name} has RGB ${frame.subarray(offset,offset+3).join(',')}, expected ${rgb.join(',')}`);
  }
}

function sceneStart(project,scene) {
  return project.scenes.slice(0,project.scenes.indexOf(scene)).reduce((sum,clip) => sum+clip.duration,0);
}

async function checkCalendarTransition(page,seek,project) {
  const calendar = project.scenes.find(scene => scene.id === 'heatmap');
  const middle = sceneStart(project,calendar)+Math.floor(calendar.transition.duration/2);
  // Count full-surface copies while the calendar tiles fade in. This detects
  // per-tile readbacks independently of browser speed or animation scheduling.
  await page.evaluate(frame => {
    const preview = document.querySelector('.ms-video canvas');
    const slider = document.querySelector('.ms-video-seek');
    const proto = CanvasRenderingContext2D.prototype;
    const {getImageData,putImageData} = proto;
    delete window.calendarTransitionReads;
    let reads = 0;
    proto.getImageData = function(...args) {
      if (args[2] === preview.width && args[3] === preview.height) reads++;
      return getImageData.apply(this,args);
    };
    proto.putImageData = function(...args) {
      const result = putImageData.apply(this,args);
      if (this.canvas === preview && slider.valueAsNumber === frame) {
        proto.getImageData = getImageData;
        proto.putImageData = putImageData;
        window.calendarTransitionReads = reads;
      } else if (this.canvas === preview) reads = 0;
      return result;
    };
  },middle);
  await seek.fill(String(middle));
  await page.waitForFunction(() => Number.isInteger(window.calendarTransitionReads));
  const reads = await page.evaluate(() => window.calendarTransitionReads);
  assert.ok(reads <= 8,`Expected batched calendar layers, got ${reads} full-frame readbacks`);
}

function assertExportedCalendar(filename,project,scene) {
  const start = sceneStart(project,scene);
  for (const progress of [.24,.63]) {
    const frame = Math.floor(scene.duration*progress);
    const pulse = scene.layers.find(layer => layer.name.startsWith('Highlight ') && layer.from<=frame && frame<layer.from+layer.duration);
    assert.ok(pulse,'Expected a day to be highlighted in '+scene.name);
    assertExportedPixels(filename,(start+frame-.1)/project.fps,project,[pixelProbe(pulse)]);
  }
  const settledTime = (start+scene.duration-5)/project.fps;
  assertExportedPixels(filename,settledTime,project,calendarProbes(scene));
  return settledTime;
}

function captureVideoFrame(filename,time,name) {
  execFileSync('ffmpeg',['-y','-v','error','-ss',String(time),'-i',filename,'-frames:v','1','-update','1',path.join(evidence,name)]);
}

async function downloadVideo(page,trigger) {
  await page.getByRole('button',{name:trigger,exact:true}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button',{name:'Export video',exact:true}).click();
  const download = dialog.getByRole('link',{name:'Download video'});
  await expect(download).toBeVisible({timeout:300000});
  const pending = page.waitForEvent('download');
  await download.click();
  const file = await pending;
  const filename = path.join(evidence,file.suggestedFilename());
  await file.saveAs(filename);
  await dialog.getByRole('button',{name:/Close/i}).click();
  return filename;
}

const fixture = createServer(async (req,res) => {
  assert.equal(req.headers.authorization,'Bearer local-calendar');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const {variables} = JSON.parse(Buffer.concat(chunks));
  assert.equal(variables.login,'recap-fixture');
  res.writeHead(200,{'Content-Type':'application/json'});
  const activity = fixtureActivity(Number(variables.from.slice(0,4)));
  const weeks = [];
  for (const cell of activity.cells) {
    const week = weeks[cell.column] ??= {contributionDays:[]};
    week.contributionDays.push({date:cell.date,contributionCount:cell.count,
      contributionLevel:['NONE','FIRST_QUARTILE','SECOND_QUARTILE','THIRD_QUARTILE','FOURTH_QUARTILE'][cell.level]});
  }
  const group = key => activity.repositories.filter(repo => repo[key]).map(repo => ({
    repository:{nameWithOwner:repo.name,visibility:'PUBLIC',stargazerCount:repo.stars,primaryLanguage:{name:repo.language,color:repo.color}},
    contributions:{totalCount:repo[key]},
  }));
  res.end(JSON.stringify({data:{user:{contributionsCollection:{...activity.mix,contributionCalendar:{weeks},
    repos_commitDays:group('commitDays'),repos_pullRequests:group('pullRequests'),repos_reviews:group('reviews'),repos_issues:group('issues')}}}}));
}).listen(0,'127.0.0.1');
await once(fixture,'listening');
const probe = createServer().listen(0,'127.0.0.1');
await once(probe,'listening');
const port = probe.address().port;
await new Promise(resolve => probe.close(resolve));
const site = 'http://127.0.0.1:'+port;
process.env.EDITOR_SESSION_KEY = randomBytes(32).toString('base64');
const temp = mkdtempSync(path.join(tmpdir(),'ms-recap-'));
const env = {...process.env,EDITOR_SITE_URL:site,GITHUB_CLIENT_ID:'test-client',GITHUB_CLIENT_SECRET:'test-secret',
  TURSO_DATABASE_URL:'file:'+path.join(temp,'recap.db'),APP_GITHUB_GRAPHQL_URL:'http://127.0.0.1:'+fixture.address().port};
execFileSync(process.execPath,['scripts/migrate.mjs'],{env});
const child = spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{env,stdio:'inherit'});
let browser;
try {
  for (let i=0;i<100;i++) {
    try {if ((await fetch(site+'/examples/github-recap')).ok) break;} catch {}
    await delay(100);
  }
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || undefined});
  const page = await browser.newPage({viewport:{width:1280,height:920},acceptDownloads:true});
  const errors = [];
  page.on('pageerror',error => errors.push(error.message));
  for (const route of ['/','/examples','/ja/examples']) {
    await page.goto(site+route);
    const link = page.getByRole('link',{name:/^GitHub Recap/});
    assert.equal((await page.request.get(site+'/github-recap/cover.png')).status(),200);
    await expect(link).toHaveAttribute('href',route.startsWith('/ja') ? '/ja/examples/github-recap' : '/examples/github-recap');
  }
  await page.goto(site+'/examples/github-recap');
  await expect(page.locator('a[href^="/api/github-recap/sign-in"]')).toBeVisible();
  const redirect = await page.request.get(site+'/api/github-recap/sign-in?locale=ja',{maxRedirects:0});
  assert.equal(new URL(redirect.headers().location).origin,'https://github.com');
  await expect(page.getByRole('button',{name:'Play'})).toBeEnabled();

  const seek = page.getByRole('slider',{name:'Seek'});
  const currentYear = new Date().getUTCFullYear();
  const sample = recapProject(sampleActivity(currentYear),recapDefaults);
  await expect(seek).toHaveValue('0');
  await waitForPixels(page,calendarProbes(sample.scenes[0]));
  const png = await page.locator('canvas').evaluate(canvas => canvas.toDataURL('image/png').split(',')[1]);
  writeFileSync(path.join(evidence,'opening.png'),Buffer.from(png,'base64'));
  await page.screenshot({path:path.join(evidence,'sample.png'),fullPage:true});
  await expect(page.getByRole('region',{name:'Flowcy recap assistant'})).toBeVisible();
  await expect(page.getByRole('tablist',{name:'Video scenes'})).toBeVisible();
  await checkCalendarTransition(page,seek,sample);

  const dialog = page.getByRole('dialog');
  await page.getByRole('button',{name:'Customize'}).click();
  await dialog.getByRole('radio',{name:/^30 seconds/}).check();
  await dialog.getByRole('button',{name:'Apply changes'}).click();
  const shortSample = recapProject(sampleActivity(currentYear),{...recapDefaults,length:'30'});
  const sampleFile = await downloadVideo(page,'Export sample');
  assertExportedCalendar(sampleFile,shortSample,shortSample.scenes[0]);
  const sampleMap = shortSample.scenes.find(scene => scene.id === 'heatmap');
  const sampleCalendarTime = assertExportedCalendar(sampleFile,shortSample,sampleMap);
  captureVideoFrame(sampleFile,sampleCalendarTime,'calendar-landscape-export.png');
  captureVideoFrame(sampleFile,(sceneStart(shortSample,sampleMap)+Math.floor(sampleMap.duration*.45))/shortSample.fps,'calendar-animation.png');
  for (const id of ['languages','persona','outro']) {
    const scene = shortSample.scenes.find(clip => clip.id === id);
    assert.ok(scene,'Expected scene '+id);
    captureVideoFrame(sampleFile,(sceneStart(shortSample,scene)+scene.duration-8)/shortSample.fps,id+'-landscape.png');
  }
  {
    const streakScene = shortSample.scenes.find(clip => clip.id === 'streak');
    const hlScene = shortSample.scenes.find(clip => clip.id === 'highlight');
    captureVideoFrame(sampleFile,(sceneStart(shortSample,hlScene)+6)/shortSample.fps,'magic-move-mid.png');
    assert.equal(hlScene.transition?.type,'magic-move');
    assert.ok(streakScene.layers.some(l => l.magicId === 'cal-panel'));
  }
  for (const id of ['streak','highlight']) {
    const scene = shortSample.scenes.find(clip => clip.id === id);
    const time = (sceneStart(shortSample,scene)+scene.duration-5)/shortSample.fps;
    const colors = scene.layers.filter(layer => layer.name.startsWith('Legend swatch')).map(layer => layer.color);
    const marks = colors.map(color => scene.layers.find(layer => /^\d{4}-\d{2}-\d{2}$/.test(layer.name) && layer.color === color));
    assertExportedPixels(sampleFile,time,shortSample,marks.map(pixelProbe));
    captureVideoFrame(sampleFile,time,id+'-landscape.png');
  }

  const session = seal(JSON.stringify({username:'recap-fixture',token:'local-calendar',expires:Date.now()+600000}),'ms_recap_session');
  await page.context().addCookies([{name:'ms_recap_session',value:session,domain:'127.0.0.1',path:'/api/github-recap',httpOnly:true}]);
  await page.reload();
  await expect(page.getByText(/contributions in \d{4}/)).toBeVisible();
  const landscape = recapProject(fixtureActivity(currentYear),recapDefaults);
  await waitForPixels(page,calendarProbes(landscape.scenes[0]));
  const map = landscape.scenes.find(scene => scene.id === 'heatmap');
  await seek.fill(String(sceneStart(landscape,map)+map.duration-5));
  await waitForPixels(page,calendarProbes(map));
  await page.locator('canvas').screenshot({path:path.join(evidence,'calendar-landscape.png')});
  const repositories = landscape.scenes.find(scene => scene.id === 'repositories');
  await expect(page.getByText('17 clips',{exact:true})).toBeVisible();
  await seek.fill(String(sceneStart(landscape,repositories)+landscape.fps*2));
  await waitForPixels(page,repositories.layers.filter(layer => layer.name.startsWith('Language color ')).map(pixelProbe));
  await page.locator('canvas').screenshot({path:path.join(evidence,'repositories-landscape.png')});
  await page.getByRole('button',{name:'Customize'}).click();
  await dialog.getByLabel('Contribution year').selectOption('2024');
  await dialog.getByLabel('Opening title').fill('Shipping log');
  await dialog.getByLabel('Orchid',{exact:true}).check();
  await dialog.getByLabel(/Portrait/).check();
  await page.screenshot({path:path.join(evidence,'customize.png')});
  await dialog.getByRole('button',{name:'Apply changes'}).click();
  await expect(page.getByText(sampleActivity(2024).total.toLocaleString('en-US')+' contributions in 2024')).toBeVisible();
  await expect(page.locator('canvas')).toHaveAttribute('width','540');
  await page.getByRole('button',{name:'Play'}).click();
  await expect.poll(() => seek.inputValue()).not.toBe('0');
  await page.getByRole('button',{name:'Pause'}).click();
  for (const [seconds,label] of [[60,'1 minute'],[30,'30 seconds'],[90,'1 minute 30 seconds']]) {
    if (seconds !== 60) {
      await page.getByRole('button',{name:'Customize'}).click();
      await dialog.getByRole('radio',{name:new RegExp('^'+label+'(?:\\s|$)')}).check();
      await dialog.getByRole('button',{name:'Apply changes'}).click();
    }
    const filename = await downloadVideo(page,'Export video');
    const info = JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',filename]));
    const video = info.streams.find(item => item.codec_type === 'video');
    assert.deepEqual([video.width,video.height],[540,960]);
    assert.ok(info.streams.some(item => item.codec_type === 'audio'));
    assert.equal(Number(video.nb_frames),seconds*24);
    assert.ok(Math.abs(Number(info.format.duration)-seconds)<.1);
    const cut = recapProject(fixtureActivity(2024),{...recapDefaults,format:'portrait',theme:'orchid',length:String(seconds)});
    assertExportedCalendar(filename,cut,cut.scenes[0]);
    const calendarTime = assertExportedCalendar(filename,cut,cut.scenes.find(scene => scene.id === 'heatmap'));
    if (seconds === 30) {
      captureVideoFrame(filename,calendarTime,'calendar-portrait.png');
      for (const id of ['streak','highlight','outro']) {
        const scene = cut.scenes.find(clip => clip.id === id);
        captureVideoFrame(filename,(sceneStart(cut,scene)+scene.duration-5)/cut.fps,id+'-portrait.png');
      }
    }
    // A full-length audio stream can contain padded silence. Check the last second before the fade.
    const tail = execFileSync('ffmpeg',['-v','error','-ss',String(seconds-2),'-i',filename,'-t','1','-map','0:a:0','-ac','1','-ar','8000','-f','s16le','-']);
    let power = 0;
    for (let i=0;i+1<tail.length;i+=2) power += tail.readInt16LE(i)**2;
    assert.ok(Math.sqrt(power/(tail.length/2))>50,'Expected audible music near the end of '+seconds+'s');
    console.log('Verified export:',path.basename(filename),video.codec_name,info.format.duration);
  }
  await page.getByRole('button',{name:/Sign out/}).click();
  await expect(page.getByText('Sample recap',{exact:true})).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:path.join(evidence,'mobile.png'),fullPage:true});
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),false);
  await page.setViewportSize({width:1280,height:920});
  await Promise.all([
    page.waitForURL(/\/ja\/examples\/github-recap$/),
    page.getByLabel('Language').selectOption('ja'),
  ]);
  const ja = recapMessages('ja');
  await expect(page.getByRole('button',{name:ja.customize})).toBeVisible();
  await expect(page.getByRole('tab',{name:new RegExp(ja.sceneOpening)})).toBeVisible();
  await page.getByRole('button',{name:ja.customize}).click();
  await dialog.getByLabel(ja.videoLanguage).selectOption('zh-CN');
  await expect(dialog.getByLabel(ja.fieldTitle)).toHaveValue(recapMessages('zh-CN').defaultOpeningTitle);
  await dialog.getByRole('button',{name:ja.applyChanges}).click();
  await expect(page.getByRole('tab',{name:new RegExp(recapMessages('zh-CN').sceneOpening)})).toBeVisible();
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  child.kill();
  fixture.close();
}
