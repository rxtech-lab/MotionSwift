import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {after,before,test} from 'node:test';
import {database} from '../lib/db.mjs';
import {accountToken,finishSignIn,signIn} from '../lib/editor/account.mjs';
import {flowcy} from '../lib/editor/flowcy-proxy.mjs';
import {flowcyFixture} from './flowcy-fixture.mjs';

const site='https://motionswift.test';
let fixture, directory, db;

before(async () => {
  directory=mkdtempSync(path.join(tmpdir(),'ms-account-'));
  fixture=await flowcyFixture();
  Object.assign(process.env,{
    TURSO_DATABASE_URL:'file:'+path.join(directory,'sessions.db'),TURSO_AUTH_TOKEN:'',TURSO_TOKEN:'',
    EDITOR_SITE_URL:site,EDITOR_SESSION_KEY:randomBytes(32).toString('base64'),
    FLOWCY_AUTH_ISSUER:fixture.url,FLOWCY_BASE_URL:fixture.url,FLOWCY_CLIENT_ID:'test-editor',
    FLOWCY_CLIENT_SECRET:'fixture-client-secret',
  });
  execFileSync(process.execPath,['scripts/migrate.mjs'],{cwd:new URL('../',import.meta.url)});
  db=database();
});

after(() => {
  if (fixture) {
    fixture.server.closeAllConnections();
    fixture.server.close();
  }
  db?.close();
  if (directory) rmSync(directory,{recursive:true,force:true});
});

function clock(t) {
  let now=Date.now();
  t.mock.method(Date,'now',() => now);
  return seconds => { now+=seconds*1000; };
}

async function signInWithFixture(returnTo='/editor/test') {
  const start=await signIn(new Request(site+'/api/flowcy/sign-in?returnTo='+encodeURIComponent(returnTo)));
  const loginCookie=start.headers.getSetCookie()[0].split(';')[0];
  const provider=await fetch(start.headers.get('Location'),{redirect:'manual'});
  const finish=await finishSignIn(new Request(provider.headers.get('Location'),{headers:{cookie:loginCookie}}));
  assert.equal(finish.headers.get('Location'),site+returnTo);
  const session=finish.headers.getSetCookie().find(value => value.startsWith('ms_editor_session='));
  return {session,cookie:session.split(';')[0]};
}

const subscriptionRequest = cookie => new Request(site+'/api/v1/subscriptions',{headers:{cookie}});
const subscription = cookie => flowcy(subscriptionRequest(cookie),'subscriptions');

test('Flowcy sign-in returns to the localized project', async () => {
  for (const locale of ['zh-CN','zh-TW','ja']) await signInWithFixture('/'+locale+'/editor/test');
});

test('a single sign-in survives successive access token expirations', async t => {
  const advance=clock(t);
  const {session,cookie}=await signInWithFixture();
  assert.match(session,/HttpOnly; SameSite=Lax; Max-Age=2592000; Secure$/);
  const before=fixture.state.refreshRequests;
  advance(3539);
  assert.equal((await subscription(cookie)).status,200);
  assert.equal(fixture.state.refreshRequests,before);

  advance(1);
  const responses=await Promise.all(Array.from({length:3},() => subscription(cookie)));
  assert.deepEqual(responses.map(response => response.status),[200,200,200]);
  assert.equal(fixture.state.refreshRequests,before+1);

  // The original access token and the original refresh token's rotation grace have expired.
  advance(3601);
  fixture.state.refreshMode='omit';
  t.after(() => { fixture.state.refreshMode='rotate'; });
  const renewed=await subscription(cookie);
  assert.equal(renewed.status,200);
  assert.deepEqual(await renewed.json(),{tier:'free'});
  assert.equal(fixture.state.refreshRequests,before+2);

  advance(3601);
  fixture.state.refreshMode='rotate';
  assert.equal((await subscription(cookie)).status,200);
  assert.equal(fixture.state.refreshRequests,before+3);
  advance(30*86_400);
  assert.equal((await subscription(cookie)).status,401);
  assert.equal(fixture.state.refreshRequests,before+3);
});

test('independent refresh handlers converge on the saved access token', async t => {
  const advance=clock(t);
  const {cookie}=await signInWithFixture();
  const other=await import('../lib/editor/account.mjs?other-instance');
  const before=fixture.state.refreshRequests;
  advance(3601);
  const [first,second]=await Promise.all([accountToken(subscriptionRequest(cookie)),other.accountToken(subscriptionRequest(cookie))]);
  assert.ok(first);
  assert.equal(first,second);
  assert.equal(fixture.state.refreshRequests,before+2);
  assert.equal(await accountToken(subscriptionRequest(cookie)),first);
  advance(3601);
  assert.equal((await subscription(cookie)).status,200);
});

test('a temporary refresh outage keeps the session available for retry', async t => {
  const advance=clock(t);
  const {cookie}=await signInWithFixture();
  fixture.state.refreshMode='outage';
  t.after(() => { fixture.state.refreshMode='rotate'; });
  advance(3540);
  assert.equal((await subscription(cookie)).status,200);
  advance(61);
  const unavailable=await subscription(cookie);
  assert.equal(unavailable.status,503);
  assert.deepEqual(await unavailable.json(),{code:'subscription_unavailable'});
  fixture.state.refreshMode='rotate';
  assert.equal((await subscription(cookie)).status,200);
});

test('a rejected refresh grant ends the session and is never retried', async t => {
  const advance=clock(t);
  const {cookie}=await signInWithFixture();
  fixture.state.refreshMode='revoked';
  t.after(() => { fixture.state.refreshMode='rotate'; });
  advance(3601);
  const before=fixture.state.refreshRequests;
  const denied=await subscription(cookie);
  assert.equal(denied.status,401);
  assert.deepEqual(await denied.json(),{code:'signed_out'});
  assert.equal((await subscription(cookie)).status,401);
  assert.equal(fixture.state.refreshRequests,before+1);
});

test('sessions without a stored refresh token keep the original expiry behavior', async t => {
  const advance=clock(t);
  fixture.state.issueRefreshToken=false;
  t.after(() => { fixture.state.issueRefreshToken=true; });
  const {session,cookie}=await signInWithFixture();
  const before=fixture.state.refreshRequests;
  assert.match(session,/Max-Age=3600;/);
  assert.equal((await subscription(cookie)).status,200);
  advance(3601);
  assert.equal((await subscription(cookie)).status,401);
  assert.equal(fixture.state.refreshRequests,before);
});
