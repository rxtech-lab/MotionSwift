import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,webkit} from '@playwright/test';
import {PNG} from '../../tests/node_modules/pngjs/lib/png.js';
import {comparePixels} from '../../tests/tools/compare.mjs';

const website = fileURLToPath(new URL('../',import.meta.url));
const fixture = path.resolve(website,'../tests/browser-package');
const dir = mkdtempSync(path.join(tmpdir(),'ms-next-consumer-'));
const spec = process.argv[2];
if (!spec) throw Error('Supply an absolute candidate archive or an exact public version');
const deps = JSON.parse(readFileSync(path.join(website,'package.json'),'utf8')).dependencies;
writeFileSync(path.join(dir,'package.json'), JSON.stringify({name:'ms-consumer',private:true,type:'module',
  dependencies:Object.fromEntries(['next','react','react-dom'].map(key=>[key,deps[key]]))}));
cpSync(path.join(fixture,'app'),path.join(dir,'app'),{recursive:true});
execFileSync('npm',['install','--no-audit','--no-fund','--save-exact',spec.startsWith('/') ? spec : '@motionswift/wasm@'+spec],
  {cwd:dir,stdio:'inherit'});
execFileSync(process.execPath,['--input-type=module','-e',"import {copyAssets} from '@motionswift/wasm/assets'; await copyAssets('public')"],{cwd:dir});
const next = path.join(dir,'node_modules/next/dist/bin/next');
execFileSync(process.execPath,[next,'build'],{cwd:dir,stdio:'inherit'});
const socket = createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port = socket.address().port;
await new Promise(done=>socket.close(done));
const server = spawn(process.execPath,[next,'start','-H','127.0.0.1','-p',String(port)],{cwd:dir,stdio:'inherit'});
let browser;
try {
  const origin = 'http://127.0.0.1:'+port;
  for(let i=0;i<150;i++) {
    try { if ((await fetch(origin)).ok) break; } catch {}
    await delay(200);
  }
  for (const name of (process.env.EDITOR_BROWSERS || 'chromium').split(',')) {
    const engine={chromium,webkit}[name];
    if(!engine) throw Error('Unknown browser '+name);
    browser = await engine.launch({channel:name==='chromium'?process.env.BROWSER_CHANNEL:undefined});
    console.log('Browser',name,browser.version());
    const page = await browser.newPage();
    await page.goto(origin);
    await page.getByText('Frame ready',{exact:true}).waitFor({timeout:20000});
    const cases = [
      ...[89,0,45,15].flatMap(frame => [['Pulse','Pulse',frame,{}],['Pulse','Pulse-x96',frame,{x:96}]]),
      ['Title','Title',15,{}], ['Title','Title-edited',15,{text:'Cut Two'}],
      ...[15,45].map(frame=>['Title','Title-delayed',frame,{from:30,duration:60}]),
    ];
    for (const [example, name, frame, patch] of cases) {
      const url = await page.evaluate(args => window.sampleMotionFrame(...args), [example,frame,patch]);
      const actual = PNG.sync.read(Buffer.from(url.split(',')[1],'base64'));
      const expected = PNG.sync.read(readFileSync(path.join(fixture,'references',name+'-'+frame+'.png')));
      const result = comparePixels(expected,actual);
      console.log(name,frame,result.different+'/'+result.pixels,(result.diffRatio*100).toFixed(3)+'%');
      assert.ok(result.pass, 'Native CPU comparison exceeded 0.3%');
    }
    await browser.close();
    browser=null;
  }
} finally { await browser?.close(); server.kill(); }
