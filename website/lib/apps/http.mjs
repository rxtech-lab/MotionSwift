import {accountSubject,editorOrigin,json,privateHeaders} from '../editor/account.mjs';
import {githubUsername,githubYear} from './definition.mjs';
import {loadGitHub,GitHubError} from './github.mjs';
import {readSoundtrack} from './assets.mjs';
import {createLink,ownedApps,ownedVersion,publicExamples,publicPoster,publicVersion,
  revokeLink,saveApp,sharedVersion,submitReview,withdrawVersion} from './store.mjs';

const missing = () => json({error:'This app or version is unavailable.'},404);
const bodyLimit = 64_000;

async function readSave(request) {
  const reader = request.body?.getReader();
  if (!reader) throw Error('Expected an app definition.');
  const decoder = new TextDecoder();
  let total = 0, text = '';
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > bodyLimit) {
        await reader.cancel();
        throw Object.assign(Error('The app is too large.'),{status:413});
      }
      text += decoder.decode(value,{stream:true});
    }
    const body = JSON.parse(text+decoder.decode());
    if (body.appId != null && !/^[a-f0-9-]{36}$/.test(body.appId)) throw Error('Invalid app ID.');
    return body;
  } finally {
    reader.releaseLock();
  }
}

async function github(request,query) {
  const requestId = query.get('requestId');
  const username = githubUsername(query.get('username'));
  const rawYear = query.get('year');
  const year = rawYear == null ? null : githubYear(rawYear);
  const envelope = {requestId,username,year};
  if (!requestId || !/^[a-z0-9-]{1,80}$/i.test(requestId) || !username || rawYear != null && !year) {
    return json({...envelope,error:'Check the GitHub username and year.'},400);
  }
  try {
    return json({...envelope,result:await loadGitHub(username,year,request.signal)});
  } catch (error) {
    return json({...envelope,error:error instanceof GitHubError ? error.message : 'GitHub lookup is temporarily unavailable.'},
      error instanceof GitHubError ? error.status : 503);
  }
}

async function asset(request,id,query) {
  const token = query.get('share');
  const pin = token ? await sharedVersion(token)
    : query.get('public') === '1' ? await publicVersion(id) : await ownedVersion(await accountSubject(request),id);
  const soundtrack = pin?.id === id ? pin.definition.soundtrack : null;
  if (!soundtrack) return missing();
  try {
    const {body,type,length} = await readSoundtrack(soundtrack,AbortSignal.any([request.signal,AbortSignal.timeout(15000)]));
    return new Response(body.transformToWebStream(),{headers:{...privateHeaders,'Content-Type':type,
      'Content-Length':String(length),'X-Content-Type-Options':'nosniff'}});
  } catch {
    return json({error:'The pinned soundtrack is unavailable.'},503);
  }
}

export async function handleApps(request,path) {
  const {method} = request;
  const [id,action,...extra] = path;
  const query = new URL(request.url).searchParams;
  if (extra.length) return missing();
  if (method !== 'GET' && request.headers.get('origin') !== editorOrigin(request)) return json({error:'Invalid request origin.'},403);
  try {
    if (method === 'GET') {
      if (!action && id === 'examples') return json(await publicExamples());
      if (!action && id === 'github') return github(request,query);
      if (action === 'soundtrack') return await asset(request,id,query);
      if (action === 'poster') {
        const poster = await publicPoster(id);
        return poster ? new Response(Buffer.from(poster,'base64'),{headers:{...privateHeaders,'Content-Type':'image/png'}}) : missing();
      }
    }
    const owner = await accountSubject(request);
    if (!owner) return json({error:'Sign in with Flowcy to manage apps.'},401);
    if (!id && method === 'GET') {
      const result = await ownedApps(owner,query.get('app'));
      return result ? json(result) : missing();
    }
    if (!id && method === 'POST') {
      let input;
      try {input = await readSave(request);} catch (error) {return json({error:'Invalid app request.'},error.status ?? 400);}
      const result = await saveApp(owner,input.appId,input.definition).catch(error => {
        if (error.name === 'ZodError' || error.constructor === Error && !error.code) {
          return {validationError:error.name === 'ZodError' ? 'The app has an invalid definition.' : error.message};
        }
        throw error;
      });
      if (result?.validationError) return json({error:result.validationError},400);
      return result ? json(result,201) : missing();
    }
    if (action === 'share') {
      if (method === 'POST') {
        const link = await createLink(owner,id);
        return link ? json(link,201) : missing();
      }
      if (method === 'DELETE') return await revokeLink(owner,id,query.get('link')) ? json({revoked:true}) : missing();
    }
    if (action === 'publication') {
      const version = await ownedVersion(owner,id);
      if (!version) return missing();
      if (method === 'DELETE') {
        await withdrawVersion(id);
        return json({status:'withdrawn'});
      }
      if (method === 'POST') {
        const {reviewApp} = await import('./review.mjs');
        return json(await submitReview(id,process.env.APP_REVIEW_POLICY_ID || 'unconfigured',() => reviewApp(version,request.signal)));
      }
    }
    return missing();
  } catch {
    return json({error:'MotionSwift apps are temporarily unavailable.'},503);
  }
}
