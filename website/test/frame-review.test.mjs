import assert from 'node:assert/strict';
import {test} from 'node:test';
import {recentAppHistory} from '../lib/apps/flowcy.mjs';
import {requestFrameTurn} from '../lib/editor/video-review.mjs';

test('an invalid frame returns the available range and continues the same turn',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async (_url,init)=>{
    requests.push(JSON.parse(init.body));
    const events=requests.length===1 ? [{type:'tool-call',id:'outside',name:'review_frame',arguments:{frame:90}}]
      : [{type:'text',text:'There are 90 frames.'}];
    return new Response([...events,{type:'finish'}].map(event=>JSON.stringify(event)).join('\n'));
  });
  const prompt={role:'user',content:'Inspect frame 90'};
  const result=await requestFrameTurn({messages:[prompt],signal:new AbortController().signal},
    {frames:90,render:()=>assert.fail('Invalid frames must never render')});
  assert.equal(result.message,'There are 90 frames.');
  assert.deepEqual(requests[1].messages,[prompt,...result.transcript]);
  const output=requests[1].messages.at(-1).content[0];
  assert.equal(output.toolCallId,'outside');
  assert.match(output.output.value.error,/0 through 89/);
});

test('saved and resumed design conversations retain complete tool exchanges',()=>{
  const prompt={role:'user',content:'Make a title'};
  const history=[prompt];
  for (let i=0;i<20;i++) history.push({role:'assistant',content:[{type:'tool-call',toolCallId:String(i)}]},
    {role:'tool',content:[{type:'tool-result',toolCallId:String(i)}]});
  for (const limit of [6,7,16]) {
    const recent=recentAppHistory(history,limit);
    assert.ok(recent.length<=limit);
    assert.equal(recent[0],prompt);
    assert.equal(recent.at(-1),history.at(-1));
    for (let i=1;i<recent.length;i+=2) {
      assert.equal(recent[i].role,'assistant');
      assert.equal(recent[i+1].content[0].toolCallId,recent[i].content[0].toolCallId);
    }
  }
});
