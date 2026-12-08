import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {expect} from '@playwright/test';
import {PNG} from '../../../tests/node_modules/pngjs/lib/png.js';
import {comparePixels} from '../../../tests/tools/compare.mjs';

export const website=fileURLToPath(new URL('../../',import.meta.url));
export const fixture=path.resolve(website,'../tests/browser-package');
const captures=process.env.EDITOR_SCREENSHOT_DIR || path.join(website,'test-results/editor');
mkdirSync(captures,{recursive:true});
export const snap=(p,name)=>p.screenshot({path:path.join(captures,name+'.png'),fullPage:true});
export const snapChat=(p,name)=>p.getByRole('complementary',{name:'Flowcy chat'}).screenshot({path:path.join(captures,name+'.png')});
export const saved=p=>expect(p.locator('[data-save]')).toHaveAttribute('data-save','saved');
export const record=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('motionswift.project.v1.'+location.pathname.split('/').at(-1))));
export const savedPlayhead=(p,frame)=>expect.poll(async()=>(await record(p))?.playhead).toBe(frame);
export async function draw(p,n) {
  await p.getByRole('slider',{name:'Playhead'}).fill(String(n));
  await expect(p.locator('canvas')).toHaveAttribute('data-frame',String(n));
}
export async function pixels(p,name,frame) {
  await draw(p,frame);await saved(p);
  await savedPlayhead(p,frame);
  await expect(p.locator('canvas')).toHaveAttribute('data-revision',String((await record(p)).revision));
  const url=await p.locator('canvas').evaluate(c=>c.toDataURL());
  const actual=PNG.sync.read(Buffer.from(url.split(',')[1],'base64'));
  const expected=PNG.sync.read(readFileSync(path.join(fixture,'references',name+'-'+frame+'.png')));
  const result=comparePixels(expected,actual);
  assert.ok(result.pass,name+' at '+frame+': '+result.different+' changed RGBA pixels');
}
export async function openExample(p,site,name) {
  await p.goto(site+'/video-studio');
  await p.getByRole('button',{name:name==='Blank'?'Blank project':'Open example '+name,exact:name!=='Blank'}).click();
  await saved(p);await expect(p.locator('canvas')).toHaveAttribute('data-frame','0');
  return p.url();
}
export async function dialog(p,button) {await p.getByRole('button',{name:button}).click();return p.getByRole('dialog');}
export const apply=d=>d.getByRole('button',{name:'Apply',exact:true}).click();
export async function rename(p,text){const d=await dialog(p,'Rename project');await d.getByLabel('Name',{exact:true}).fill(text);await apply(d);}
