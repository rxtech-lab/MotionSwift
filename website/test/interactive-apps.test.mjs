import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {database} from '../lib/db.mjs';
import {appProject,validateDefinition} from '../lib/apps/definition.mjs';
import {changeAnswer,completeLookup,createRun,readyForPreview,validateStep} from '../lib/apps/run.mjs';
import {calendarCells,neonApp,yearWrapDefinition} from '../lib/apps/templates.mjs';
import {createLink,ownedApps,publicAddress,publicExamples,publicVersion,revokeLink,saveApp,saveYearWrap,sharedVersion,submitReview,withdrawVersion,withdrawYearWrap} from '../lib/apps/store.mjs';

const temp = mkdtempSync(path.join(tmpdir(),'ms-app-store-'));
process.env.TURSO_DATABASE_URL = 'file:'+path.join(temp,'apps.db');
const db = database();
await db.executeMultiple(readFileSync(new URL('../migrations/004_interactive_apps.sql',import.meta.url),'utf8'));
after(() => {db.close();rmSync(temp,{recursive:true,force:true});});

test('only compatible controls and reachable ordered steps may be applied',() => {
  const app = validateDefinition(neonApp);
  const run = createRun(app);
  assert.equal(appProject(app,changeAnswer(app,run,'text','OPEN LATE').answers).values.text,'OPEN LATE');
  assert.throws(() => validateDefinition({...app,bindings:[{field:'text',target:'glow'}]}),/incompatible/);
  assert.throws(() => validateDefinition({...app,steps:[{...app.steps[0],next:'missing'}]}),/Step destinations/);
  assert.throws(() => validateDefinition({...app,scene:{...app.scene,script:'document.cookie'}}));
});

test('lookup responses match the active request and changed inputs invalidate only their dependencies',() => {
  const app = validateDefinition(yearWrapDefinition());
  let state = changeAnswer(app,createRun(app),'username','first');
  const first = {id:randomUUID(),step:'account',username:'first',year:null};
  state.request = first;
  state = changeAnswer(app,state,'username','second');
  const second = {id:randomUUID(),step:'account',username:'second',year:null};
  state.request = second;
  const stale = {requestId:first.id,username:'first',year:null,result:{login:'first'}};
  assert.equal(completeLookup(app,state,first,stale),state);
  assert.equal(completeLookup(app,state,first,{...stale,result:null,error:'late failure'}),state);
  state = completeLookup(app,state,second,{requestId:second.id,username:'second',year:null,result:{login:'second'}});
  assert.equal(state.results.profile.login,'second');
  assert.equal(readyForPreview(app,state),false);
  state = changeAnswer(app,state,'year','2024');
  const year = {id:randomUUID(),step:'year',username:'second',year:2024};
  state.request = year;
  state = completeLookup(app,state,year,{requestId:year.id,username:'second',year:2024,
    result:{total:0,cells:calendarCells(2024)}});
  assert.equal(readyForPreview(app,state),true);
  assert.equal(state.results.activity.cells.length,366);
  state = changeAnswer(app,state,'year','2025');
  assert.equal(state.results.profile.login,'second');
  assert.equal(state.results.activity,undefined);
  assert.equal(readyForPreview(app,state),false);
  state = changeAnswer(app,state,'username','unknown');
  assert.equal(state.results.profile,undefined);
});

test('private ownership, version-pinned links and publication survive independent edits and revocation',async () => {
  const first = await saveApp('owner',null,neonApp);
  assert.equal(await ownedApps('stranger',first.appId),null);
  assert.equal(await saveApp('stranger',first.appId,neonApp),null);
  assert.equal(await publicVersion(first.id),null);
  const link = await createLink('owner',first.id);
  assert.equal(await createLink('stranger',first.id),null);
  const token = link.url.split('/').at(-1);
  const original = await sharedVersion(token);
  const runA = changeAnswer(original.definition,createRun(original.definition),'text','HELLO');
  const runB = createRun((await sharedVersion(token)).definition);
  assert.equal(runA.answers.text,'HELLO');
  assert.equal(runB.answers.text,'OPEN');

  let resolve;
  let started;
  const admitted = new Promise(done => {started = done;});
  const review = submitReview(first.id,'v1',() => {started();return new Promise(done => {resolve = done;});});
  await admitted;
  assert.equal(await publicVersion(first.id),null);
  const revised = await saveApp('owner',first.appId,{...neonApp,title:'Revised'});
  const third = await saveApp('owner',first.appId,{...neonApp,title:'Inconclusive'});
  assert.equal((await sharedVersion(token)).id,first.id);
  resolve({status:'approved',reason:'Reviewed',poster:'poster'});
  assert.equal((await review).status,'approved');
  assert.equal((await publicVersion(first.id)).definition.title,neonApp.title);
  await submitReview(revised.id,'v1',async () => ({status:'rejected',reason:'Prohibited listing'}));
  await submitReview(third.id,'v1',async () => ({status:'pending',reason:'Could not inspect asset'}));
  assert.deepEqual((await publicExamples()).map(item => item.id),[first.id]);
  assert.equal(await publicVersion(revised.id),null);
  assert.equal(await publicVersion(third.id),null);
  await withdrawVersion(first.id);
  assert.equal(await publicVersion(first.id),null);
  assert.ok(await sharedVersion(token));
  assert.equal(await revokeLink('stranger',first.id,link.id),false);
  assert.equal(await revokeLink('owner',first.id,link.id),true);
  assert.equal(await sharedVersion(token),null);
});

test('review submits the pinned definition and rendered evidence and requires explicit approval',async () => {
  const {reviewApp} = await import('../lib/apps/review.mjs');
  const policy = {
    APP_REVIEW_MODEL:'fixture/reviewer',
    APP_REVIEW_POLICY_ID:'test-1',
    APP_REVIEW_POLICY:'Reject any promotion of targeted harassment.',
  };
  const before = Object.fromEntries(Object.keys(policy).map(key => [key,process.env[key]]));
  Object.assign(process.env,policy);
  try {
    const version = {id:randomUUID(),definition:yearWrapDefinition()};
    const signal = new AbortController().signal;
    const results = [
      [{decision:'approved',reason:'Reviewed all evidence.',reviewedAllContent:true},'approved'],
      [{decision:'approved',reason:'Unable to inspect a frame.',reviewedAllContent:false},'pending'],
      [{decision:'rejected',reason:'The listing promotes harassment.',reviewedAllContent:true},'rejected'],
      [{decision:'inconclusive',reason:'Unreadable.',reviewedAllContent:false},'pending'],
    ];
    for (const [output,status] of results) {
      const result = await reviewApp(version,signal,{generate:async request => {
        assert.equal(request.model,'fixture/reviewer');
        assert.ok(request.system.includes(policy.APP_REVIEW_POLICY));
        const [text,...images] = request.messages[0].content;
        assert.equal(JSON.parse(text.text).version,version.id);
        assert.equal(images.length,6);
        assert.ok(images.every(({data,mediaType}) => mediaType === 'image/png' && data.length > 1000));
        return {output};
      }});
      assert.equal(result.status,status);
      assert.equal(!!result.poster,status === 'approved');
    }
    assert.equal((await reviewApp(version,signal,{generate:async () => {throw Error('timeout');}})).status,'pending');
  } finally {
    for (const [key,value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('only usable year choices and defaults can reach the Year Wrap export step',() => {
  const candidate = yearWrapDefinition();
  const field = candidate.steps[1].fields[0];
  const withYears = (...values) => {
    const definition = structuredClone(candidate);
    definition.steps[1].fields[0] = {...field,type:'Choice',initial:values[0],options:values.map(value => ({value,label:value}))};
    return definition;
  };
  for (const values of [['never','later'],['2024','2007'],['2024','9999']]) {
    assert.throws(() => validateDefinition(withYears(...values)),/valid year/);
  }
  assert.throws(() => validateDefinition({...neonApp,steps:[{...neonApp.steps[0],fields:[
    neonApp.steps[0].fields[0],{...neonApp.steps[0].fields[1],initial:0,max:10,step:20},
  ]}]}),/step within/);
  field.initial = 'never';
  assert.throws(() => validateDefinition(candidate),/valid default GitHub year/);
  const definition = validateDefinition(withYears('2024','2025'));
  let run = changeAnswer(definition,createRun(definition),'username','zero-account');
  for (const lookup of [
    {step:'account',year:null,result:{login:'zero-account'}},
    {step:'year',year:2024,result:{total:0,cells:calendarCells(2024)}},
  ]) {
    assert.equal(validateStep(definition.steps[run.step],run.answers),'');
    const request = {id:randomUUID(),step:lookup.step,username:'zero-account',year:lookup.year};
    run.request = request;
    run = completeLookup(definition,run,request,{...request,requestId:request.id,result:lookup.result});
  }
  assert.ok(readyForPreview(definition,run));
  assert.equal(run.results.activity.total,0);
  assert.equal(definition.steps[run.step].id,'shape');
});

test('published Year Wrap addresses and soundtrack access are revision pinned',async () => {
  const {handleApps} = await import('../lib/apps/http.mjs');
  const {wrapId} = await import('../lib/apps/templates.mjs');
  const schedule = {start:0,trimStart:0,trimEnd:9,fadeIn:.15,fadeOut:.6};
  const original = {bucket:'fixture-first',assetId:'track.wav',version:'first',...schedule};
  const replacement = {bucket:'fixture-second',assetId:'new.wav',version:'second',...schedule};
  const one = await saveYearWrap(original);
  assert.equal((await saveYearWrap(original)).id,one.id);
  assert.equal(await publicAddress(wrapId),null);
  await submitReview(one.id,'test-policy',async () => ({status:'approved',reason:'Ready'}));
  const two = await saveYearWrap(replacement);
  assert.equal(await publicAddress(wrapId),one.id);
  await submitReview(two.id,'test-policy',async () => ({status:'approved',reason:'Ready'}));
  assert.equal(await publicAddress(wrapId),two.id);
  assert.deepEqual((await publicVersion(one.id)).definition.soundtrack,original);
  assert.deepEqual((await publicVersion(two.id)).definition.soundtrack,replacement);
  assert.equal((await publicExamples())[0].id,two.id);
  assert.equal((await publicExamples()).some(item => item.id === one.id),false);
  assert.equal(await withdrawYearWrap(one.id),true);
  assert.equal(await publicAddress(one.id),null);
  const response = await handleApps(new Request('https://test.invalid/api/apps/'+one.id+'/soundtrack?public=1'),[one.id,'soundtrack']);
  assert.equal(response.status,404);
});
