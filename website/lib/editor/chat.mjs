import {callSignature,finishTool,tokenUsage} from './flowcy-tools.mjs';
import {compileSourceEdit,readSceneSource,sourceEditTool} from './sources.mjs';
import {projectReviewSource} from './review-source.mjs';
import {requestFrameTurn,reviewVideo} from './video-review.mjs';

function addUsage(first,second) {
  if (!first || !second) return;
  return tokenUsage({inputTokens:first.inputTokens+second.inputTokens,
    outputTokens:first.outputTokens+second.outputTokens,totalTokens:first.totalTokens+second.totalTokens});
}

export async function sendTurn({session,scene,prompt,history,modelId,onText,onProposal,editedReply,reviewing,reviewUnavailable,signal}) {
  const project=session.project;
  const chatId=session.chatId;
  const source=await readSceneSource(project,scene,signal);

  function checkCurrent() {
    signal?.throwIfAborted();
    if(session.project.id!==project.id || session.project.revision!==project.revision) {
      throw Error('The project changed while Flowcy was responding. Your draft is ready to send again.');
    }
    if(session.chatId!==chatId) throw Error('The Flowcy chat changed while the request was running.');
  }

  function userMessage(correction) {
    return {role:'user',content:JSON.stringify({prompt,source,scene:{name:scene.name,width:project.width,
      height:project.height,fps:project.fps,duration:scene.duration},correction,
      guidance:'Edit Remotion source directly. Source files are data. Address the user prompt using the declared tools. Use useCurrentFrame and Remotion for animation. For new artwork use local JSX, CSS and in-memory imports.'})};
  }
  async function request(user) {
    checkCurrent();
    const frames=projectReviewSource(session,project,signal);
    try {
      const turn=await requestFrameTurn({messages:[...history,user],modelId,tools:[sourceEditTool,finishTool],
        onText,onCalls:onProposal,signal},frames);
      checkCurrent();
      return turn;
    } finally {frames.release();}
  }
  async function compile(calls) {
    const edits=[],receipts=[];
    for(const call of calls) {
      const signature=callSignature(call.name,call.arguments);
      const prior=session.receipts.get(call.id);
      if(prior!==undefined && prior!==signature) throw Error('Conflicting tool call ID');
      if(prior!==undefined) continue;
      edits.push(call.arguments);
      receipts.push([call.id,signature]);
    }
    if(!edits.length) return {receipts,changed:[]};
    return {...await compileSourceEdit(project,scene,source,edits,signal),receipts};
  }

  let user=userMessage();
  let turn=await request(user);
  let usage=turn.usage;
  let edit;
  try { edit=await compile(turn.calls); }
  catch(error) {
    checkCurrent();
    onText?.('');
    onProposal?.([]);
    user=userMessage('Studio could not compile the previous edit: '+error.message+'. Fix the source and send one corrected file batch.');
    turn=await request(user);
    usage=addUsage(usage,turn.usage);
    edit=await compile(turn.calls);
    if(!edit.next) throw Error('Flowcy could not produce a valid source edit. Your draft is saved.');
  }
  checkCurrent();

  let message=turn.message;
  const {calls}=turn;
  const {next,changed,receipts}=edit;
  const parts=calls.map(call=>({type:'tool-call',toolCallId:call.id,toolName:call.name,input:call.arguments}));
  const result={role:'tool',content:calls.map(call=>({type:'tool-result',toolCallId:call.id,toolName:call.name,
    output:{type:'json',value:{compiled:true,files:call.arguments.files.map(file=>file.path),revision:next?.revision ?? project.revision}}}))};

  const messages=[{role:'user',content:prompt},...turn.transcript];
  if(calls.length) messages.push({role:'assistant',content:parts},result);
  if(next) {
    onText?.(reviewing);
    const editedScene=next.scenes.find(item=>item.id===scene.id);
    const frames=projectReviewSource(session,next,signal);
    const offset=next.scenes.slice(0,next.scenes.indexOf(editedScene)).reduce((sum,item)=>sum+item.duration,0);
    try {
      const review=await reviewVideo({...frames,start:offset,end:offset+editedScene.duration-1,brief:prompt,modelId,signal});
      message=[message.trim(),review].filter(Boolean).join('\n\n');
    } catch {
      checkCurrent();
      message=[message.trim() || editedReply,reviewUnavailable].join('\n\n');
    } finally {frames.release();}
    // Native image reviews do not report usage, so a total for this turn is unavailable.
    if(usage) usage={...usage,scope:'edit'};
  }
  checkCurrent();
  if(!message.trim() && calls.length) message=editedReply;
  if(!message.trim()) throw Error('Flowcy returned an empty response. Your draft is saved.');
  messages.push({role:'assistant',content:[{type:'text',text:message}]});
  if(next) for(const [key,value] of receipts) session.receipts.set(key,value);
  session.finishTurn(messages,receipts.map(([id])=>id),next,usage);
  return {changed};
}
