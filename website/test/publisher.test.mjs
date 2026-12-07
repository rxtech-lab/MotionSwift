import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {verifiedObservation,verifiedReport,reconcile,readArchive} from '../../scripts/publish-benchmarks.mjs';
import {getSummary,observePull,storeReport} from '../lib/store.mjs';
import {fixture,repo,sha,mainFixture,localDatabase} from './fixtures.mjs';

function github(source, {artifact=true, fork=true, missing=false} = {}) {
  const pr=source.prNumber, id=source.runId, attempt=source.attempt;
  const run={id,run_attempt:attempt,run_number:source.runNumber,workflow_id:5,status:'completed',
    repository:{full_name:repo},head_sha:source.headSha,event:pr?'pull_request':'push',head_branch:pr?'fix':'main',
    head_repository:{id:99,full_name:fork && pr?'contributor/MotionSwift':repo},pull_requests:[],
    display_title:pr ? `bench/pr/${pr}/${source.baseSha}/${source.testedSha} ${source.title}` : `bench/main/${source.baseSha}/${source.testedSha}`,
    conclusion:missing?'failure':'success',run_started_at:source.measuredAt};
  const name=`benchmark-report-${id}-${attempt}`;
  const item={id:100,name,expired:false,workflow_run:{id,head_sha:source.headSha},size_in_bytes:2345};
  const routes = new Map([
    [`/actions/runs/${id}/attempts/${attempt}`,run],['/actions/workflows/benchmark.yml',{id:5,path:'.github/workflows/benchmark.yml'}],
    ['/git/commits/'+source.testedSha,{sha:source.testedSha,parents:[{sha:source.baseSha},{sha:source.headSha}],message:source.title}],
    ['/git/commits/'+source.baseSha,{sha:source.baseSha}],
    ['/pulls/'+pr,{number:pr,base:{repo:{full_name:repo}},head:{repo:{id:99},ref:'fix',sha:source.headSha}}],
    [`/actions/runs/${id}/artifacts?name=${name}&per_page=2`,{total_count:artifact?1:0,artifacts:artifact?[item]:[]}],
  ]);
  return {gh:async p => {assert.ok(routes.has(p),p);return routes.get(p);},archive:async()=>source,routes,run,item};
}
test('verifies fork and push identity, preserves merge commits and records a verified no-artifact failure',async()=>{
  for (const source of [fixture(),mainFixture()]) {
    const run=await verifiedReport(github(source),repo,source.runId,source.attempt);
    assert.equal(run.testedSha,source.testedSha);assert.equal(run.headSha,source.headSha);
  }
  const source=fixture();
  const missing=await verifiedReport(github(source,{artifact:false,missing:true}),repo,source.runId,source.attempt);
  assert.equal(missing.workflowOutcome,'failure');assert.equal(missing.hasArtifact,false);
  assert.ok(missing.suites.every(s=>s.outcome==='unavailable' && s.measurements.length===0));
  for (const mutate of [io=>{io.run.workflow_id=9;},io=>{io.item.name='wrong';},io=>{io.run.head_repository.id=7;},
    io=>{io.routes.get('/git/commits/'+source.testedSha).parents[0].sha=sha('e');},
    io=>{io.archive=async()=>({...source,attempt:9});}]) {
    const io=github(source);mutate(io);
    await assert.rejects(verifiedReport(io,repo,source.runId,source.attempt));
  }
});
test('verifies a cancelled benchmark after GitHub updates the run association to the new PR head',async()=>{
  const source=fixture();
  const io=github(source,{artifact:false});
  const currentHead=sha('f');
  const pull=io.routes.get('/pulls/'+source.prNumber);
  const associatedPath='/commits/'+source.headSha+'/pulls?per_page=100';
  io.run.conclusion='cancelled';
  io.run.pull_requests=[{number:source.prNumber,head:{sha:currentHead},base:{sha:source.baseSha}}];
  pull.head.sha=currentHead;
  io.routes.set(associatedPath,[pull]);

  const report=await verifiedReport(io,repo,source.runId,source.attempt);
  assert.equal(report.headSha,source.headSha);
  assert.equal(report.testedSha,source.testedSha);
  assert.equal(report.workflowOutcome,'cancelled');
  assert.equal(report.hasArtifact,false);

  io.routes.set(associatedPath,[]);
  await assert.rejects(verifiedReport(io,repo,source.runId,source.attempt),/Unverified historical PR association/);
  io.run.head_branch='unrelated';
  await assert.rejects(verifiedReport(io,repo,source.runId,source.attempt),/Unknown PR source/);
});
test('accepts a successful PR observation only from the expected workflow and merge revision',async()=>{
  const source=fixture();
  const io=github(source);
  io.routes.set('/actions/workflows/observe-benchmark-pull.yml',{id:6,path:'.github/workflows/observe-benchmark-pull.yml'});
  await assert.rejects(verifiedObservation(io,repo,source.runId,source.attempt),/Unexpected GitHub run or workflow/);

  io.run.workflow_id=6;
  assert.equal(await verifiedObservation(io,repo,source.runId,source.attempt),source.prNumber);
  io.run.conclusion='failure';
  await assert.rejects(verifiedObservation(io,repo,source.runId,source.attempt),/Unexpected benchmark PR observation/);
  io.run.conclusion='success';
  io.routes.get('/git/commits/'+source.testedSha).parents[1].sha=sha('f');
  await assert.rejects(verifiedObservation(io,repo,source.runId,source.attempt),/Tested merge parents do not match/);
});
test('archive reader only accepts the bounded report member',()=>{
  const zip=(name,size)=>execFileSync('python3',['-c',"import io,sys,zipfile;b=io.BytesIO();z=zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED);z.writestr(sys.argv[1],b'{}'+b' '*int(sys.argv[2]));z.close();sys.stdout.buffer.write(b.getvalue())",name,String(size)]);
  assert.deepEqual(readArchive(zip('report.json',2)),{});
  assert.throws(()=>readArchive(zip('another.json',2)));
  assert.throws(()=>readArchive(zip('report.json',2200000)));
});
test('a queued writer converges after a paused old edit and a retry rereads the head and winner',async t=>{
  const db=await localDatabase(t);
  await storeReport(mainFixture(),db);
  await storeReport(fixture({attempt:1,time:8.2,outcome:'failure'}),db);
  const comments=[];
  let reads=0, heads=0, failed=false, release, paused;
  const blocked=new Promise(done=>{release=done;}), started=new Promise(done=>{paused=done;});
  let head=sha('c');
  const io={origin:'https://bench.example', async post(path,pull) {
    assert.equal(path,'/api/pulls');
    reads++;
    return {winner:await observePull(pull,db)};
  },async gh(path,method,body){
    if (path==='/pulls/27') {heads++;return {number:27,head:{sha:head},base:{repo:{full_name:repo}},title:'PR',updated_at:'2026-12-07T08:00:00Z'};}
    if (path.includes('?'))return comments.map(c=>({...c}));
    if (method==='POST') {paused();await blocked;comments.push({id:1,body:body.body,user:{login:'github-actions[bot]'}});return;}
    if (method==='PATCH') {
      if (!failed) {failed=true;throw Object.assign(new Error('temporary'),{status:503});}
      comments[0].body=body.body;return;
    }
    assert.fail(path);
  }};
  const first=reconcile(io,repo,27,async()=>{});
  await started;
  await storeReport(fixture(),db);
  assert.equal((await getSummary(db)).pulls[0].run.id,'8103-2');
  release();await first;
  await reconcile(io,repo,27,async()=>{});
  assert.equal(reads,3);assert.equal(heads,3);assert.equal(comments.length,1);
  assert.match(comments[0].body,/8103-2\/preview\.png/);assert.match(comments[0].body,/View full report\]\(https:\/\/bench.example\/runs\/8103-2\)/);
  const previous=comments[0].body;
  head=sha('f');await reconcile(io,repo,27,async()=>{});
  assert.equal(comments[0].body,previous);
  assert.equal((await getSummary(db)).pulls[0].run,null);
});
