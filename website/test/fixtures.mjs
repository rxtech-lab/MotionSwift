import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createClient} from '@libsql/client';
import {suites} from '../lib/schema.mjs';

export const repo = 'rxtech-lab/MotionSwift';
export const sha = char => char.repeat(40);
export const row = (key,label,value,unit = 's') => ({key,label,value,unit,statistic:'median',config:'release-metal-30',
  settings:'Release · Metal · 1920 × 1080 · 30 fps',status:'measured',samples:[value]});
export function fixture({id=8103, number=id, attempt=2, pr=27, base='a', head='c', tested='d', time=8, cpu='Apple M2 Pro', day=7,
  outcome='success', title=pr ? 'Reuse decoded frames in live preview' : 'Update render scheduler'} = {}) {
  const measurements = {
    short:[{...row('render','Render 150 frames',time),samples:[time - .1,time,time + .1]}],
    sustained:[{...row('stall','Longest playback stall',pr ? 2 : 0,'ms'),statistic:'maximum'}],
    'test-film':pr ? [] : [row('film','Export trailer',24)],
    three:pr ? [row('mesh','Mesh upload wait',0,'ms')] : [],
    lyrics:[row('lyric','Glyph cache wait',0,'ms')],
  };
  return {version:1,repository:repo,runId:id,runNumber:number,attempt,prNumber:pr,title,headSha:sha(head),baseSha:sha(base),testedSha:sha(tested),
    measuredAt:`2026-12-0${day}T08:00:00Z`,workflowOutcome:outcome,hasArtifact:true,
    suites:Object.keys(suites).map(id => ({id, outcome:pr && id === 'test-film' ? 'skipped' : 'complete',
      ...(pr && id === 'test-film' && {reason:'Not scheduled'}), machine:cpu,settings:'Release · Metal',measurements:measurements[id]}))};
}
export const mainFixture = () => fixture({id:8100,attempt:1,pr:null,base:'9',tested:'a',head:'a',day:6,time:10});
export const pullInfo = (head='c') => ({repository:repo,number:27,headSha:sha(head),title:'Reuse decoded frames in live preview',updatedAt:'2026-12-07T10:00:00Z'});

export async function localDatabase(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(),'ms-history-'));
  const db = createClient({url:'file:' + path.join(dir,'reports.db')});
  t.after(() => {db.close();rmSync(dir,{recursive:true,force:true});});
  await db.executeMultiple(readFileSync(new URL('../migrations/001_reports.sql',import.meta.url),'utf8'));
  return db;
}
