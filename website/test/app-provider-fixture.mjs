import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';

export const pins = [
  {bucket:'fixture-original',key:'original.wav',version:'fixture-first'},
  {bucket:'fixture-updated',key:'updated.wav',version:'fixture-second'},
];

function makeWav(frequency) {
  const wav = Buffer.alloc(44+48000*2*9);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length-8,4);
  wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);
  wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(48000,24);
  wav.writeUInt32LE(96000,28);
  wav.writeUInt16LE(2,32);
  wav.writeUInt16LE(16,34);
  wav.write('data',36);
  wav.writeUInt32LE(wav.length-44,40);
  for (let i=0;i<9*48000;i++) wav.writeInt16LE(Math.round(14000*Math.sin(i*frequency*2*Math.PI/48000)),44+i*2);
  return wav;
}

export async function appProviderFixture() {
  const tracks = [makeWav(220),makeWav(440)];
  const state = {reviews:[],assets:[],lateError:null,reviewHold:null,assetHold:null,invalidAudio:false,holdNextAudio:false};
  const server = createServer(async (request,response) => {
    try {
      const url = new URL(request.url,'http://localhost');
      const json = (body,status=200) => response.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(body));
      if (request.method === 'GET') {
        const index = pins.findIndex(pin => url.pathname === '/'+pin.bucket+'/'+pin.key && url.searchParams.get('versionId') === pin.version);
        if (index < 0) return response.writeHead(404).end();
        state.assets.push(pins[index]);
        if (state.holdNextAudio) {
          state.holdNextAudio = false;
          await new Promise(resolve => {state.assetHold = resolve;});
        }
        const body = state.invalidAudio ? Buffer.from('broken') : tracks[index];
        return response.writeHead(200,{'content-type':'audio/wav','content-length':body.length,'x-amz-version-id':pins[index].version}).end(body);
      }
      let raw = '';
      for await (const chunk of request) raw += chunk;
      const body = JSON.parse(raw);
      if (url.pathname === '/review/language-model') {
        const content = body.prompt.find(message => message.role === 'user').content;
        const submission = JSON.parse(content.find(part => part.type === 'text').text);
        const {version,definition} = submission;
        assert.equal(content.filter(part => ['image','file'].includes(part.type)).length,
          definition.orientations.length*3+(definition.soundtrack ? 1 : 0));
        state.reviews.push({version,title:definition.title,track:definition.soundtrack});
        if (definition.title === 'Neon Sign') await new Promise(resolve => {state.reviewHold = resolve;});
        const decision = definition.title === 'Harmful fixture' ? 'rejected'
          : definition.title === 'Inconclusive fixture' ? 'inconclusive' : 'approved';
        const reason = {approved:'Reviewed all evidence.',rejected:'The fixture violates the review policy.',
          inconclusive:'The reviewer could not read the fixture.'}[decision];
        return json({content:[{type:'text',text:JSON.stringify({decision,reason,reviewedAllContent:decision !== 'inconclusive'})}],
          finishReason:{unified:'stop',raw:'stop'},usage:{inputTokens:{total:12},outputTokens:{total:9}}});
      }

      const {login,from} = body.variables;
      if (login === 'late-error') {
        await new Promise(resolve => {state.lateError = resolve;});
        state.lateErrorReleased = true;
        return json({errors:[{type:'NOT_FOUND'}],data:{user:null}});
      }
      if (login === 'unknown') return json({errors:[{type:'NOT_FOUND'}],data:{user:null}});
      if (login === 'limited') return json({},429);
      const user = from ? {contributionsCollection:{contributionCalendar:{weeks:[]}}}
        : {login,name:login === 'second' ? 'Second Developer' : 'Fixture Developer'};
      return json({data:{user}});
    } catch (error) {
      state.error = error;
      response.writeHead(500).end();
    }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  return {url:'http://127.0.0.1:'+server.address().port,state,server,tracks};
}
