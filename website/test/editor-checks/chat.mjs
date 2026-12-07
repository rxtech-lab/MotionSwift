import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {expect} from '@playwright/test';
import {saved,snap,snapChat,record,openExample,dialog,apply,draw,pixels} from './helpers.mjs';

const prompt=p=>p.getByLabel('Prompt',{exact:true});
async function send(p,text) {await prompt(p).fill(text);await p.getByRole('button',{name:'Send',exact:true}).click();}
const complete=p=>expect(p.getByRole('button',{name:'Cancel',exact:true})).toHaveCount(0);
const refresh=p=>p.evaluate(()=>window.dispatchEvent(new Event('focus')));
async function checkContract(context,site) {
  if(!process.env.POSTMAN_EDITOR_CLI) return;
  const dir=await mkdtemp(path.join(tmpdir(),'ms-http-contract-'));
  try {
    const cookie=(await context.cookies(site)).find(c=>c.name==='ms_editor_session');
    const env=path.join(dir,'local.json');
    await writeFile(env,JSON.stringify({name:'Local editor fixture',values:[
      {key:'site',value:site,enabled:true},{key:'fixtureSession',value:cookie.value,enabled:true},
    ]}),{mode:0o600});
    const collection=fileURLToPath(new URL('./flowcy.postman_collection.json',import.meta.url));
    const {stdout}=await promisify(execFile)(process.env.POSTMAN_EDITOR_CLI,['collection','run',collection,'-e',env,'--no-report-events']);
    console.log(stdout);
  } finally {await rm(dir,{recursive:true,force:true});}
}
export async function chatChecks(p,site,state) {
  await openExample(p,site,'Pulse');
  await prompt(p).fill('Animate my opening title');
  await p.getByRole('link',{name:'Sign in to Flowcy'}).click();
  await expect(prompt(p)).toHaveValue('Animate my opening title');
  await expect(p.getByText('Flowcy chat requires a subscription.')).toBeVisible();
  const pos=await dialog(p,/^Position/);await pos.getByLabel('X position').fill('96');await apply(pos);
  await pixels(p,'Pulse-x96',45);await snap(p,'subscription');
  const subscription=await p.evaluate(async()=>JSON.stringify(await(await fetch('/api/v1/subscriptions')).json()));
  assert.equal(subscription,'{"tier":"free"}');
  const context=p.context();
  await context.route(/^https:\/\/checkout\.motion\.test\//,r=>r.fulfill({contentType:'text/html',body:'<p>Simulated subscription checkout</p>'}));
  const checkout=context.waitForEvent('page');
  await p.getByRole('button',{name:'Purchase subscription'}).click();
  const payment=await checkout;await payment.waitForURL('https://checkout.motion.test/session');await payment.close();
  state.tier='plus';await refresh(p);
  const usage=p.getByRole('button',{name:/Five-hour usage/});
  const details=p.getByRole('dialog',{name:'Flowcy usage'});
  await expect(usage).toHaveAccessibleName(/40%/);
  await expect(details).toHaveCount(0);
  await usage.click();
  await expect(details.getByText('Unlimited',{exact:true})).toBeVisible();
  await expect(details.getByText('No allowance',{exact:true})).toBeVisible();
  await expect(details.getByText('Seven days')).toBeVisible();
  await expect(details.getByText('Thirty days')).toBeVisible();
  await expect(details.locator('time')).toHaveCount(3);
  await p.keyboard.press('Escape');await expect(details).toHaveCount(0);await expect(usage).toBeFocused();
  const clean=await p.evaluate(async()=>Promise.all(['agent/usage','agent/models','subscriptions'].map(async path=>(await fetch('/api/v1/'+path)).text())));
  assert.doesNotMatch(clean.join(''),/micro_usd|pricing|remaining|stripeCustomerId|fixture-account|agent_cost/);
  await checkContract(context,site);
  const ai=await openExample(p,site,'Blank');
  const picker=p.getByRole('combobox',{name:'Flowcy model'});
  await picker.selectOption('local/quick');
  state.mode='duplicate';await prompt(p).fill('Animate my opening title');await prompt(p).press('Enter');await complete(p);await saved(p);
  assert.equal(state.turns.at(-1).modelId,'local/quick');
  await expect(p.getByText('Applied scene change')).toBeVisible();
  const changes=p.getByRole('group',{name:'Completed scene operations'}).or(p.getByRole('region',{name:'Completed scene operations'}));
  await changes.getByText('Create text layer',{exact:true}).click();
  await expect(changes.getByText(/Opening Title.*60 frames/)).toBeVisible();
  assert.equal((await record(p)).scenes.at(-1).layers.length,1);
  await p.getByRole('button',{name:'Play',exact:true}).click();
  await expect.poll(()=>p.locator('canvas').getAttribute('data-frame')).not.toBe('90');
  await p.getByRole('button',{name:'Pause',exact:true}).click();await draw(p,120);await saved(p);
  await snap(p,'scene-edit');await snapChat(p,'flowcy-chat');
  await usage.click();await expect(details).toBeVisible();await snap(p,'usage-popover');await snapChat(p,'flowcy-usage');
  await prompt(p).click();await expect(details).toHaveCount(0);
  await p.setViewportSize({width:390,height:844});
  await usage.click();await expect(details).toBeVisible();
  const bounds=await details.boundingBox();assert.ok(bounds.x>=0 && bounds.x+bounds.width<=390);
  await p.keyboard.press('Escape');await p.setViewportSize({width:1440,height:900});
  state.mode='confirm';await send(p,'Confirm the edit');await complete(p);
  assert.ok(state.turns.at(-1).messages.some(m=>m.role==='tool' && m.content[0].toolCallId==='create-title'));
  state.mode='duplicate';await send(p,'Replay');await complete(p);assert.equal((await record(p)).revision,1);
  for(const mode of ['interrupt','terminal','invalid','late-error']){
    state.mode=mode;await send(p,mode);await complete(p);await expect(prompt(p)).toHaveValue(mode);
    assert.equal((await record(p)).revision,1);
  }
  state.mode='manual';await send(p,'Another title');await expect.poll(()=>!!state.release).toBe(true);
  await expect(p.getByText('Proposed scene change')).toBeVisible();await snap(p,'proposed-edit');
  const d=await dialog(p,/^Timing/);await d.getByLabel('Start frame').fill('12');await apply(d);state.release();await complete(p);await saved(p);
  assert.equal((await record(p)).scenes.at(-1).layers[0].from,12);
  await expect(p.getByRole('alert').filter({hasText:'project changed'})).toBeVisible();
  for(const [mode,message,code] of [
    ['allowance','Insufficient allowance','allowance_insufficient'],['general','Insufficient allowance','allowance_insufficient'],
    ['rate','Too many requests','rate_limited'], ['legacy-tools','Flowcy rejected this scene-edit request','invalid_chat'],
    ['unavailable-model','This model is unavailable for chat','model_unavailable'],['too-large','request size limit','request_too_large'],
    ['admission-outage','could not check whether this request can start','admission_unavailable'],
  ]){
    state.mode=mode;const response=p.waitForResponse(r=>r.url().endsWith('/agent/chat'));await send(p,'Try '+mode);
    const payload=await(await response).json();assert.equal(payload.code,code);assert.doesNotMatch(JSON.stringify(payload),/Raw billing|amount|micro_usd/);
    await expect(p.getByText(new RegExp(message))).toBeVisible();await complete(p);await expect(prompt(p)).toHaveValue('Try '+mode);
    if(mode==='allowance'){await expect(p.getByText('40%',{exact:true})).toBeVisible();await snap(p,'allowance');}
  }
  state.meter='unlimited';await refresh(p);await expect(usage).toHaveAccessibleName(/Unlimited/);
  await expect(usage.locator('.ms-usage-infinity')).toBeVisible();
  state.meter='missing';await refresh(p);await expect(usage).toHaveAccessibleName(/Unavailable/);
  state.meter='outage';await refresh(p);await expect(p.getByText('Usage meters are temporarily unavailable.')).toBeVisible();
  await p.getByRole('button',{name:'Undo',exact:true}).click();await saved(p);assert.equal((await record(p)).scenes.at(-1).layers[0].from,0);
  await p.getByRole('button',{name:'Undo',exact:true}).click();await saved(p);assert.equal((await record(p)).scenes[0].layers.length,0);
  state.tier='outage';await refresh(p);await expect(p.getByText('Subscription status is temporarily unavailable.')).toBeVisible();
  await p.reload();await saved(p);assert.equal((await record(p)).scenes[0].layers.length,0);
  await expect(p.getByRole('log').getByText('Animate my opening title',{exact:true})).toBeVisible();
  state.tier='plus';state.meter='normal';await refresh(p);await expect(picker).toHaveValue('local/quick');
  await p.goto(site+'/editor/new?example=BokehCircles');
  const preview=p.getByLabel('Scene preview',{exact:true});
  await expect(preview.getByText('Background Demo',{exact:true})).toBeVisible();
  await saved(p);
  await expect(picker).toHaveValue('local/quick');
  const hello='update this to a hello world motion video';
  const start=state.turns.length;
  state.mode='hello-world';await send(p,hello);await complete(p);await saved(p);
  assert.equal(state.turns.length,start+2);
  const [original,retry]=state.turns.slice(start);
  const [tool]=original.tools;
  const items=tool.inputSchema.properties.operations.items;
  assert.equal(tool.name,'apply_scene_edit');
  assert.equal(items.type,'object');
  assert.deepEqual(items.required,['op']);
  assert.equal(items.properties.op.type,'string');
  assert.ok(items.properties.op.enum.includes('set_text') && !items.properties.op.enum.includes('replace_scene'));
  const corrected=JSON.parse(retry.messages.at(-1).content);
  assert.equal(corrected.prompt,hello);
  assert.match(corrected.correction,/Unsupported scene operation/);
  const edited=await record(p);
  assert.equal(edited.revision,1);
  assert.deepEqual(edited.receipts.map(([id])=>id),['hello-world']);
  assert.equal(edited.scenes[0].layers.find(layer=>layer.kind==='text').entrance,'rise');
  await expect(preview.getByText('Hello World',{exact:true})).toBeVisible();
  await expect(prompt(p)).toHaveValue('');
  await p.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(preview.getByText('Background Demo',{exact:true})).toBeVisible();
  state.mode='normal';
  console.log('Simulated Flowcy chat, scene edit recovery, receipts and undo checks passed');
  return ai;
}
