import {execFileSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const repo = fileURLToPath(new URL('../', import.meta.url));
const cli = process.env.MOTIONSWIFT_CLI || path.join(repo,'.build/release/motionswift');
const dest = path.resolve(process.argv[2] || path.join(repo,'tests/browser-package/references'));
mkdirSync(dest, {recursive:true});
function refs(source, composition, name, frames, edits = []) {
  const project = mkdtempSync(path.join(tmpdir(),'ms-ref-'));
  cpSync(path.join(repo,source), project, {recursive:true});
  for (const [file, old, replacement] of edits) {
    const target = path.join(project,file);
    const text = readFileSync(target,'utf8');
    if (!text.includes(old)) throw Error('Reference edit no longer matches ' + file);
    writeFileSync(target, text.replace(old,replacement));
  }
  for (const frame of frames) {
    execFileSync(cli, ['still','--project',project,composition,path.join(dest,name+'-'+frame+'.png'),'--backend=cpu','--frame='+frame]);
  }
}
refs('Examples/MotionStudio/SampleProject','Pulse','Pulse',[0,15,45,89]);
refs('Examples/MotionStudio/SampleProject','Pulse','Pulse-x96',[0,15,45,89],[['src/Pulse.tsx','left: 32','left: 96']]);
refs('Examples/BrowserTitles','Title','Title',[15]);
refs('Examples/BrowserTitles','Title','Title-edited',[15],[['src/index.tsx','Frame Study','Cut Two']]);
refs('Examples/BrowserTitles','Title','Title-delayed',[15,45],[
  ['src/index.tsx','registerRoot} from','registerRoot, Sequence} from'],
  ['src/index.tsx',"<div style={{position: 'absolute', left: 52","<Sequence from={30}><div style={{position: 'absolute', left: 52"],
  ['src/index.tsx','Frame Study</div>', 'Frame Study</div></Sequence>'],
]);
