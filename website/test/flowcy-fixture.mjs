import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';

export async function flowcyFixture({appTurn}={}) {
  const grants=new Map();
  const accessTokens=new Map(), refreshTokens=new Map();
  const state={tier:'free',mode:'normal',turns:[],calls:[],meter:'normal',release:null,
    refreshRequests:0,refreshMode:'rotate',issueRefreshToken:true,expireAccessTokens:()=>accessTokens.clear()};
  const reset='2026-12-20T12:00:00.000Z';
  function issueTokens(clientId,includeRefresh) {
    const now=Date.now(), accessToken='fixture-account-'+randomUUID();
    accessTokens.set(accessToken,now+3_600_000);
    const tokens={access_token:accessToken,expires_in:3600};
    if (includeRefresh) {
      tokens.refresh_token='fixture-refresh-'+randomUUID();
      refreshTokens.set(tokens.refresh_token,{clientId,expires:now+30*86_400_000});
    }
    return tokens;
  }
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    state.calls.push(url.pathname);
    const json=(body,status=200,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(body));};
    let body='';
    for await(const chunk of req) body+=chunk;
    if(url.pathname==='/api/oauth/authorize') {
      const q=url.searchParams, code=randomUUID();
      grants.set(code,{challenge:q.get('code_challenge'),redirect:q.get('redirect_uri'),clientId:q.get('client_id')});
      const dest=new URL(q.get('redirect_uri'));
      dest.search=new URLSearchParams({code,state:q.get('state')});
      res.writeHead(303,{location:dest.href});res.end();return;
    }
    if(url.pathname==='/api/oauth/token') {
      const form=new URLSearchParams(body), clientId=form.get('client_id');
      if(form.get('client_secret')!=='fixture-client-secret') return json({error:'invalid_client'},401);
      if(form.get('grant_type')==='refresh_token') {
        state.refreshRequests++;
        if(state.refreshMode==='outage') return json({error:'temporarily_unavailable'},503);
        const refresh=refreshTokens.get(form.get('refresh_token'));
        if(!refresh || refresh.clientId!==clientId || refresh.expires<=Date.now() || state.refreshMode==='revoked') {
          return json({error:'invalid_grant'},400);
        }
        const rotate=state.refreshMode!=='omit';
        if(rotate) refresh.expires=Math.min(refresh.expires,Date.now()+30_000);
        return json(issueTokens(clientId,rotate));
      }
      const grant=grants.get(form.get('code'));
      grants.delete(form.get('code'));
      const verifier=form.get('code_verifier');
      if(form.get('grant_type')!=='authorization_code' || !grant || grant.clientId!==clientId || grant.redirect!==form.get('redirect_uri') ||
        !verifier || grant.challenge!==createHash('sha256').update(verifier).digest('base64url')) return json({},400);
      return json(issueTokens(clientId,state.issueRefreshToken));
    }
    const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if((accessTokens.get(token) ?? 0)<=Date.now()) return json({error:'Requires account'},401);
    if(url.pathname==='/api/oauth/userinfo') return json({sub:'local-account'});
    if(url.pathname==='/api/v1/subscriptions') return state.tier==='outage'?json({error:'Raw billing error'},503):json({tier:state.tier,stripeCustomerId:'hidden'});
    if(url.pathname==='/api/v1/subscriptions/checkout') return json({url:'https://checkout.motion.test/session'});
    if(url.pathname==='/api/v1/agent/models') return json({models:[
      {modelId:'local/model',displayName:'Studio model',pricing:{input:3}},
      {modelId:'local/quick',displayName:'Studio Quick'},
    ]});
    if(url.pathname==='/api/v1/agent/usage') {
      if(state.meter==='outage') return json({error:'Raw billing error'},503);
      const rows=[{key:'agent_cost_5h',used:40,limit:state.meter==='unlimited'?null:100},
        {key:'agent_cost_7d',used:202,limit:null},{key:'agent_cost_30d',used:0,limit:0}];
      return json({unit:'micro_usd',meters:rows.filter((_,i)=>!(state.meter==='missing' && i===0)).map(m=>({...m,resetsAt:reset,remaining:12345}))});
    }
    const completions=url.pathname==='/api/v1/chat/completions';
    if(completions || url.pathname==='/api/v1/agent/chat') {
      if(completions && state.mode==='legacy-upstream') return json({},404);
      const turn=JSON.parse(body);
      state.turns.push(turn);
      const reject=({error,code,...details},status,headers)=>json(completions ? {error:{message:error,code}} : {error,code,...details},status,headers);
      if(state.mode==='allowance' || state.mode==='general') return reject({code:'allowance_insufficient',error:'Raw billing error',
        ...(state.mode==='allowance'?{window:'5h',resetsAt:reset}:{}),amount:800000},429);
      if(state.mode==='rate') return reject({code:'rate_limited',error:'Raw billing error'},429,{'retry-after':'12'});
      if(state.mode==='legacy-tools') return reject({error:'Invalid chat request'},400);
      if(state.mode==='unavailable-model') return reject({error:'Agent model is not available'},403);
      if(state.mode==='too-large') return reject({error:'Request too large'},413);
      if(state.mode==='admission-outage') return reject({code:'admission_unavailable',error:'Raw billing error'},503);
      res.writeHead(200,{'content-type':completions?'text/event-stream':'application/x-ndjson'});
      let toolIndex=0;
      const data=value=>res.write('data: '+JSON.stringify(value)+'\n\n');
      const choice=(delta,reason=null)=>data({choices:[{index:0,delta,finish_reason:reason}],usage:null});
      function event(e) {
        if(!completions) {res.write(JSON.stringify(e)+'\n');return;}
        if(e.type==='text') choice({content:e.text});
        if(e.type==='tool-call') choice({tool_calls:[{index:toolIndex++,id:e.id,type:'function',
          function:{name:e.name,arguments:JSON.stringify(e.arguments)}}]});
        if(e.type==='error') data({error:{message:e.error}});
        if(e.type==='finish') {
          choice({},toolIndex?'tool_calls':'stop');
          data({choices:[],usage:{prompt_tokens:1234,completion_tokens:56,total_tokens:1290,details:'fixture-only'}});
          res.write('data: [DONE]\n\n');
        }
      }
      if(completions) choice({role:'assistant'});
      const finish=message=>event({type:'tool-call',id:'finish-change',name:'finish',arguments:{message}});
      const edit=(id,files)=>({type:'tool-call',id,name:'edit_remotion_files',arguments:{files}});
      const last=turn.messages.at(-1);
      const frameTool=turn.tools.some(tool=>(tool.function?.name ?? tool.name)==='review_frame');
      if (frameTool && !completions && last.role==='user' && Array.isArray(last.content)) {
        const images=last.content.filter(part=>part.type==='image');
        const requested=last.content[0].text==='Frame 17';
        assert.equal(images.length,requested ? 1 : 3);
        for (const part of images) assert.match(part.image,/^data:image\/jpeg;base64,\/9j\//);
        if (requested) {
          const output=turn.messages.at(-2).content[0];
          assert.deepEqual(output.output.value,{frame:17,rendered:true});
          event({type:'text',text:'Frame 17 shows the title inside the canvas.'});
        } else if (state.mode==='summary-error') event({type:'error'});
        else if (appTurn) event({type:'tool-call',name:'review_frame',id:'review-extra',arguments:{frame:17}});
        else event({type:'text',text:'The sampled title stays legible through the closing frame.'});
        event({type:'finish'});
        res.end();return;
      }
      if (frameTool && (last.content==='Inspect frame 17' || state.mode==='inspect')) {
        event({type:'tool-call',name:'review_frame',id:'read-frame',arguments:{frame:17}});
        event({type:'finish'});
        res.end();return;
      }
      if (appTurn && last.role==='tool' && typeof last.content==='string' && last.content.includes('"decision":"Apply"')) {
        event({type:'text',text:'Your reviewed design is applied.'});
        event({type:'finish'});
        res.end();return;
      }
      if (appTurn && turn.tools.some(tool => (tool.function?.name ?? tool.name) === 'ask_question')) {
        for (const output of await appTurn(turn)) event(output);
        event({type:'finish'});
        res.end();return;
      }
      if(turn.tools.length===1) {
        if(state.mode==='summary-error') event({type:'error'});
        else {finish('I compiled the updated Remotion files.');event({type:'finish'});}
        res.end();return;
      }
      const {source:current,correction}=JSON.parse(turn.messages.at(-1).content);
      if(state.mode==='confirm' || state.mode==='legacy-upstream') {
        event({type:'text',text:'The edit is saved.'});
      } else if(state.mode==='hello-world' || state.mode==='new-chat-edit' || state.mode==='summary-error') {
        const path='RenderComp/BokehCircles.tsx';
        const text=state.mode==='hello-world'?'Hello World':state.mode==='new-chat-edit'?'Opening in a new chat':'Fallback title';
        const source=state.mode==='hello-world' && !correction ? 'const = ;'
          : current.files[path].replace(/label: "[^"]*"/,`label: "${text}"`);
        event(edit(state.mode==='summary-error'?'fallback-source':'hello-world',[{path,source}]));
        if(state.mode==='new-chat-edit') finish('The scene change is ready.');
      } else if(state.mode==='invalid' || state.mode==='invalid-finish') {
        event(edit('invalid',[{path:current.entry,source:'const = ;'}]));
        if(state.mode==='invalid-finish') finish('The scene change is ready.');
      } else {
        const entry=`import {Composition, registerRoot} from 'remotion'; import {Scene} from './Scene';
          registerRoot(() => <Composition id="Scene" component={Scene} width={640} height={360} fps={30} durationInFrames={150} />);`;
        const scene=`import {AbsoluteFill, useCurrentFrame} from 'remotion'; import {title} from './title';
          export function Scene() { const frame=useCurrentFrame(); return <AbsoluteFill style={{backgroundColor:'#132923',color:'#ffffff',
            justifyContent:'center',alignItems:'center'}}><div style={{transform:'translateY('+Math.max(0,40-frame)+'px)'}}>{title}</div></AbsoluteFill>; }`;
        const main=edit('create-title',[{path:'index.tsx',source:entry},{path:'Scene.tsx',source:scene}]);
        event(main);
        event(edit('title-module',[{path:'title.ts',source:'export const title = "Opening Title";'}]));
        if(state.mode==='duplicate') {
          event(main);
          finish('The opening title now rises into view.');
          event({type:'text',text:'Unexpected continuation'});
          event(edit('late-edit',[{path:'title.ts',source:'export const title = "Late rename";'}]));
        }
      }
      if(state.mode==='manual') await new Promise(resolve=>{state.release=resolve;});
      if(state.mode==='terminal') event({type:'error',error:'Raw billing error'});
      else if(state.mode!=='interrupt') event({type:'finish'});
      if(state.mode==='late-error') event({type:'error'});
      res.end();return;
    }
    json({},404);
  }).listen(0,'127.0.0.1');
  await once(server,'listening');
  return {state,server,url:'http://127.0.0.1:'+server.address().port};
}
