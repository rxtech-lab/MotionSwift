import {createHash,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';

export async function flowcyFixture() {
  const state={tier:'free',mode:'normal',turns:[],calls:[],meter:'normal',release:null};
  const grants=new Map();
  const token='fixture-account-'+randomUUID();
  const reset='2026-12-20T12:00:00.000Z';
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    state.calls.push(url.pathname);
    const json=(body,status=200,headers={})=>{res.writeHead(status,{'content-type':'application/json',...headers});res.end(JSON.stringify(body));};
    let body='';
    for await(const chunk of req) body+=chunk;
    if(url.pathname==='/api/oauth/authorize') {
      const q=url.searchParams, code=randomUUID();
      grants.set(code,{challenge:q.get('code_challenge'),redirect:q.get('redirect_uri')});
      const dest=new URL(q.get('redirect_uri'));
      dest.search=new URLSearchParams({code,state:q.get('state')});
      res.writeHead(303,{location:dest.href});res.end();return;
    }
    if(url.pathname==='/api/oauth/token') {
      const form=new URLSearchParams(body), grant=grants.get(form.get('code'));
      grants.delete(form.get('code'));
      if(!grant || form.get('client_secret')!=='fixture-client-secret' || grant.redirect!==form.get('redirect_uri') ||
        grant.challenge!==createHash('sha256').update(form.get('code_verifier')).digest('base64url')) return json({},400);
      return json({access_token:token,expires_in:3600});
    }
    if(req.headers.authorization!=='Bearer '+token) return json({error:'Requires account'},401);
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
    if(url.pathname==='/api/v1/agent/chat') {
      const turn=JSON.parse(body);
      state.turns.push(turn);
      if(state.mode==='allowance' || state.mode==='general') return json({code:'allowance_insufficient',error:'Raw billing error',
        ...(state.mode==='allowance'?{window:'5h',resetsAt:reset}:{}),amount:800000},429);
      if(state.mode==='rate') return json({code:'rate_limited',error:'Raw billing error'},429,{'retry-after':'12'});
      if(state.mode==='legacy-tools') return json({error:'Invalid chat request'},400);
      if(state.mode==='unavailable-model') return json({error:'Agent model is not available'},403);
      if(state.mode==='too-large') return json({error:'Request too large'},413);
      if(state.mode==='admission-outage') return json({code:'admission_unavailable',error:'Raw billing error'},503);
      res.writeHead(200,{'content-type':'application/x-ndjson'});
      const event=e=>res.write(JSON.stringify(e)+'\n');
      const context=JSON.parse(turn.messages.at(-1).content).scene;
      const ops=[{op:'create_text',sceneId:context.scene.id,layerId:'local-title',text:'Opening Title',from:0,duration:60,x:52,y:130,entrance:'rise'}];
      const edit={type:'tool-call',id:'create-title',name:'apply_scene_edit',arguments:{operations:ops}};
      if(state.mode==='duplicate') {
        ops[0].sceneId='opening-scene';
        ops.unshift({op:'create_scene',sceneId:'opening-scene',name:'Opening',duration:90});
      }
      if(state.mode==='invalid'){edit.id='invalid';ops[0].layerId='another';ops.push({op:'set_text',layerId:'absent',text:'Invalid'});}
      if(state.mode==='manual'){edit.id='manual';ops[0].layerId='late';}
      if(state.mode==='interrupt' || state.mode==='terminal'){edit.id='incomplete';ops[0].layerId='pending';}
      if(state.mode==='confirm'){event({type:'text',text:'The edit is saved.'});}
      else {event({type:'text',text:'Add an opening title with a rising entrance.'});event(edit);}
      if(state.mode==='manual') await new Promise(resolve=>{state.release=resolve;});
      if(state.mode==='duplicate') event(edit);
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
