import {applyOperations,editTool} from './edits.mjs';

export function sceneContext(project,scene) {
  return {project:project.name,fps:project.fps,width:project.width,height:project.height,
    scene:{id:scene.id,name:scene.name,duration:scene.duration,
      layers:scene.layers.map(({id,name,kind,from,duration,x,y,text,expressions})=>
        ({id,name,kind,from,duration,x,y,text,expressionDriven:Object.keys(expressions)}))}};
}

export async function readTurn(response,onText,signal,onProposal) {
  const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
  const calls=new Map();
  let pending='', finished=false, message='';
  function event(line) {
    if(!line.trim()) return;
    const e=JSON.parse(line);
    if(finished) throw Error('Unexpected data after Flowcy finished');
    if(e.type==='finish'){finished=true;return;}
    if(e.type==='text' && typeof e.text==='string'){message+=e.text;onText(message);return;}
    if(e.type!=='tool-call' || e.name!==editTool.name || typeof e.id!=='string' || !e.id || e.id.length>256) throw Error('Flowcy interrupted the turn');
    if (calls.has(e.id) && JSON.stringify(calls.get(e.id).arguments)!==JSON.stringify(e.arguments)) throw Error('Conflicting tool call ID');
    calls.set(e.id,e);
    if(calls.size>32) throw Error('Too many tool calls');
    onProposal?.([...calls.values()].flatMap(call => Array.isArray(call.arguments?.operations)
      ? call.arguments.operations.filter(op=>op && typeof op.op==='string').slice(0,32) : []).slice(0,32));
  }
  try {
    while(true) {
      signal?.throwIfAborted();
      const {done,value}=await reader.read();
      if(done) break;
      pending+=value;
      const lines=pending.split('\n');
      pending=lines.pop();
      if(pending.length>1_000_000) throw Error('Invalid response');
      for(const line of lines) event(line);
    }
    event(pending);
    if(!finished) throw Error('Flowcy interrupted the turn');
    return {message,calls:[...calls.values()]};
  } finally {await reader.cancel().catch(()=>{});reader.releaseLock();}
}

export async function sendTurn({session,scene,prompt,history,modelId,onText,onProposal,signal}) {
  const {id,revision}=session.project;
  const user={role:'user',content:JSON.stringify({prompt,scene:sceneContext(session.project,scene)})};
  const response=await fetch('/api/v1/agent/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal,
    body:JSON.stringify({messages:[...history,user],modelId,tools:[editTool]})});
  if(!response.ok) {
    const data=await response.json().catch(()=>({}));
    throw Object.assign(Error('Flowcy could not complete this request'),{detail:data});
  }
  const {message,calls}=await readTurn(response,onText,signal,onProposal);
  signal.throwIfAborted();
  if(session.project.id!==id || session.project.revision!==revision) throw Error('The project changed while Flowcy was responding. Your draft is ready to send again.');
  const operations=[], receipts=[];
  for(const call of calls) {
    const args=call.arguments;
    if(!args || Object.keys(args).length!==1 || !Array.isArray(args.operations) || !args.operations.length) throw Error('Invalid scene edit batch');
    const signature=JSON.stringify(args.operations);
    const prior=session.receipts.get(call.id);
    if(prior!==undefined && prior!==signature) throw Error('Conflicting tool call ID');
    if(prior!==undefined) continue;
    receipts.push([call.id,signature]);
    operations.push(...args.operations);
  }
  const next = operations.length ? applyOperations(session.project,operations) : null;
  const parts=[];
  if(message) parts.push({type:'text',text:message});
  for(const c of calls) parts.push({type:'tool-call',toolCallId:c.id,toolName:c.name,input:c.arguments});
  const messages=[{role:'user',content:prompt},{role:'assistant',content:parts}];
  if(calls.length) messages.push({role:'tool',content:calls.map(c=>({type:'tool-result',toolCallId:c.id,toolName:c.name,
    output:{type:'json',value:{applied:true,revision:next?.revision ?? session.project.revision}}}))});
  if(next) {
    for(const [key,value] of receipts) session.receipts.set(key,value);
    next.lastToolTurn = messages;
    // Capture the history entry before selecting a new scene or updating the local playhead.
    const created=operations.findLast(op=>op.op==='create_text' || op.op==='create_scene');
    if(created) {
      let start=0;
      for(const s of next.scenes) {
        if(s.id===created.sceneId) {next.playhead=start+(created.from ?? 0);break;}
        start+=s.duration;
      }
    }
  }
  session.finishTurn(messages,receipts.map(([id])=>id),next);
  return {messages,message,operations};
}
