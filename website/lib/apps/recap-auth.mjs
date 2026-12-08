import {createHash,randomBytes} from 'node:crypto';
import {editorOrigin,json,privateHeaders,seal,unseal} from '../editor/account.mjs';
import {localizedPath,locales} from '../i18n/routing.mjs';
import {githubYear} from './definition.mjs';
import {GitHubError,queryGitHub} from './github.mjs';

const base = '/api/github-recap';
const loginCookie = 'ms_recap_login';
const sessionCookie = 'ms_recap_session';
const nonce = () => randomBytes(32).toString('base64url');
const callback = request => editorOrigin(request)+base+'/callback';
const page = locale => localizedPath(locales.includes(locale) ? locale : 'en','/examples/github-recap');

function cookie(request,name,data,ttl) {
  const value = data ? seal(JSON.stringify({...data,expires:Date.now()+ttl*1000}),name) : '';
  return name+'='+value+'; Path='+base+'; HttpOnly; SameSite=Lax; Max-Age='+ttl+
    (editorOrigin(request).startsWith('https:') ? '; Secure' : '');
}

function readCookie(request,name) {
  const value = request.headers.get('cookie')?.split(';').map(entry => entry.trim()).find(entry => entry.startsWith(name+'='));
  if (!value) return null;
  try {
    const data = JSON.parse(unseal(value.slice(name.length+1),name));
    return data.expires > Date.now() ? data : null;
  } catch {return null;}
}

function redirect(location,cookies=[]) {
  const headers = new Headers({...privateHeaders,location});
  for (const item of cookies) headers.append('set-cookie',item);
  return new Response(null,{status:303,headers});
}

export function startRecapLogin(request) {
  const path = page(new URL(request.url).searchParams.get('locale'));
  try {
    const client = process.env.GITHUB_CLIENT_ID;
    if (!client || !process.env.GITHUB_CLIENT_SECRET) throw Error();
    const state = nonce(), verifier = nonce();
    const url = new URL('https://github.com/login/oauth/authorize');
    url.search = new URLSearchParams({client_id:client,redirect_uri:callback(request),scope:'read:user',state,
      code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
    return redirect(url,[cookie(request,loginCookie,{state,verifier,path},600)]);
  } catch {return redirect(path+'?login=unavailable');}
}

export async function finishRecapLogin(request) {
  const login = readCookie(request,loginCookie);
  const query = new URL(request.url).searchParams;
  const clear = cookie(request,loginCookie,null,0);
  if (!login || query.get('state') !== login.state) return redirect(page('en')+'?login=expired',[clear]);
  if (!query.get('code')) return redirect(login.path+'?login=cancelled',[clear]);
  const options = {cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)};
  try {
    const response = await fetch('https://github.com/login/oauth/access_token',{...options,method:'POST',headers:{Accept:'application/json'},
      body:new URLSearchParams({client_id:process.env.GITHUB_CLIENT_ID,client_secret:process.env.GITHUB_CLIENT_SECRET,
        code:query.get('code'),code_verifier:login.verifier,redirect_uri:callback(request)})});
    const {access_token:token} = await response.json();
    if (!response.ok || !token) throw Error();
    const user = await fetch('https://api.github.com/user',{...options,headers:{Authorization:'Bearer '+token}});
    const {login:username} = await user.json();
    if (!user.ok || typeof username !== 'string' || !username) throw Error();
    return redirect(login.path,[clear,cookie(request,sessionCookie,{username,token},3600)]);
  } catch {return redirect(login.path+'?login=failed',[clear]);}
}

export async function recapActivity(request) {
  const session = readCookie(request,sessionCookie);
  if (!session) return json({error:'Sign in with GitHub to load your recap.'},401);
  const year = githubYear(new URL(request.url).searchParams.get('year'));
  if (!year) return json({error:'Choose a valid GitHub year.'},400);
  try {
    const activity = await queryGitHub(session.username,year,request.signal,session.token,{recap:true});
    return json({username:session.username,year,...activity});
  } catch (error) {
    return json({error:error instanceof GitHubError ? error.message : 'Could not reach GitHub. Try again.'},error.status || 503,
      error.status === 401 ? {'Set-Cookie':cookie(request,sessionCookie,null,0)} : {});
  }
}

export function signOutRecap(request) {
  if (request.headers.get('origin') !== editorOrigin(request)) return json({error:'Invalid origin.'},403);
  return json({signedOut:true},200,{'Set-Cookie':cookie(request,sessionCookie,null,0)});
}
