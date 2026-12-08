import assert from 'node:assert/strict';
import {spawn, execFileSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium,expect,webkit} from '@playwright/test';
import {PNG} from '../../tests/node_modules/pngjs/lib/png.js';
import {comparePixels} from '../../tests/tools/compare.mjs';

const website = fileURLToPath(new URL('../',import.meta.url));
const fixture = path.resolve(website,'../tests/browser-package');
const dir = mkdtempSync(path.join(tmpdir(),'ms-next-consumer-'));
const spec = process.argv[2];
if (!spec) throw Error('Supply an absolute candidate archive or an exact public version');
const deps = JSON.parse(readFileSync(path.join(website,'package.json'),'utf8')).dependencies;
writeFileSync(path.join(dir,'package.json'), JSON.stringify({name:'ms-consumer',private:true,type:'module',
  dependencies:Object.fromEntries(['next','react','react-dom'].map(key=>[key,deps[key]]))}));
cpSync(path.join(fixture,'app'),path.join(dir,'app'),{recursive:true});
cpSync(path.join(website,'public/samples/MotionPreview.jsx'),path.join(dir,'app/react-example/page.jsx'));
execFileSync('npm',['install','--no-audit','--no-fund','--save-exact',spec.startsWith('/') ? spec : '@motionswift/wasm@'+spec],
  {cwd:dir,stdio:'inherit'});
execFileSync(process.execPath,['--input-type=module','-e',"import {copyAssets} from '@motionswift/wasm/assets'; await copyAssets('public')"],{cwd:dir});
const next = path.join(dir,'node_modules/next/dist/bin/next');
execFileSync(process.execPath,[next,'build'],{cwd:dir,stdio:'inherit'});
const socket = createServer().listen(0,'127.0.0.1');
await once(socket,'listening');
const port = socket.address().port;
await new Promise(done=>socket.close(done));
const server = spawn(process.execPath,[next,'start','-H','127.0.0.1','-p',String(port)],{cwd:dir,stdio:'inherit'});
let browser;
try {
  const origin = 'http://127.0.0.1:'+port;
  for(let i=0;i<150;i++) {
    try { if ((await fetch(origin)).ok) break; } catch {}
    await delay(200);
  }
  for (const name of (process.env.EDITOR_BROWSERS || 'chromium').split(',')) {
    const engine={chromium,webkit}[name];
    if(!engine) throw Error('Unknown browser '+name);
    browser = await engine.launch({channel:name==='chromium'?process.env.BROWSER_CHANNEL:undefined});
    console.log('Browser',name,browser.version());
    const page = await browser.newPage();
    await page.goto(origin);
    await page.getByText('Frame ready',{exact:true}).waitFor({timeout:20000});
    const cases = [
      ...[89,0,45,15].flatMap(frame => [['Pulse','Pulse',frame,{}],['Pulse','Pulse-x96',frame,{x:96}]]),
      ['Title','Title',15,{}], ['Title','Title-edited',15,{text:'Cut Two'}],
      ...[15,45].map(frame=>['Title','Title-delayed',frame,{from:30,duration:60}]),
    ];
    for (const [example, name, frame, patch] of cases) {
      const url = await page.evaluate(args => window.sampleMotionFrame(...args), [example,frame,patch]);
      const actual = PNG.sync.read(Buffer.from(url.split(',')[1],'base64'));
      const expected = PNG.sync.read(readFileSync(path.join(fixture,'references',name+'-'+frame+'.png')));
      const result = comparePixels(expected,actual);
      console.log(name,frame,result.different+'/'+result.pixels,(result.diffRatio*100).toFixed(3)+'%');
      assert.ok(result.pass, 'Native CPU comparison exceeded 0.3%');
    }
    await page.goto(origin + '/files');
    const rendered = page.locator('#rendered');
    const canvas = page.getByLabel('MotionSwift preview');
    const inspector = page.getByRole('region', {name:'Inspector'});
    const pixel = (x,y) => canvas.evaluate((node, [x,y]) => Array.from(node.getContext('2d').getImageData(x,y,1,1).data), [x,y]);
    await expect(rendered).toHaveText('0', {timeout:15000});
    assert.deepEqual(await pixel(1,1), [255,0,0,255]);
    await page.getByRole('button', {name:'Seek to five'}).click();
    await expect(rendered).toHaveText('5', {timeout:15000});
    assert.deepEqual(await pixel(1,1), [16,32,48,255]);
    assert.deepEqual(await pixel(21,1), [255,0,0,255]);
    await canvas.click({position:{x:21,y:1}});
    await inspector.getByText(/scenes\/Moving\.jsx:/, {exact:false}).first().waitFor();
    assert.ok((await page.getByLabel('Inspect layer').inputValue()).includes('scenes/Moving.jsx'));
    await page.getByLabel('Inspect layer').selectOption('');
    await inspector.getByText('Moving', {exact:true}).waitFor();
    await page.getByRole('slider', {name:'Frame'}).focus();
    await page.keyboard.press('ArrowRight');
    await expect(rendered).toHaveText('6', {timeout:15000});
    await page.getByRole('button', {name:'Play', exact:true}).click();
    await expect(rendered).toHaveText('11', {timeout:15000});
    await page.getByRole('button', {name:'Broken import'}).click();
    await page.getByRole('alert').filter({hasText:'Cannot resolve ./missing'}).waitFor();
    await page.getByRole('button', {name:'Update color'}).click();
    await expect(rendered).toHaveText('0', {timeout:15000});
    assert.deepEqual(await pixel(1,1), [0,255,0,255]);
    const direct = await page.evaluate(async () => {
      const files = {'custom.ts': `import {createElement as h} from 'react';
        import {Composition, registerRoot} from 'remotion';
        const side: number = 16;
        const scene = (id: string) => h(Composition, {id, component: () => h('div', {style:{
          backgroundColor:id === 'Blue' ? 'blue' : 'red', width:side, height:side}}),
          width:side, height:side, fps:24, durationInFrames:2});
        registerRoot(() => [scene('Red'), scene('Blue')]);`};
      const controller = new AbortController();
      const renderer = await window.loadMotionFiles(files, {composition:'Blue', signal:controller.signal});
      const canvas = document.createElement('canvas');
      try {
        const skipped = renderer.renderFrame(canvas, 0);
        const snapshot = await renderer.renderFrame(canvas, 1);
        let bounds;
        try { await renderer.renderFrame(canvas, 2); } catch (e) { bounds = e.message; }
        controller.abort();
        return {ids:renderer.compositions.map(c => c.id), skipped:await skipped, frame:snapshot.frame,
          color:snapshot.layers[0].color, bounds, afterAbort:await renderer.renderFrame(canvas, 0)};
      } finally { renderer.release(); }
    });
    assert.deepEqual(direct, {ids:['Red','Blue'], skipped:false, frame:1, color:'#0000ff',
      bounds:'Frame outside composition: 2', afterAbort:false});
    const isolated = await page.evaluate(async () => {
      const files = {'index.tsx': `import {AbsoluteFill, Composition, registerRoot} from 'remotion';
        if (self.origin !== 'null') throw Error('Expected an opaque origin');
        function Scene() {return <AbsoluteFill style={{backgroundColor:'#112233'}} />;}
        registerRoot(() => <Composition id="Isolated" component={Scene} width={24} height={24} fps={24} durationInFrames={2} />);`};
      const renderer = await window.loadMotionFiles(files, {isolated:true});
      try {
        const canvas = document.createElement('canvas');
        const snapshot = await renderer.renderFrame(canvas, 1);
        return snapshot.layers[0].color;
      } finally { renderer.release(); }
    });
    assert.equal(isolated,'#112233');
    console.log('Multi-file rendering, shared React controls and source replacement passed');
    await page.goto(origin + '/react-example');
    await expect.poll(() => pixel(125,90)).toEqual([20,33,61,255]);
    await page.getByRole('button', {name:'Jump to midpoint'}).click();
    await expect(page.getByRole('slider', {name:'Frame'})).toHaveValue('45');
    await expect.poll(() => pixel(125,90)).toEqual([252,163,17,255]);
    await canvas.click({position:{x:125,y:90}});
    await expect(inspector).toContainText('Pulse.tsx:');
    console.log('Downloadable React example rendered, sought to frame 45 and inspected the shape');
    await browser.close();
    browser=null;
  }
} finally { await browser?.close(); server.kill(); }
