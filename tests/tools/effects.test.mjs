import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import test from 'node:test';
import {createRequire} from 'node:module';
import {root} from './common.mjs';
const require=createRequire(import.meta.url);
const svg=require('../../js/remotion-shim/svg-host.js');
const node=(type,props={},children=[])=>({type,props,children});

test('SVG host serializes a vector island and rejects unsupported elements/props',()=>{
  assert.match(svg.host(node('svg',{width:100,height:50},[node('path',{d:'M0 0L10 10',stroke:'#fff'})])).src,/stroke="#fff"/);
  for(const child of [node('foreignObject'),node('script'),node('rect',{onClick:()=>{}}),node('path',{fill:'url(https://example.com/a.svg)'}),node('path',{d:'M 0 0 L 1'}),node('g',{transform:'perspective(20)'}),node('rect',{fill:'nonsense'})])
    assert.throws(()=>svg.host(node('svg',{},[child])),/ms\/unsupported/);
  assert.throws(()=>svg.host(node('svg',{},[node('path',{opacity:NaN})])),/unsupported-svg-value/);
  for(const props of [{width:'1e999'},{r:-1},{strokeDasharray:'2 -1'},{transform:'translate(1e999)'}])
    assert.throws(()=>svg.host(node('svg',{},[node('circle',props)])),/unsupported-svg-value/);
});

test('pinned DOM-free packages expose only documented exports and preserve upstream math',()=>{
  const context=vm.createContext({console});
  vm.runInContext(fs.readFileSync(path.join(root,'Sources/MotionPortable/JavaScript/vendor.js'),'utf8'),context);
  const paths=context.__ms_vendor['@remotion/paths'], shapes=context.__ms_vendor['@remotion/shapes'];
  assert.deepEqual(Object.keys(paths).sort(),['evolvePath','getLength','scalePath','translatePath']);
  assert.deepEqual(Object.keys(shapes).sort(),['makeCircle','makeEllipse','makeRect']);
  const upstreamPaths=require('@remotion/paths'),upstreamShapes=require('@remotion/shapes');
  for(const [name,args] of [['makeCircle',{radius:30}],['makeEllipse',{rx:25,ry:15}],['makeRect',{width:60,height:40,cornerRadius:4}]]) {
    assert.equal(JSON.stringify(shapes[name](args)),JSON.stringify(upstreamShapes[name](args)));
    const d=shapes[name](args).path;
    assert.equal(paths.getLength(d),upstreamPaths.getLength(d));
    assert.equal(paths.translatePath(d,10,20),upstreamPaths.translatePath(d,10,20));
    assert.equal(paths.scalePath(d,2,0.5),upstreamPaths.scalePath(d,2,0.5));
    assert.equal(JSON.stringify(paths.evolvePath(0.4,d)),JSON.stringify(upstreamPaths.evolvePath(0.4,d)));
  }
});

test('the shipped SVG renderer calibrates inherited and animated dashes per geometry',()=>{
  const context=vm.createContext({console});
  vm.runInContext(fs.readFileSync(path.join(root,'Sources/MotionPortable/JavaScript/vendor.js'),'utf8'),context);
  const host=context.__ms_vendor.remotion.__svgHost;
  const draw=(type,props)=>host(node('svg',{viewBox:'0 0 200 100'},[
    node('g',{style:{strokeDasharray:'1px, 0.5 10%',strokeDashoffset:-0.25}},[
      node(type,{pathLength:1,...props}),
    ]),
  ])).src;
  for (const [type,props] of [
    ['path',{d:'M10 5h100'}],['line',{x2:'50%'}],['polyline',{points:'0,0 60,0 60,40'}],
    ['polygon',{points:'0,0 50,0'}],['rect',{width:30,height:20}],
  ]) {
    const xml=draw(type,props);
    assert.match(xml,/stroke-dasharray="100 50 10%"/);
    assert.match(xml,/stroke-dashoffset="-25"/);
    assert.doesNotMatch(xml,/pathLength=/);
  }
  assert.match(draw('path',{d:'M0 0A10 10 0 0110 10'}),/d="M0 0A10 10 0 0 1 10 10"/);
  const d='M0 0 C0 10 20 10 20 0';
  const length=require('@remotion/paths').getLength(d);
  assert.ok(draw('path',{d}).includes('stroke-dasharray="'+length+' '));
  assert.ok(draw('circle',{r:10}).includes('stroke-dasharray="'+(20*Math.PI)+' '));
  assert.match(draw('path',{d,strokeDasharray:'none'}),/pathLength="1"/);
  assert.match(draw('path',{d:'M0 0H100',style:{strokeDashoffset:'50%'}}),/stroke-dashoffset="50%"/);
});

test('SVG hit testing follows the cascaded root pointer-events value only',()=>{
  const overlay=svg.host(node('svg',{pointerEvents:'auto',style:{pointerEvents:'none'}}));
  assert.equal(overlay.style.pointerEvents,'none');
  assert.match(overlay.src,/pointer-events="none"/);

  const sheet=node('style',{},[{...node('#text'),text:'svg { pointer-events: auto }'}]);
  const interactive=svg.host(node('svg',{pointerEvents:'none'},[sheet,node('g',{pointerEvents:'none'})]));
  assert.equal(interactive.style.pointerEvents,'auto');
  assert.equal(svg.host(node('svg',{pointerEvents:'visiblePainted'})).style.pointerEvents,undefined);
});

test('SVG CSS stays local, cascades by specificity and separates root layout from paint',()=>{
  const text=text=>({...node('#text'),text});
  const root=node('svg',{xmlns:'http://www.w3.org/2000/svg',width:200,height:60,
    style:{position:'absolute',fill:'none',display:'block','--ink':'hsl(120deg 100% 50% / 50%)'}},[
    node('style',{},[text('g > .a, .b { stroke: var(--ink); } #label { fill: blue } text.a { fill: red; stroke-width: 3px !important }')]),
    node('g',{},[node('text',{id:'label',className:'a',fill:'black',style:{strokeWidth:1}},[text('A & <B>')])]),
    node('path',{className:'b',style:{stroke:'#abcd',transform:'translateX(6px) rotate(.25turn)'},'stroke-linecap':'round'}),
    node('filter',{id:'blur'},[node('feGaussianBlur',{in:'SourceGraphic',stdDeviation:2})]),
    node('use',{href:'#label',filter:'url("#blur")'}),
  ]);
  const {src,style}=svg.host(root);
  assert.deepEqual(style,{width:200,height:60,position:'absolute',display:'flex'});
  assert.match(src,/fill="none"/);
  assert.match(src,/fill="blue"/);
  assert.match(src,/stroke="rgba\(0,255,0,0.5\)"/);
  assert.match(src,/stroke-width="3px"/);
  assert.match(src,/A &amp; &lt;B&gt;/);
  assert.match(src,/stroke="rgba\(170,187,204,/);
  assert.match(src,/transform="translate\(6 0\) rotate\(90\)"/);
  assert.match(src,/stroke-linecap="round"/);
  assert.match(src,/stdDeviation="2"/);
  assert.match(src,/xlink:href="#label" filter="url\(#blur\)"/);
  assert.equal(src.match(/xmlns=/g).length,1);
  assert.doesNotMatch(src,/<style|var\(/);
});

test('SVG extensions reject unsafe references, invalid geometry and stylesheet injection',()=>{
  for (const child of [
    node('use',{href:'https://example.org/svg#test'}),
    node('use',{xlinkHref:'javascript:alert(1)'}),
    node('path',{pathLength:-1}), node('circle',{pathLength:'1px'}), node('path',{pathLength:Infinity}),
    node('path',{style:{filter:'url(https://example.org/filter)'}}),
    node('g',{style:{'--a':'var(--a)',fill:'var(--a)'}}),
    node('text',{dangerouslySetInnerHTML:{__html:'test'}}),
    node('style',{},[{...node('#text'),text:'@import "external.css";'}]),
    node('path',{'data-x" onclick':1}),
  ]) assert.throws(()=>svg.host(node('svg',{},[child])),/ms\/unsupported/);
});
