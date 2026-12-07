import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {chromium,firefox,webkit} from '@playwright/test';
import {assetBase} from '@motionswift/wasm';
import {frameChecks} from './editor-checks/frames.mjs';

const target=new URL(process.argv[2]);
if(target.protocol!=='https:') throw Error('Supply an HTTPS preview origin');
const engine={chromium,firefox,webkit}[process.env.EDITOR_BROWSER || 'chromium'];
const browser=await engine.launch({channel:engine===chromium ? process.env.BROWSER_CHANNEL : undefined});
console.log('Browser',engine.name(),browser.version());
try {
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  if(process.env.EDITOR_PREVIEW_COOKIES) {
    // Optional curl cookie jar issued by the deployment host for this test session.
    const jar=readFileSync(process.env.EDITOR_PREVIEW_COOKIES,'utf8').split('\n');
    for(const row of jar) {
      const [host,,path,secure,,name,value]=row.replace(/^#HttpOnly_/,'').split('\t');
      if(host===target.hostname && name && value) await context.addCookies([{domain:host,path,secure:secure==='TRUE',name,value}]);
    }
  }
  const path=fileURLToPath(new URL('assets/renderer.wasm',import.meta.resolve('@motionswift/wasm')));
  const sha256=b=>createHash('sha256').update(b).digest('hex');
  const remote=await context.request.get(new URL(assetBase+'renderer.wasm',target).href);
  assert.equal(remote.status(),200);
  assert.equal(sha256(await remote.body()),sha256(readFileSync(path)));
  console.log('Deployed WASM SHA-256',sha256(readFileSync(path)));
  const p=await context.newPage();await frameChecks(p,target.origin);
}finally{await browser.close();}
