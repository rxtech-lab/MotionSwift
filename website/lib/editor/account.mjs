import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {database} from '../db.mjs';

const hash = value => createHash('sha256').update(value).digest('base64url');
const nonce = () => randomBytes(32).toString('base64url');
const sessionCookie = 'ms_editor_session';
const loginCookie = 'ms_editor_login';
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

function seal(token,id) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sessionKey(), iv);
  cipher.setAAD(Buffer.from(id));
  const encrypted = Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
}
function unseal(value,id) {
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
const personal = token => /^dp(?:at|ut)_/.test(token);

export async function accountToken(request) {
  const session=cookie(request,sessionCookie);
  if (!session) return null;
  const id=hash(session);
  const {rows} = await database().execute({sql:'SELECT account_token FROM editor_sessions WHERE session_hash=? AND expires>?',args:[id,Date.now()]});
  if (!rows.length) return null;
  const token=unseal(rows[0].account_token,id);
  return personal(token)?null:token;
}

export async function signIn(request) {
  const requested = new URL(request.url).searchParams.get('returnTo');
  const path = /^\/editor\/[a-zA-Z0-9_-]{1,80}$/.test(requested ?? '') ? requested : '/examples';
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
    const result=await fetch(new URL('/api/oauth/token',issuer()),{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
      body:new URLSearchParams({grant_type:'authorization_code',client_id:process.env.FLOWCY_CLIENT_ID,client_secret:process.env.FLOWCY_CLIENT_SECRET,
        redirect_uri:callback(request),code:q.get('code'),code_verifier:rows[0].verifier})});
    if(!result.ok) throw Error();
    const {access_token:token,expires_in:age}=await result.json();
    if(typeof token!=='string' || !token || personal(token) || !Number.isFinite(age) || age<1) throw Error();
    const info=await fetch(new URL('/api/oauth/userinfo',issuer()),{headers:{authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!info.ok) throw Error();
    const {sub}=await info.json();
    if(typeof sub!=='string' || !sub) throw Error();
    const session=nonce(), id=hash(session), ttl=Math.min(86400,Math.floor(age));
    await database().execute({sql:'INSERT INTO editor_sessions VALUES (?,?,?,?)',args:[id,sub,seal(token,id),Date.now()+ttl*1000]});
    return redirect(new URL(path,editorOrigin(request)),[setCookie(request,loginCookie,'',0),setCookie(request,sessionCookie,session,ttl)]);
  } catch { return redirect(new URL(path+'?account=unavailable',editorOrigin(request)),[setCookie(request,loginCookie,'',0)]); }
}
