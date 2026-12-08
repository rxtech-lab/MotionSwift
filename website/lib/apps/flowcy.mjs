import {z} from 'zod';
import {definitionSchema,validateDefinition,appProject,initialAnswers} from './definition.mjs';
import {neonApp,drawApp,reviewLookupResults} from './templates.mjs';

import {reviewVideo} from '../editor/video-review.mjs';

const question = z.strictObject({
  question:z.string().trim().min(1).max(500),
  header:z.string().trim().min(1).max(60).optional(),
  multiSelect:z.boolean(),
  options:z.array(z.strictObject({label:z.string().trim().min(1).max(100),
    description:z.string().max(180).optional()})).min(2).max(6),
});
const ask = z.strictObject({questions:z.array(question).length(1)});
const proposal = z.strictObject({name:z.string().trim().min(1).max(160),app:definitionSchema});
export const appTools = [
  {kind:'custom',name:'ask_question',description:'Ask one design question. The creator can pick labeled options or write a custom answer.',
    inputSchema:z.toJSONSchema(ask)},
  {kind:'custom',name:'request_confirmation',description:'Propose a complete version of the app for preview. Apply requires the creator’s confirmation.',
    inputSchema:z.toJSONSchema(proposal)},
];
export const authorPrompt = `You design MotionSwift interactive video apps. Speak in the creator’s language. At the beginning of a new design, ask one design question about a meaningful visual or playback choice. Wait for the tool answer before proposing the app. Call one tool at a time. Use request_confirmation with a proposal name and complete app. Studio reviews rendered frames before showing the proposal. Apply is decided by the user. After Apply, acknowledge their decision and wait for another request. Revise means ask for the remaining design feedback or propose an updated version. For a rejected validation result, correct the complete proposal. Use the catalog fields and bind them to existing video properties. Supported canvas scenes are animated neon and GitHub Year Wrap. Use the neon scene for editable title cards. Colors must be hex. For GitHub Year Wrap use github-profile then github-year then orientation and final preview. Never set soundtrack. Every step's next must be the immediate next step ID or null on the final step. Example: ${JSON.stringify(neonApp)}`;

export function pendingCall(call) {
  if (call.name === 'ask_question') {
    const {questions:[question]} = ask.parse(call.arguments);
    if (new Set(question.options.map(option => option.label)).size !== question.options.length) throw Error('Question options must have distinct labels.');
    return {...call,question};
  }
  if (call.name !== 'request_confirmation') throw Error('Unknown app action.');
  const {name,app} = proposal.parse(call.arguments);
  return {...call,name:call.name,title:name,app:validateDefinition(app)};
}

export function assistantMessage(message, calls) {
  return {role:'assistant',content:[
    ...(message ? [{type:'text',text:message}] : []),
    ...calls.map(call => ({type:'tool-call',toolCallId:call.id,toolName:call.name,input:call.arguments})),
  ]};
}

export const toolAnswer = (call,value) => ({role:'tool',content:[
  {type:'tool-result',toolCallId:call.id,toolName:call.name,output:{type:'json',value}},
]});

export async function reviewProposal(definition,history,modelId,signal) {
  const project = appProject(definition,initialAnswers(definition));
  const results = reviewLookupResults();
  const directions = history.flatMap(message => {
    if (message.role === 'user') return [message.content];
    if (message.role !== 'tool') return [];
    return message.content.flatMap(part => part.output?.value?.answers ?? []);
  }).slice(-8);
  const brief = JSON.stringify({directions,title:definition.title,description:definition.description,
    orientation:project.values.orientation,sampleGitHubData:project.values.kind === 'github-wrap'});
  return reviewVideo({project,frames:project.frames,render:(canvas,frame) => drawApp(canvas,project,results,frame),
    brief,modelId,signal});
}

// Trim at user turns, or at complete tool exchanges when a single design discussion is long.
export function recentAppHistory(history,limit) {
  if (history.length <= limit && (!history.length || history[0].role === 'user')) return history;
  const start = Math.max(0,history.length-limit);
  const nextUser = history.findIndex((entry,i) => i >= start && entry.role === 'user');
  if (nextUser >= 0) return history.slice(nextUser);
  const prompt = history.slice(0,start).findLast(entry => entry.role === 'user');
  const assistant = history.findIndex((entry,i) => i >= start+(prompt ? 1 : 0) && entry.role === 'assistant');
  return [...(prompt ? [prompt] : []),...(assistant < 0 ? [] : history.slice(assistant))];
}
