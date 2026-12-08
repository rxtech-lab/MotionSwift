import {z} from 'zod';
import {definitionSchema,validateDefinition} from './definition.mjs';
import {neonApp} from './templates.mjs';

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
export const authorPrompt = `You design MotionSwift interactive video apps. Speak in the creator’s language. Begin with one design question about a meaningful visual or playback choice. Wait for the tool answer before proposing the app. Call one tool at a time. Use request_confirmation with a proposal name and complete app. Apply is decided by the user. Revise means ask for the remaining design feedback or propose an updated version. For a rejected validation result, correct the complete proposal. Use the catalog fields and bind them to existing video properties. Supported canvas scenes are animated neon and GitHub Year Wrap. Use the neon scene for editable title cards. Colors must be hex. For GitHub Year Wrap use github-profile then github-year then orientation and final preview. Never set soundtrack. Every step's next must be the immediate next step ID or null on the final step. Example: ${JSON.stringify(neonApp)}`;

export function pendingCall(call) {
  if (call.name === 'ask_question') {
    const {questions:[question]} = ask.parse(call.arguments);
    if (new Set(question.options.map(option => option.label)).size !== question.options.length) throw Error('Question options must have distinct labels.');
    return {...call,question};
  }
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
