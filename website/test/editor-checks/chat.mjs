import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {expect} from '@playwright/test';
import {saved,snap,snapChat,record,openExample,dialog,apply,pixels} from './helpers.mjs';

const prompt=p=>p.getByLabel('Prompt',{exact:true});
async function send(p,text) {await prompt(p).fill(text);await p.getByRole('button',{name:'Send',exact:true}).click();}
const complete=p=>expect(p.getByRole('button',{name:'Cancel',exact:true})).toHaveCount(0);
const refresh=p=>p.evaluate(()=>window.dispatchEvent(new Event('focus')));
async function promptAtTop(log,text) {
  const message=log.getByText(text,{exact:true});
  await expect.poll(async()=>{
    const [chat,prompt]=await Promise.all([log.boundingBox(),message.boundingBox()]);
    return chat && prompt ? Math.round(prompt.y-chat.y) : null;
  }).toBe(18);
}
async function openChats(p) {
  await p.getByRole('button',{name:'New chat',exact:true}).click();
  return p.getByRole('dialog',{name:'Flowcy chats'});
}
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
  const log=p.getByRole('log');
  const picker=p.getByRole('combobox',{name:'Flowcy model'});
  await picker.selectOption('local/quick');
  const first=state.turns.length;
  const stream=p.waitForResponse(r=>r.url().endsWith('/agent/chat'));
  state.mode='duplicate';await prompt(p).fill('Animate my opening title');await prompt(p).press('Enter');await complete(p);await saved(p);
  assert.equal(state.turns.length,first+2);
  assert.equal(state.turns[first].model,'local/quick');
  assert.deepEqual(state.turns[first].stream_options,{include_usage:true});
  const events=(await (await stream).text()).trim().split('\n').map(line=>JSON.parse(line));
  assert.deepEqual(events.at(-1),{type:'finish',usage:{inputTokens:1234,outputTokens:56,totalTokens:1290}});
  await expect(log.getByText('The opening title now rises into view.')).toBeVisible();
  await expect(log.getByText('Unexpected continuation')).toHaveCount(0);
  await expect(log.getByText('The sampled title stays legible through the closing frame.')).toBeVisible();
  await expect(log.getByText('1,290 tokens · 1,234 input · 56 output')).toBeVisible();
  await expect(p.getByText('Applied edits')).toBeVisible();
  const changes=p.getByRole('group',{name:'Completed scene operations'}).or(p.getByRole('region',{name:'Completed scene operations'}));
  const group=changes.locator('.ms-tool-group');
  await expect(group.locator(':scope > summary')).toHaveText('2 tool calls');
  await expect(group).not.toHaveAttribute('open');
  await group.locator(':scope > summary').click();
  await group.getByText('Edit Remotion files',{exact:true}).first().click();
  await expect(changes.getByText('Scene.tsx',{exact:true})).toBeVisible();
  const opening=await record(p);
  assert.match(opening.scenes[0].source.files['title.ts'],/Opening Title/);
  assert.deepEqual(opening.receipts.map(([id])=>id),['create-title','title-module']);
  const preview=p.getByLabel('Scene preview',{exact:true});
  await expect(preview.getByText('Opening Title',{exact:true})).toBeVisible();
  await p.getByRole('button',{name:'Play',exact:true}).click();
  await expect.poll(()=>preview.getAttribute('data-frame')).not.toBe('0');
  await p.getByRole('button',{name:'Pause',exact:true}).click();
  await p.getByRole('slider',{name:'Playhead'}).fill('120');
  await expect(preview).toHaveAttribute('data-frame','120');await saved(p);
  await snap(p,'scene-edit');await snapChat(p,'flowcy-chat');
  await usage.click();await expect(details).toBeVisible();await snap(p,'usage-popover');await snapChat(p,'flowcy-usage');
  await prompt(p).click();await expect(details).toHaveCount(0);
  await p.setViewportSize({width:390,height:844});
  await usage.click();await expect(details).toBeVisible();
  const bounds=await details.boundingBox();assert.ok(bounds.x>=0 && bounds.x+bounds.width<=390);
  await p.keyboard.press('Escape');await p.setViewportSize({width:1440,height:900});
  state.mode='confirm';await send(p,'Confirm the edit');await complete(p);
  assert.ok(state.turns.at(-1).messages.some(m=>m.role==='tool' && m.tool_call_id==='create-title'));
  assert.ok(!state.turns.at(-1).messages.some(m=>m.tool_calls?.some(call=>call.function.name==='finish')));
  await promptAtTop(log,'Confirm the edit');
  await log.evaluate(node=>{node.scrollTop=0;});
  const [chatBounds,promptBounds]=await Promise.all([log.boundingBox(),log.getByText('Confirm the edit',{exact:true}).boundingBox()]);
  assert.ok(promptBounds.y-chatBounds.y>18);
  state.mode='inspect';await send(p,'Inspect frame 17');await complete(p);
  await expect(log.getByText('Inspected frame 17')).toBeVisible();
  await expect(log.getByText('Frame 17 shows the title inside the canvas.')).toBeVisible();
  state.mode='duplicate';await send(p,'Replay');await complete(p);assert.equal((await record(p)).revision,1);
  state.mode='legacy-upstream';await send(p,'Legacy chat');await complete(p);
  assert.equal(state.turns.at(-1).modelId,'local/quick');
  await expect(log.locator('article').last().locator('.ms-turn-usage')).toHaveCount(0);
  for(const mode of ['interrupt','terminal','invalid','invalid-finish','late-error']){
    const start=state.turns.length;
    state.mode=mode;await send(p,mode);await complete(p);await expect(prompt(p)).toHaveValue(mode);
    assert.equal(state.turns.length,start+(mode.startsWith('invalid')?2:1));
    assert.equal((await record(p)).revision,1);
  }
  state.mode='manual';await send(p,'Another title');await expect.poll(()=>!!state.release).toBe(true);
  await promptAtTop(log,'Another title');
  await expect(p.getByRole('button',{name:'New chat',exact:true})).toBeDisabled();
  await expect(p.getByText('Preparing edits')).toBeVisible();
  const thinking=log.getByText('Thinking…',{exact:true});
  const pending=log.locator('.ms-tool-row[data-enter=true]').first();
  await expect(thinking).toHaveCSS('animation-name','ms-thinking-shimmer');
  await expect(pending).toHaveCSS('animation-name','ms-tool-enter');
  await snap(p,'proposed-edit');
  await p.emulateMedia({reducedMotion:'reduce'});
  await expect(thinking).toHaveCSS('animation-name','none');
  await expect(pending).toHaveCSS('animation-name','none');
  await p.emulateMedia({reducedMotion:'no-preference'});
  const d=await dialog(p,/^Timing/);await d.getByLabel('Duration (frames)',{exact:true}).fill('138');await d.getByLabel('Start frame').fill('12');
  await apply(d);state.release();await complete(p);await saved(p);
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
  await expect(preview.getByText('Background Demo',{exact:true})).toBeVisible();
  await saved(p);
  await expect(picker).toHaveValue('local/quick');
  const hello='update this to a hello world motion video';
  const start=state.turns.length;
  state.mode='hello-world';await send(p,hello);await complete(p);await saved(p);
  assert.equal(state.turns.length,start+3);
  const [original,retry,closing]=state.turns.slice(start);
  const [tool,finish]=original.tools.map(item=>item.function);
  const items=tool.parameters.properties.files.items;
  assert.equal(tool.name,'edit_remotion_files');
  assert.equal(finish.name,'finish');
  assert.deepEqual(finish.parameters.required,['message']);
  assert.equal(items.type,'object');
  assert.deepEqual(items.required,['path','source']);
  assert.deepEqual(closing.tools.map(tool=>tool.name),['review_frame']);
  assert.equal(closing.messages[0].content.filter(part=>part.type==='image').length,3);
  const corrected=JSON.parse(retry.messages.at(-1).content);
  assert.equal(corrected.prompt,hello);
  assert.match(corrected.correction,/Studio could not compile/);
  const edited=await record(p);
  assert.equal(edited.revision,1);
  assert.deepEqual(edited.receipts.map(([id])=>id),['hello-world']);
  assert.match(edited.scenes[0].source.files['RenderComp/BokehCircles.tsx'],/label: "Hello World"/);
  await expect(preview.getByText('Hello World',{exact:true})).toBeVisible();
  await expect(prompt(p)).toHaveValue('');
  await expect(log.getByText('The sampled title stays legible through the closing frame.')).toBeVisible();
  const retryUsage='2,580 tokens · 2,468 input · 112 output';
  await expect(log.getByText(retryUsage)).toBeVisible();

  await prompt(p).fill('Draft for the first chat');
  const newChat=await openChats(p);
  await newChat.getByRole('button',{name:'New chat',exact:true}).click();
  await expect(log.getByText('Ask Flowcy',{exact:true})).toBeVisible();
  await expect(prompt(p)).toHaveValue('');
  await expect(preview.getByText('Hello World',{exact:true})).toBeVisible();
  const secondPrompt='Give this title a new opening';
  state.mode='new-chat-edit';await send(p,secondPrompt);await complete(p);await saved(p);
  await expect(preview.getByText('Opening in a new chat',{exact:true})).toBeVisible();
  assert.equal(state.turns.at(-2).messages.length,1);
  assert.deepEqual((await record(p)).conversation.map(turn=>turn.messages[0].content),[secondPrompt]);
  const earlier=await openChats(p);
  await earlier.getByRole('button',{name:hello,exact:true}).click();
  await expect(log.getByText(hello,{exact:true})).toBeVisible();
  await expect(prompt(p)).toHaveValue('Draft for the first chat');
  await p.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(preview.getByText('Hello World',{exact:true})).toBeVisible();
  await p.getByRole('button',{name:'Undo',exact:true}).click();
  await expect(preview.getByText('Background Demo',{exact:true})).toBeVisible();
  await saved(p);await p.reload();await saved(p);
  await expect(log.getByText(hello,{exact:true})).toBeVisible();
  await expect(log.getByText(retryUsage)).toBeVisible();
  const later=await openChats(p);
  await snap(p,'flowcy-new-chat');
  await later.getByRole('button',{name:secondPrompt,exact:true}).click();
  await expect(log.getByText(secondPrompt,{exact:true})).toBeVisible();
  await expect(log.getByText(hello,{exact:true})).toHaveCount(0);
  const beforeFallback=state.turns.length;
  state.mode='summary-error';await send(p,'Use a fallback title');await complete(p);await saved(p);
  assert.equal(state.turns.length,beforeFallback+2);
  await expect(preview.getByText('Fallback title',{exact:true})).toBeVisible();
  await expect(log.getByText('I updated the Remotion source and compiled the scene.')).toBeVisible();
  await expect(log.getByText('Flowcy could not complete the visual review.')).toBeVisible();
  state.mode='normal';
  console.log('Simulated Flowcy chat, scene edit recovery, receipts and undo checks passed');
  return ai;
}
