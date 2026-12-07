import {execFileSync} from 'node:child_process';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PNG} from '../tests/node_modules/pngjs/lib/png.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const temp=mkdtempSync(path.join(tmpdir(),'motionswift-font-'));
const fonts=path.join(root,'Examples/BrowserTitles/public');
cpSync(fonts,path.join(temp,'public'),{recursive:true});
mkdirSync(path.join(temp,'src'));
const source=`import React from 'react';
import {AbsoluteFill,Composition,registerRoot} from 'remotion';
const Atlas=()=> <AbsoluteFill>{Array.from({length:95},(_,i)=>
  <div key={i} style={{position:'absolute',left:(i%16)*48+8,top:Math.floor(i/16)*56+12,fontFamily:'Press Start 2P',fontSize:32,color:'#f5f4e9'}}>{String.fromCharCode(i+32)}</div>)}</AbsoluteFill>;
registerRoot(()=> <Composition id="Atlas" component={Atlas} width={768} height={336} fps={30} durationInFrames={1}/>);`;
writeFileSync(path.join(temp,'src/index.tsx'),source);
const imagePath=path.join(temp,'atlas.png');
execFileSync(process.env.MOTIONSWIFT_CLI || path.join(root,'.build/release/motionswift'),
  ['still','--project',temp,'Atlas',imagePath,'--frame=0','--backend=cpu']);
const atlas=PNG.sync.read(readFileSync(imagePath));
const pairs=[];
let run=0,previous;
for(let glyph=0;glyph<95;glyph++) {
  for(let y=0;y<34;y++) for(let x=0;x<34;x++) {
    const row=Math.floor(glyph/16)*56+11+y, column=glyph%16*48+7+x;
    const alpha=atlas.data[(row*atlas.width+column)*4+3];
    if(run && (previous!==alpha || run===255)){pairs.push(run,previous);run=0;}
    previous=alpha;
    run++;
  }
}
pairs.push(run,previous);
writeFileSync(path.join(fonts,'PressStart2P-32.mask'),Buffer.from(pairs));
