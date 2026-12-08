import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {getRun,getWinner,storeReport,observePull,history,getSummary} from '../lib/store.mjs';
import {change,compareRuns} from '../lib/compare.mjs';
import {readJSON} from '../lib/http.mjs';
import {canonical,validateSource} from '../lib/schema.mjs';
import {captureSuites,checkpoint} from '../../tests/perf/report-capture.mjs';
import {fixture,mainFixture,pullInfo,localDatabase,repo,row,sha} from './fixtures.mjs';

test('all attempt links survive reversed uploads, older reruns, replays and conflicts',async t => {
  const db = await localDatabase(t), write = r => storeReport(r,db);
  await write(mainFixture());
  const winner = fixture();
  await write(winner);
  await write(fixture({attempt:1,time:8.2,outcome:'failure'}));
  await write(fixture({id:8450,number:8099,time:23}));
  const scope = 'pr/27/' + sha('c');
  assert.equal((await getWinner(scope,db)).id,'8103-2');
  assert.equal((await getWinner('workflow/8103',db)).id,'8103-2');
  assert.deepEqual((await history(27,db)).map(r => r.id),['8103-2','8103-1','8450-2']);
  assert.equal((await observePull(pullInfo(),db)).id,'8103-2');
  const pending = {...pullInfo('e'),updatedAt:'2026-12-07T11:00:00Z'};
  assert.equal(await observePull(pending,db),null);
  assert.equal((await getSummary(db)).pulls[0].run,null);
  assert.equal(await observePull(pullInfo(),db),null);
  const counts = async () => (await db.execute('SELECT (SELECT COUNT(*) FROM attempts) AS attempts,(SELECT COUNT(*) FROM measurements) AS timings')).rows[0];
  const before = await counts();
  assert.deepEqual(await write(JSON.parse(canonical(winner))),{id:'8103-2',replay:true});
  await assert.rejects(write({...winner,title:'Changed'}),e => e.status === 409);
  await assert.rejects(write({...winner,version:2}),e => e.status === 400);
  assert.deepEqual(await counts(),before);
  assert.deepEqual((await getRun('8103-2',db)).suites,winner.suites);
  assert.equal((await getRun('8103-1',db)).suites[0].measurements[0].value,8.2);
  assert.equal((await getRun('8450-2',db)).suites[0].measurements[0].value,23);
});
test('selects compatible main from the base, then a dated predecessor, and pins that decision',async t => {
  const db = await localDatabase(t);
  await storeReport(mainFixture(),db);
  await storeReport(fixture({id:9500,number:8101,pr:null,base:'a',head:'e',tested:'e',time:9,day:6}),db);
  await storeReport(fixture({id:8101,attempt:1}),db);
  await storeReport(fixture({id:8102,base:'f'}),db);
  await storeReport(fixture({id:8103,cpu:'Intel Core i7'}),db);
  await storeReport(fixture({id:8104,number:8200,head:'f',tested:'f',pr:null,day:6,time:5}),db);
  const exact = await getRun('8101-1',db), earlier = await getRun('8102-2',db), different = await getRun('8103-2',db);
  assert.deepEqual([exact.baselineReason,exact.baselineId,exact.headline.text],['base','8100-1','2 seconds faster (20%)']);
  assert.deepEqual([earlier.baselineReason,earlier.baselineId],['earlier','9500-2']);
  assert.equal(different.baselineId,null);
  assert.equal(different.headline.text,'8 s · No matching main run');
  assert.equal((await getWinner('main',db)).id,'8104-2');
});
test('rejects malformed optional report fields before creating an attempt', async t => {
  const db = await localDatabase(t);
  for (const field of ['machine', 'settings', 'reason', 'measurement reason']) {
    const report = fixture();
    const measured = report.suites[0];
    const empty = report.suites.find(suite => suite.outcome === 'skipped');
    if (field === 'measurement reason') measured.measurements[0].reason = 7;
    else if (field === 'reason') measured.reason = 7;
    else empty[field] = 7;
    await assert.rejects(storeReport(report, db), error => error.status === 400);
  }
  assert.deepEqual(await history(27, db), []);
});
test('pairs zeros, missing suites, unavailable and failed rows, and incompatible settings',() => {
  const base = mainFixture(), candidate = fixture();
  const groups = compareRuns(base,candidate);
  assert.deepEqual(groups.map(g => g.rows[0].change.label),['2 seconds faster (20%)','2 ms slower','Baseline only','Candidate only','No change']);
  assert.equal(groups[1].rows[0].leftText,'0 ms');
  assert.equal(groups[1].rows[0].change.pct,null);
  assert.equal(groups[2].rows[0].rightText,'Suite missing');
  assert.equal(groups[3].rows[0].leftText,'Not in run');
  assert.equal(groups[4].rows[0].change.signed,'0 ms');
  assert.equal(groups.flatMap(s => s.totals).reduce((n,t) => n+t.count,0),3);
  assert.equal(change(8,10,'s').label,'2 seconds slower (25%)');
  candidate.suites[0].machine='Intel Core i7';
  assert.equal(compareRuns(base,candidate)[0].rows[0].reason,'Different machine classes');
  candidate.suites[0].machine=base.suites[0].machine;
  for (const [key,value,reason] of [['config','debug','Different settings'],['statistic','maximum','Different statistics'],['unit','ms','Different units']]) {
    const copy=structuredClone(candidate);
    copy.suites[0].measurements[0][key]=value;
    const g=compareRuns(base,copy)[0];
    assert.equal(g.rows[0].reason,reason);
    assert.equal(g.rows[0].change.label,'No comparison');
    assert.equal(g.totals.length,0);
  }
  for (const [outcome,label] of [['unavailable','Unavailable'],['failed','Failed']]) {
    candidate.suites[0]={id:'short',outcome,reason:label,measurements:[]};
    assert.equal(compareRuns(base,candidate)[0].rows[0].rightText,label);
  }
});
test('validates the upload token and enforces bounds before parsing data',async () => {
  process.env.BENCHMARK_UPLOAD_TOKEN='local-test';
  const req = (body,auth,more={}) => new Request('http://localhost/api/reports',{method:'POST',headers:{authorization:auth,'content-type':'application/json',...more},body});
  await assert.rejects(readJSON(req('invalid','bad')),e => e.status === 401);
  await assert.rejects(readJSON(req('invalid','Bearer local-test')),e => e.status === 400);
  await assert.rejects(readJSON(req('[]','Bearer local-test',{'content-length':'3000000'})),e => e.status === 413);
  await assert.rejects(readJSON(req(' '.repeat(2200000),'Bearer local-test')),e => e.status === 413);
  for (const prop of [{value:-1},{unit:'bytes'},{statistic:'none'},{samples:[Infinity]}]) {
    const invalid = fixture();Object.assign(invalid.suites[0].measurements[0],prop);
    assert.throws(() => validateSource(invalid,repo));
  }
});
test('captures all three native formats and keeps completed measurements from an interrupted suite',t => {
  const dir=mkdtempSync(path.join(os.tmpdir(),'ms-capture-'));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  for (const name of ['three','lyrics','test-film','long']) mkdirSync(path.join(dir,name));
  const raw={status:'ok',medianMs:8,runsMs:[7,8,9],metadata:{width:1920,height:1080,r_frame_rate:'30/1'}};
  const bench={fixtures:[{id:'fixture@1080p',composition:'Fixture',tier:'1080p',frames:'0-29',gpu:raw}],
    settings:{codec:'h264',preset:'medium',runs:3,warmup:1,concurrency:{gpu:8}},machine:{cpu:'M2',cores:8}};
  for (const name of ['', 'test-film']) writeFileSync(path.join(dir,name,'results.json'),JSON.stringify({...bench,pass:true}));
  checkpoint(path.join(dir,'long'),bench);
  writeFileSync(path.join(dir,'long','suite-status.txt'),'failure');
  writeFileSync(path.join(dir,'three','results.json'),JSON.stringify({pass:true,machine:bench.machine,runs:3,warmup:1,concurrency:8,
    results:[{id:'Orbit',tier:'1080p',engines:{gpu:raw}}]}));
  writeFileSync(path.join(dir,'lyrics','results.json'),JSON.stringify({pass:true,host:bench.machine,workloads:[{composition:'Stills',
    metrics:[{metric:'p95',candidate:4,samples:[3,4,5]}]}]}));
  const suites=captureSuites(dir,{});
  validateSource({...fixture(),suites},repo);
  assert.deepEqual(suites.map(s => s.outcome),['complete','partial','complete','complete','complete']);
  assert.deepEqual(suites.map(s => s.measurements[0].value),[8,8,8,8,4]);
  assert.deepEqual(suites[1].measurements[0].samples,[7,8,9]);
  writeFileSync(path.join(dir,'lyrics','results.json'),JSON.stringify({workloads:[{metrics:'invalid'}]}));
  const partial = captureSuites(dir,{});
  validateSource({...fixture(),suites:partial},repo);
  assert.equal(partial[4].outcome,'unavailable');
  assert.equal(partial[1].measurements[0].value,8);
});

test('groups renderers by workload and summarizes them', async () => {
  const {splitWorkload,engineSuites,engineSummary,compareMany} = await import('../lib/engines.mjs');
  const {compareURL} = await import('../lib/compare.mjs');
  assert.deepEqual(splitWorkload({key:'core/solid@180p/gpu',label:'Solid · 180p · Metal'}),
    {group:'core/solid@180p',variant:'gpu',variantLabel:'Metal',groupLabel:'Solid · 180p',facet:'180p',name:'Solid'});
  assert.equal(splitWorkload({key:'render',label:'Render 150 frames'}).variant,'value');
  const engines = (time,metal) => {
    const run = fixture({pr:null,time});
    run.suites[0].measurements = [['gpu','Metal',metal],['cpu','CPU',time],['remotion','Remotion',time * 10]]
      .map(([id,label,value]) => row('core/solid@180p/' + id,'Solid · 180p · ' + label,value,'ms'));
    return run;
  };
  const run = engines(500,400);
  const [short] = engineSuites(run,null,(suite,key) => suite + ':' + key);
  assert.deepEqual(short.variants.map(v => [v.id,v.slot]),[['gpu',0],['cpu',1],['remotion',2]]);
  assert.deepEqual(short.facets,['180p']);
  assert.equal(short.rows[0].cells.gpu.href,'short:core/solid@180p/gpu');
  const summary = engineSummary(run);
  assert.equal(summary.engines.find(e => e.id === 'gpu').wins,1);
  assert.equal(Math.round(summary.engines.find(e => e.id === 'cpu').vsRemotion),10);
  const [many] = compareMany([run,engines(250,400),engines(500,200)]);
  const cpu = many.rows.find(r => r.variant === 'cpu');
  assert.deepEqual(cpu.values.map(v => v.ms),[500,250,500]);
  assert.equal(cpu.values[1].change.tone,'faster');
  assert.equal(cpu.values[0].change,undefined);
  assert.equal(compareURL(['1-1','2-1']),'/compare?baseline=1-1&candidate=2-1');
  assert.equal(compareURL(['1-1','2-1','3-1'],'three'),'/compare?run=1-1&run=2-1&run=3-1&suite=three');
});
