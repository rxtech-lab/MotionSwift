import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync} from 'node:fs';
import {createServer} from 'node:net';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect} from '@playwright/test';
import {createClient} from '@libsql/client';
import {flowcyFixture} from './flowcy-fixture.mjs';
import {frameChecks} from './editor-checks/frames.mjs';
import {inspectorSettingsChecks,propertyChecks} from './editor-checks/properties.mjs';
import {timelineChecks} from './editor-checks/timeline.mjs';
import {exportChecks} from './editor-checks/export.mjs';
import {chatChecks} from './editor-checks/chat.mjs';
import {debounceChecks,storageChecks,videoPixel} from './editor-checks/storage.mjs';
import {webmcpChecks} from './editor-checks/webmcp.mjs';
import {website,pixels,record,saved} from './editor-checks/helpers.mjs';

const cwd=process.env.EDITOR_PRODUCTION_SITE || website;
const temp=mkdtempSync(path.join(tmpdir(),'ms-editor-'));
const profile=path.join(temp,'profile');
const fake=await flowcyFixture();
const socket=createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port=socket.address().port;
await new Promise(done=>socket.close(done));
const site='http://127.0.0.1:'+port;
const env={...process.env,TURSO_DATABASE_URL:'file:'+path.join(temp,'session.db'),TURSO_AUTH_TOKEN:'',
  EDITOR_SITE_URL:site,FLOWCY_BASE_URL:fake.url,FLOWCY_AUTH_ISSUER:fake.url,FLOWCY_CLIENT_ID:'editor-browser',
  FLOWCY_CLIENT_SECRET:'fixture-client-secret',EDITOR_SESSION_KEY:randomBytes(32).toString('base64')};
execFileSync(process.execPath,['scripts/migrate.mjs'],{cwd,env});
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{cwd,env,stdio:['ignore','pipe','pipe']});
let logs='';
child.stdout.on('data',b=>{logs+=b;});child.stderr.on('data',b=>{logs+=b;});
let context;
const launch=()=>chromium.launchPersistentContext(profile,{channel:process.env.BROWSER_CHANNEL || undefined,
  args:['--enable-features=WebMCP', ...(process.platform === 'linux' ? ['--enable-unsafe-swiftshader'] : [])],
  colorScheme:'dark',viewport:{width:1440,height:900}});
try {
  for(let i=0;i<120;i++){try{if((await fetch(site+'/video-studio')).ok)break;}catch{}await delay(200);}
  context=await launch();
  const p=await context.newPage();p.setDefaultTimeout(8000);
  p.on('pageerror',e=>console.error('Editor browser error:',e.message));
  await p.goto(site+'/zh-TW/editor/new?example=Pulse');
  await saved(p);
  await expect(p).toHaveURL(/\/zh-TW\/editor\/[a-f0-9-]{36}$/);
  const projectPath = new URL(p.url()).pathname;
  await p.getByLabel('更多選項').click();
  await p.getByRole('group',{name:'語言'}).getByRole('link',{name:'日本語'}).click();
  await expect(p).toHaveURL(site+projectPath.replace('/zh-TW/','/ja/'));
  await saved(p);
  await expect(p.getByRole('complementary',{name:'シーンインスペクター'})).toBeVisible();
  const localizedProjectPath = new URL(p.url()).pathname;
  await p.getByRole('link',{name:'ギャラリーに戻る'}).click();
  await expect(p).toHaveURL(site+'/ja/video-studio');
  await expect(p.locator('a[href="'+localizedProjectPath+'"]')).toBeVisible();
  console.log('Changing the editor locale keeps the same local project and gallery');

  await timelineChecks(p,site);
  const {pulse,title}=await frameChecks(p,site);
  await propertyChecks(p,site);
  await inspectorSettingsChecks(p,site);
  const ai=await chatChecks(p,site,fake.state);
  const refreshRequests=fake.state.refreshRequests;
  const db=createClient({url:env.TURSO_DATABASE_URL});
  try {
    const result=await db.execute('UPDATE editor_session_refresh SET access_expires_at=0');
    assert.equal(result.rowsAffected,1);
    fake.state.expireAccessTokens();
  } finally { db.close(); }
  const renewed=await p.evaluate(async()=>Promise.all(['agent/usage','agent/models','subscriptions'].map(async path=>
    (await fetch('/api/v1/'+path)).status)));
  assert.deepEqual(renewed,[200,200,200]);
  assert.ok(fake.state.refreshRequests>refreshRequests);
  console.log('The browser session kept Flowcy access after its access token expired');
  const video=await storageChecks(p,site);
  await webmcpChecks(p,site);
  await context.close();context=await launch();
  const reopened=await context.newPage();await reopened.goto(pulse);await pixels(reopened,'Pulse',45);
  await reopened.goto(title);await pixels(reopened,'Title-delayed',45);
  await reopened.goto(video);await videoPixel(reopened,0,60);
  await reopened.goto(ai);await saved(reopened);assert.equal((await record(reopened)).scenes[0].layers.length,0);
  console.log('Saved geometry, title, video, playhead and undone AI changes survived a browser restart');
  await exportChecks(reopened,site);
  await debounceChecks(reopened,site);
} catch(error){console.error(logs);throw error;}
finally{await context?.close();child.kill();fake.server.closeAllConnections();fake.server.close();}
