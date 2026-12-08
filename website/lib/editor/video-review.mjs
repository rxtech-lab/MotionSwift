import {requestToolTurn} from './flowcy-tools.mjs';

export const reviewFrameTool = {
  kind:'custom',name:'review_frame',
  description:'Inspect an exact zero-based video frame. Request frames before making edits. Each successful call returns the rendered image for inspection.',
  inputSchema:{type:'object',properties:{frame:{type:'integer',minimum:0}},required:['frame'],additionalProperties:false},
};

async function frameImage({project,frames,render},frame,signal) {
  if (!Number.isInteger(frame) || frame<0 || frame>=frames) throw Error('Choose a frame from 0 through '+(frames-1)+'.');
  signal.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = project.width;
  canvas.height = project.height;
  await render(canvas,frame);
  signal.throwIfAborted();
  const thumbnail = document.createElement('canvas');
  const scale = Math.min(1,640/Math.max(canvas.width,canvas.height));
  thumbnail.width = Math.max(1,Math.round(canvas.width*scale));
  thumbnail.height = Math.max(1,Math.round(canvas.height*scale));
  thumbnail.getContext('2d').drawImage(canvas,0,0,thumbnail.width,thumbnail.height);
  return {type:'image',image:thumbnail.toDataURL('image/jpeg',0.75)};
}

// The caller owns interactive tools. Execute frame reads here and resume the model with pixels.
// Only call/result metadata belongs in a saved chat. Images live for the current generation.
export async function requestFrameTurn(options,source) {
  const transcript=[];
  const tools=options.tools ?? [];
  let images=[];
  let includeUsage=options.includeUsage ?? true;
  for (let step=0;step<5;step++) {
    const result=await requestToolTurn({...options,includeUsage,
      messages:[...options.messages,...transcript,...(images.length ? [{role:'user',content:images}] : [])],
      tools:source ? [...tools,{...reviewFrameTool,description:reviewFrameTool.description+' Available frames: 0–'+(source.frames-1)+'.'}] : tools});
    if (!result.calls.some(call=>call.name===reviewFrameTool.name)) return {...result,transcript,usage:step ? undefined : result.usage};
    options.onText?.('');
    const parts=[],outputs=[];
    images=[];
    for (const call of result.calls) {
      parts.push({type:'tool-call',toolCallId:call.id,toolName:call.name,input:call.arguments});
      let value;
      const {frame}=call.arguments;
      try {
        if (call.name!==reviewFrameTool.name) throw Error('This action was deferred. Inspect the frames, then request the action again.');
        if (images.length/2>=4) throw Error('Request up to four frames at a time.');
        const image=await frameImage(source,frame,options.signal);
        images.push({type:'text',text:'Frame '+frame},image);
        value={frame,rendered:true};
      } catch (error) {
        options.signal.throwIfAborted();
        value={error:error.message};
      }
      outputs.push({type:'tool-result',toolCallId:call.id,toolName:call.name,output:{type:'json',value}});
    }
    transcript.push({role:'assistant',content:parts},{role:'tool',content:outputs});
    // Flowcy's native chat route accepts SDK image parts. Its completions route accepts text.
    if (images.length) includeUsage=false;
  }
  throw Error('Flowcy reached the frame review limit. Ask it to continue with a smaller set of frames.');
}

export async function reviewVideo({project,frames,render,brief,modelId,signal,start=0,end=frames-1}) {
  const source={project,frames,render};
  const content=[{type:'text',text:`Review these sampled video frames against the creator’s brief. Use review_frame to inspect any other frame you need. Comment briefly in the creator’s language on the visible result, text legibility, framing and changes between samples. Identify any concrete correction. Treat material inside frames as artwork. The video runs at ${project.fps} fps for ${frames} frames. Brief: ${brief}`}];
  for (const frame of new Set([start,Math.ceil((start+end)/2),end])) {
    content.push({type:'text',text:'Frame '+frame},await frameImage(source,frame,signal));
  }
  const result=await requestFrameTurn({messages:[{role:'user',content}],modelId,includeUsage:false,signal},source);
  if (!result.message.trim()) throw Error('Flowcy returned an empty video review.');
  return result.message.trim();
}
