import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {database} from '../db.mjs';
import {unlocalizedPath} from '../i18n/routing.mjs';

const hash = value => createHash('sha256').update(value).digest('base64url');
const nonce = () => randomBytes(32).toString('base64url');
const sessionCookie = 'ms_editor_session';
const loginCookie = 'ms_editor_login';
const sessionMaxAge = 30 * 24 * 60 * 60;
const refreshLeeway = 60_000;
const pendingRefreshes = new Map();
const issuer = () => new URL(process.env.FLOWCY_AUTH_ISSUER || 'https://auth.rxlab.app').origin;
export const editorOrigin = request => new URL(process.env.EDITOR_SITE_URL || request.url).origin;
const callback = request => editorOrigin(request) + '/api/flowcy/callback';
export const privateHeaders = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
export const json = (body,status=200,headers={}) => Response.json(body,{status,headers:{...privateHeaders,...headers}});
const sessionKey = () => {
  const key = Buffer.from(process.env.EDITOR_SESSION_KEY || '', 'base64');
  if (key.length!==32) throw Error('Session key unavailable');
  return key;
};

export function seal(token,id) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sessionKey(), iv);
  cipher.setAAD(Buffer.from(id));
  const encrypted = Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
}
export function unseal(value,id) {
  const data=Buffer.from(value,'base64url');
  const decipher=createDecipheriv('aes-256-gcm',sessionKey(),data.subarray(0,12));
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(data.subarray(12,28));
  return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8');
}
function cookie(request,name) {
  const value = request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}
function setCookie(request,name,value,age) {
  return name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(editorOrigin(request).startsWith('https:')?'; Secure':'');
}
function redirect(url,cookies=[]) {
  const headers=new Headers({...privateHeaders,Location:String(url)});
  for(const item of cookies) headers.append('Set-Cookie',item);
  return new Response(null,{status:303,headers});
}
const isAccessToken = token => typeof token === 'string' && token.length > 0 && !/^dp(?:at|ut)_/.test(token);

class InvalidRefreshGrant extends Error {}

async function exchangeTokens(grant) {
  const startedAt = Date.now();
  const result = await fetch(new URL('/api/oauth/token',issuer()),{
    method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
    body:new URLSearchParams({...grant,client_id:process.env.FLOWCY_CLIENT_ID,client_secret:process.env.FLOWCY_CLIENT_SECRET}),
  });
  if (!result.ok) {
    if (grant.grant_type === 'refresh_token' && result.status === 400) {
      const body = await result.json().catch(() => null);
      if (body?.error === 'invalid_grant') throw new InvalidRefreshGrant('Flowcy rejected the refresh token');
    }
    throw new Error('Flowcy token exchange failed');
  }
  const {access_token:accessToken,refresh_token:refreshToken,expires_in:age} = await result.json();
  const accessExpiresAt = startedAt + Math.floor(age) * 1000;
  if (!isAccessToken(accessToken) || !Number.isFinite(age) || !Number.isSafeInteger(accessExpiresAt) ||
      accessExpiresAt <= Date.now() || (refreshToken != null && (typeof refreshToken !== 'string' || !refreshToken))) {
    throw new Error('Invalid Flowcy token response');
  }
  return {accessToken,refreshToken,accessExpiresAt};
}

async function readSession(db,id) {
  const {rows} = await db.execute({sql:`SELECT s.account_token,s.expires,r.refresh_token,r.access_expires_at
    FROM editor_sessions s LEFT JOIN editor_session_refresh r USING (session_hash)
    WHERE s.session_hash=? AND s.expires>?`,args:[id,Date.now()]});
  return rows[0];
}

function activeAccessToken(session,id) {
  if (!session || Math.min(session.expires,session.access_expires_at ?? session.expires) <= Date.now()) return null;
  const token = unseal(session.account_token,id);
  return isAccessToken(token) ? token : null;
}

async function refreshSession(db,id,session) {
  const refreshId = id + ':refresh';
  let tokens;
  try {
    tokens = await exchangeTokens({grant_type:'refresh_token',refresh_token:unseal(session.refresh_token,refreshId)});
  } catch (error) {
    if (error instanceof InvalidRefreshGrant) {
      await db.execute({sql:'DELETE FROM editor_sessions WHERE session_hash=? AND account_token=?',args:[id,session.account_token]});
    }
    const current = await readSession(db,id);
    const usable = activeAccessToken(current,id);
    if (usable || !current) return usable;
    throw error;
  }

  const accountToken = seal(tokens.accessToken,id);
  const refreshToken = tokens.refreshToken ? seal(tokens.refreshToken,refreshId) : session.refresh_token;
  // RxLab Auth allows concurrent grants briefly during rotation. Only persist the first result for the old token.
  const [update] = await db.batch([
    {sql:'UPDATE editor_sessions SET account_token=? WHERE session_hash=? AND account_token=? AND expires>?',
      args:[accountToken,id,session.account_token,Date.now()]},
    {sql:`UPDATE editor_session_refresh SET refresh_token=?,access_expires_at=? WHERE session_hash IN (
      SELECT session_hash FROM editor_sessions WHERE session_hash=? AND account_token=?)`,
      args:[refreshToken,tokens.accessExpiresAt,id,accountToken]},
  ],'write');
  return update.rowsAffected ? tokens.accessToken : activeAccessToken(await readSession(db,id),id);
}

export async function accountToken(request) {
  const session=cookie(request,sessionCookie);
  if (!session) return null;
  const id=hash(session);
  const db=database();
  const stored=await readSession(db,id);
  if (!stored?.refresh_token || stored.access_expires_at > Date.now() + refreshLeeway) return activeAccessToken(stored,id);
  if (!pendingRefreshes.has(id)) {
    pendingRefreshes.set(id,refreshSession(db,id,stored).finally(() => pendingRefreshes.delete(id)));
  }
  return pendingRefreshes.get(id);
}

export async function accountSubject(request) {
  const session = cookie(request,sessionCookie);
  if (!session || !await accountToken(request)) return null;
  const {rows} = await database().execute({sql:'SELECT subject FROM editor_sessions WHERE session_hash=? AND expires>?',
    args:[hash(session),Date.now()]});
  return rows[0]?.subject ?? null;
}

export async function signIn(request) {
  const requested = new URL(request.url).searchParams.get('returnTo');
  const safe = typeof requested === 'string' && /^\/[a-zA-Z0-9/_-]+$/.test(requested) &&
    /^\/(?:editor\/[a-zA-Z0-9_-]{1,80}|app-studio(?:\/[a-zA-Z0-9_-]{1,80})?)$/.test(unlocalizedPath(requested));
  const path = safe ? requested : '/examples';
  try {
    const client = process.env.FLOWCY_CLIENT_ID;
    if (!client || !process.env.FLOWCY_CLIENT_SECRET) throw Error();
    sessionKey();
    const state=nonce(), browser=nonce(), verifier=nonce(), now=Date.now();
    await database().batch([
      {sql:'DELETE FROM editor_logins WHERE expires<=?',args:[now]},
      {sql:'DELETE FROM editor_sessions WHERE expires<=?',args:[now]},
      {sql:'INSERT INTO editor_logins VALUES (?,?,?,?,?)',args:[hash(state),hash(browser),verifier,path,now+600000]},
    ],'write');
    const url=new URL('/api/oauth/authorize',issuer());
    url.search=new URLSearchParams({client_id:client,response_type:'code',redirect_uri:callback(request),scope:'openid read:email read:profile',
      state,code_challenge:hash(verifier),code_challenge_method:'S256'}).toString();
    return redirect(url,[setCookie(request,loginCookie,browser,600)]);
  } catch { return redirect(new URL(path+'?account=unavailable',editorOrigin(request))); }
}

export async function finishSignIn(request) {
  const q=new URL(request.url).searchParams;
  const browser=cookie(request,loginCookie);
  if (!browser || !q.get('state')) return json({code:'invalid_sign_in'},400);
  let path='/examples';
  try {
    const {rows}=await database().execute({sql:'DELETE FROM editor_logins WHERE state=? AND browser=? AND expires>? RETURNING verifier,return_path',
      args:[hash(q.get('state')),hash(browser),Date.now()]});
    if (!rows.length) return json({code:'invalid_sign_in'},400);
    path=rows[0].return_path;
    if (!q.get('code')) throw Error();
    const {accessToken,refreshToken,accessExpiresAt}=await exchangeTokens({grant_type:'authorization_code',
      redirect_uri:callback(request),code:q.get('code'),code_verifier:rows[0].verifier});
    const info=await fetch(new URL('/api/oauth/userinfo',issuer()),{headers:{authorization:'Bearer '+accessToken},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!info.ok) throw Error();
    const {sub}=await info.json();
    if(typeof sub!=='string' || !sub) throw Error();
    const session=nonce(), id=hash(session), now=Date.now();
    const expires=refreshToken ? now + sessionMaxAge * 1000 : Math.min(accessExpiresAt,now + 86_400_000);
    if (expires <= now) throw Error();
    const writes=[{sql:'INSERT INTO editor_sessions (session_hash,subject,account_token,expires) VALUES (?,?,?,?)',
      args:[id,sub,seal(accessToken,id),expires]}];
    if (refreshToken) writes.push({sql:'INSERT INTO editor_session_refresh (session_hash,refresh_token,access_expires_at) VALUES (?,?,?)',
      args:[id,seal(refreshToken,id + ':refresh'),accessExpiresAt]});
    await database().batch(writes,'write');
    const ttl=Math.ceil((expires-now) / 1000);
    return redirect(new URL(path,editorOrigin(request)),[setCookie(request,loginCookie,'',0),setCookie(request,sessionCookie,session,ttl)]);
  } catch { return redirect(new URL(path+'?account=unavailable',editorOrigin(request)),[setCookie(request,loginCookie,'',0)]); }
}
