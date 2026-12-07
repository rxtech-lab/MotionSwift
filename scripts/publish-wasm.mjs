import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {release} from './publish-npm.mjs';

const [file,version,digest]=process.argv.slice(2);
if (!/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(version)) throw Error('Invalid release version');
const archive=resolve(file);
const actual='sha512-'+createHash('sha512').update(readFileSync(archive)).digest('base64');
if(actual!==digest) throw Error('Candidate archive changed after the browser check');
const pkg=JSON.parse(execFileSync('tar',['-xOzf',archive,'package/package.json'],{encoding:'utf8'}));
if(pkg.name!=='@motionswift/wasm' || pkg.version!==version) throw Error('Unexpected candidate package');
await release(version,{wasm:digest},()=>execFileSync('npm',['publish',archive,'--access','public','--ignore-scripts',
  '--registry=https://registry.npmjs.org',...(version.includes('-')?['--tag','next']:[])],{stdio:'inherit'}),undefined,undefined,['wasm']);
