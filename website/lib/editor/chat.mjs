import {applyOperations,flowcyEditTool,isSceneOperation} from './edits.mjs';
import {requestToolTurn} from './flowcy-tools.mjs';

export function sceneContext(project,scene) {
  return {project:project.name,fps:project.fps,width:project.width,height:project.height,
    scene:{id:scene.id,name:scene.name,duration:scene.duration,
      layers:scene.layers.map(({id,name,kind,from,duration,x,y,text,expressions})=>
        ({id,name,kind,from,duration,x,y,text,expressionDriven:Object.keys(expressions)}))}};
}

function planEdits(session,calls) {
  const operations=[], receipts=[];
  for(const call of calls) {
    const args=call.arguments;
    if(Object.keys(args).length!==1 || !Array.isArray(args.operations) || !args.operations.length || args.operations.length>32) {
      return {error:'Pass an operations array with 1–32 edits'};
    }
    const signature=JSON.stringify(args.operations);
    const prior=session.receipts.get(call.id);
    if(prior!==undefined && prior!==signature) throw Error('Conflicting tool call ID');
    if(prior!==undefined) continue;
    receipts.push([call.id,signature]);
    operations.push(...args.operations);
  }
  try {
    return {operations,receipts,next:operations.length ? applyOperations(session.project,operations) : null};
  } catch(error) {
    return {error:error.message};
  }
}

export async function sendTurn({session,scene,prompt,history,modelId,onText,onProposal,signal}) {
  const {id,revision}=session.project;
  const context=sceneContext(session.project,scene);
  async function request(correction) {
    const user={role:'user',content:JSON.stringify({prompt,scene:context,correction})};
    const turn=await requestToolTurn({messages:[...history,user],modelId,tools:[flowcyEditTool],onText,signal,
      onCalls:calls=>onProposal?.(calls.flatMap(({arguments:args})=>Array.isArray(args.operations)
        ? args.operations.slice(0,32).filter(isSceneOperation) : []).slice(0,32)),
    });
    signal?.throwIfAborted();
    if(session.project.id!==id || session.project.revision!==revision) {
      throw Error('The project changed while Flowcy was responding. Your draft is ready to send again.');
    }
    return turn;
  }

  let turn=await request();
  let edit=planEdits(session,turn.calls);
  if(edit.error) {
    onText?.('');
    onProposal?.([]);
    turn=await request('Studio rejected the previous edit. '+edit.error+
      '. Retry the same request with one corrected batch using the declared operations and fields.');
    edit=planEdits(session,turn.calls);
    if(!edit.next) throw Error('Flowcy could not produce a valid scene change. Your draft is saved.');
  }

  const {message,calls}=turn;
  const {operations,receipts,next}=edit;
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
