import {randomUUID} from 'node:crypto';
import {accountToken,editorOrigin,json,privateHeaders} from './account.mjs';
import {completionEvents,completionRequest} from './flowcy-completions.mjs';
import {declaredToolNames,isDeclaredCall,tokenUsage} from './flowcy-tools.mjs';

export const windows=['5h','7d','30d'];
const allowedLabels=new Set(['all','chat','work','image','video','audio','transcription']);
const instant = value => typeof value==='string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined;
export function meters(data) {
  return windows.map(window=>{
    const item=data.meters?.find(m=>m.key==='agent_cost_'+window);
    const resetsAt=instant(item?.resetsAt);
    if(!item || !Number.isFinite(item.used) || item.used<0) return {window,state:'unavailable'};
    if(item.limit===null) return {window,state:'unlimited',resetsAt};
    if(!Number.isFinite(item.limit) || item.limit<0) return {window,state:'unavailable'};
    if(item.limit===0) return {window,state:'no_allowance',resetsAt};
    return {window,percent:Math.min(100,Math.round(item.used/item.limit*1000)/10),resetsAt};
  });
}
const unavailable = path => json({code:path.startsWith('subscriptions')?'subscription_unavailable':
  path==='agent/usage'?'metering_unavailable':path==='agent/models'?'models_unavailable':
  path.startsWith('ai/') || path.startsWith('jobs/')?'media_unavailable':'chat_unavailable'},503);

function safeStream(body,names,completions) {
  let pending='', terminal;
  const separator=completions?/\r?\n\r?\n/:'\n';
  const events=completions?completionEvents():raw=>[JSON.parse(raw)];
  const encoder=new TextEncoder();
  const error={type:'error'};
  const send=(message,ctrl)=>ctrl.enqueue(encoder.encode(JSON.stringify(message)+'\n'));
  function receive(raw,ctrl) {
    if(!raw.trim()) return;
    if(terminal || raw.length>1_000_000) {terminal=error;return;}
    try {
      for(const event of events(raw)) {
        if(event.type==='text' && typeof event.text==='string') send({type:'text',text:event.text},ctrl);
        else if(isDeclaredCall(event,names)) send({type:'tool-call',id:event.id,name:event.name,arguments:event.arguments},ctrl);
        else {
          terminal=event.type==='finish'?{type:'finish',usage:tokenUsage(event.usage)}:error;
          return;
        }
      }
    } catch {terminal=error;}
  }
  return body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream({
    transform(chunk,ctrl) {
      const frames=(pending+chunk).split(separator);
      pending=frames.pop();
      if(pending.length>1_000_000) throw Error('Invalid model stream');
      for(const frame of frames) receive(frame,ctrl);
    },
    flush(ctrl){receive(pending,ctrl);send(terminal ?? error,ctrl);},
  }));
}

async function mapUpstreamError(upstream,path) {
  const data=await upstream.json().catch(()=>({}));
  const e=data.error && typeof data.error==='object'?{...data,...data.error,error:data.error.message}:data;
  if(upstream.status===401) return json({code:'signed_out'},401);
  if(e.code==='allowance_insufficient') return json({code:e.code,
    ...(windows.includes(e.window)?{window:e.window,resetsAt:instant(e.resetsAt)}:{})},429);
  if(e.code==='rate_limited' || upstream.status===429 && upstream.headers.has('retry-after')) {
    const after=upstream.headers.get('retry-after');
    const reset=after && (/^\d{1,9}$/.test(after)?new Date(Date.now()+Number(after)*1000).toISOString():instant(after));
    return json({code:'rate_limited',retryAt:reset || undefined},429,reset?{'Retry-After':after}:{});
  }
  if(e.code==='metering_unavailable') return unavailable('agent/usage');
  if(e.code==='admission_unavailable') return json({code:'admission_unavailable'},503);
  if(upstream.status===403 && (e.code==='model_unavailable' || e.error==='Agent model is not available')) return json({code:'model_unavailable'},403);
  if(upstream.status===413) return json({code:'request_too_large'},413);
  if(upstream.status===400) {
    const errors=['Invalid tool name','Duplicate tool name','Reserved tool name','Unknown built-in tool','Custom tools require an object input schema','Tool parameters require an object input schema'];
    if(path==='agent/chat' && errors.includes(e.error)) return json({code:'invalid_tools',message:e.error},400);
    return json({code:path==='agent/chat'?'invalid_chat':'invalid_request',...(typeof e.error==='string'?{message:e.error}:{})},400);
  }
  if(upstream.status===404) return json({code:'not_found'},404);
  if(upstream.status===409) return json({code:'conflict',...(typeof e.error==='string'?{message:e.error}:{})},409);
  return unavailable(path);
}

export async function flowcy(request,path) {
  if (request.method==='POST' && request.headers.get('origin')!==editorOrigin(request)) return json({code:'invalid_origin'},403);
  try {
    const token=await accountToken(request);
    if(!token) return json({code:'signed_out'},401);
    const root=new URL(process.env.FLOWCY_BASE_URL || 'https://www.flowcy.dev');
    const call=(target,options={})=>fetch(new URL('/api/v1/'+target,root),{...options,redirect:'error',
      headers:{authorization:'Bearer '+token,'content-type':'application/json',...(options.headers || {})},cache:'no-store',
      signal:AbortSignal.any([request.signal,AbortSignal.timeout(target==='agent/chat' || target==='chat/completions'?65000:12000)])});
    if(path==='agent/chat' || path==='subscriptions/checkout') {
      const sub=await call('subscriptions');
      if(sub.status===401 || sub.status===403) return json({code:'signed_out'},401);
      if(!sub.ok) return unavailable('subscriptions');
      const {tier}=await sub.json();
      if(!['free','plus'].includes(tier)) return unavailable('subscriptions');
      if(path==='agent/chat' && tier==='free') return json({code:'subscription_required'},403);
      if(path==='subscriptions/checkout' && tier!=='free') return json({code:'already_subscribed'},409);
    }
    let body, nativeBody, toolNames;
    let completions=false;
    let upstreamPath=path;
    const labelParam = path==='agent/models' ? new URL(request.url).searchParams.get('label') : null;
    if(labelParam) {
      if(!allowedLabels.has(labelParam)) return json({code:'invalid_request'},400);
      upstreamPath = 'agent/models?label=' + encodeURIComponent(labelParam);
    }
    if(path==='agent/chat') {
      if(Number(request.headers.get('content-length'))>1_000_000) return json({code:'request_too_large'},413);
      const input=await request.text();
      if(Buffer.byteLength(input)>1_000_000) return json({code:'request_too_large'},413);
      let turn;
      try {turn=JSON.parse(input);} catch {return json({code:'invalid_chat'},400);}
      if(!Array.isArray(turn?.messages) || !turn.messages.length) return json({code:'invalid_chat'},400);
      try { toolNames=declaredToolNames(turn.tools); }
      catch(error) { return json({code:'invalid_tools',message:error.message},400); }
      nativeBody=JSON.stringify({modelId:turn.modelId,label:'chat',messages:turn.messages,tools:turn.tools});
      completions=turn.includeUsage===true && typeof turn.modelId==='string' && !!turn.modelId.trim();
      body=nativeBody;
      if(completions) {
        try {body=JSON.stringify(completionRequest(turn));}
        catch {return json({code:'invalid_chat'},400);}
      }
      if(Buffer.byteLength(body)>1_000_000) return json({code:'request_too_large'},413);
    }
    let upstream=await call(completions?'chat/completions':upstreamPath,{method:request.method,body});
    if(completions && [404,405].includes(upstream.status)) {
      await upstream.body?.cancel().catch(()=>{});
      completions=false;
      upstream=await call(path,{method:request.method,body:nativeBody});
    }
    if(!upstream.ok) return mapUpstreamError(upstream,path);
    if(path==='agent/chat' && upstream.body) return new Response(safeStream(upstream.body,toolNames,completions),{headers:{...privateHeaders,'Content-Type':'application/x-ndjson','X-Content-Type-Options':'nosniff'}});
    const data=await upstream.json();
    if(path==='agent/usage') return json({meters:meters(data)});
    if(path==='agent/models') {
      return json({models:(data.models ?? []).map(m=>labelParam
        ? {id:m.modelId,name:m.displayName || m.modelId,labels:Array.isArray(m.labels)?m.labels:[]}
        : {id:m.modelId,name:m.displayName || m.modelId})});
    }
    if(path==='subscriptions' && ['free','plus'].includes(data.tier)) return json({tier:data.tier});
    if(path==='subscriptions/checkout' && typeof data.url==='string' && new URL(data.url).protocol==='https:') return json({url:data.url});
    return unavailable(path);
  } catch {return unavailable(path);}
}

export async function flowcyMedia(request,path) {
  if (request.method==='POST' && request.headers.get('origin')!==editorOrigin(request)) return json({code:'invalid_origin'},403);
  try {
    const token=await accountToken(request);
    if(!token) return json({code:'signed_out'},401);
    const root=new URL(process.env.FLOWCY_BASE_URL || 'https://www.flowcy.dev');
    const timeout=path==='ai/images'?115000:path==='ai/speech'?85000:path==='ai/videos'?85000:25000;
    const call=(target,options={})=>fetch(new URL('/api/v1/'+target,root),{...options,redirect:'error',
      headers:{authorization:'Bearer '+token,'content-type':'application/json',...(options.headers || {})},cache:'no-store',
      signal:AbortSignal.any([request.signal,AbortSignal.timeout(options.timeout ?? timeout)])});

    if(request.method==='POST') {
      const sub=await call('subscriptions',{timeout:12000});
      if(sub.status===401 || sub.status===403) return json({code:'signed_out'},401);
      if(!sub.ok) return unavailable('subscriptions');
      const {tier}=await sub.json();
      if(!['free','plus'].includes(tier)) return unavailable('subscriptions');
      if(tier==='free') return json({code:'subscription_required'},403);

      if(Number(request.headers.get('content-length'))>1_000_000) return json({code:'request_too_large'},413);
      const raw=await request.text();
      if(Buffer.byteLength(raw)>1_000_000) return json({code:'request_too_large'},413);
      try {JSON.parse(raw);} catch {return json({code:'invalid_request'},400);}
      const idempotencyKey=request.headers.get('idempotency-key') || randomUUID();
      const upstream=await call(path,{method:'POST',body:raw,headers:{'Idempotency-Key':idempotencyKey}});
      if(!upstream.ok) return mapUpstreamError(upstream,path);
      const data=await upstream.json();
      return json(data,upstream.status);
    }

    // GET /api/v1/jobs/[jobId] (and optional ?download=1 for server-side CORS-safe blob fetch)
    const upstream=await call(path,{method:'GET'});
    if(!upstream.ok) return mapUpstreamError(upstream,path);
    const data=await upstream.json();
    const download=new URL(request.url).searchParams.get('download')==='1';
    if(download) {
      const targetUrl=data.result_url || data.result_urls?.[0];
      if(typeof targetUrl!=='string') return json({code:'not_ready'},409);
      const parsed=new URL(targetUrl);
      if(!['https:','http:'].includes(parsed.protocol)) return json({code:'media_unavailable'},502);
      const mediaRes=await fetch(parsed,{cache:'no-store',redirect:'follow',
        signal:AbortSignal.any([request.signal,AbortSignal.timeout(55000)])});
      if(!mediaRes.ok || !mediaRes.body) return unavailable(path);
      const contentType=mediaRes.headers.get('content-type') || 'video/mp4';
      return new Response(mediaRes.body,{status:200,headers:{...privateHeaders,'Content-Type':contentType,'X-Content-Type-Options':'nosniff'}});
    }
    return json(data);
  } catch {return unavailable(path);}
}
