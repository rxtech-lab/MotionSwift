import {compileFiles,totalFrames} from '@motionswift/wasm';

const filename = /^(?:[\w.-]+\/)*[\w.-]+\.(?:[cm]?[jt]s|[jt]sx|json)$/;
const maxFiles = 32;
const maxSource = 60000;
const maxProjectSource = 180000;
const entryProperty = {type:'string',description:'Project-relative entry module. It must call registerRoot.'};
const compositionProperty = {type:'string',description:'ID of the composition to render.'};

export const sourceEditTool = {
  kind:'custom', name:'edit_remotion_files',
  description:'Edit the current scene directly as Remotion source code. Put all changed files in one batch, using paths relative to the project. Supply complete contents for changed files and use null to delete a file. Use local imports and synchronous Remotion components. Call finish after the edit batch.',
  inputSchema:{type:'object',additionalProperties:false,properties:{
    files:{type:'array',minItems:1,maxItems:maxFiles,items:{type:'object',additionalProperties:false,properties:{
      path:{type:'string',description:'A project-relative JS, JSX, TS, TSX or JSON filename.'},
      source:{type:['string','null'],maxLength:maxSource,description:'Complete source text, or null to delete this file.'},
    },required:['path','source']}},
    entry:entryProperty, composition:compositionProperty,
  },required:['files']},
};

function primitiveSource(project,scene) {
  const id = 'Scene';
  const lines = scene.layers.filter(layer=>layer.kind==='shape' || layer.kind==='text').map(layer=>{
    const {from,duration,x,y,width,height,radius,color,text,fontSize,entrance,kind,source,expressions} = layer;
    const age = `(frame - ${from})`;
    const pulse = source==='pulse-spring' ? `interpolate(spring({frame:${age}, fps}), [0, 1], [40, 200])` : '0';
    const left = source==='pulse-spring' && expressions.x ? `(width - ${pulse}) / 2` : x;
    const top = source==='pulse-light' && expressions.y ? `interpolate(${age}, [0, 89], [32, 280])`
      : source==='pulse-spring' && expressions.y ? `(height - ${pulse}) / 2` : y;
    const offset = entrance==='rise' ? ` + 48 * Math.max(0, 1 - ${age} / 15) ** 2` : '';
    const style = `position:'absolute', left:${left}, top:${top}${offset}`;
    const shape = `width:${expressions.width ? pulse : width}, height:${expressions.height ? pulse : height}, borderRadius:${radius ?? 0}, backgroundColor:${JSON.stringify(color)}`;
    const typography = `fontFamily:'monospace', fontSize:${fontSize}, color:${JSON.stringify(color)}`;
    const element = kind==='text' ? `<div style={{${style}, ${typography}}}>{${JSON.stringify(text)}}</div>` : `<div style={{${style}, ${shape}}} />`;
    return `    {frame >= ${from} && frame < ${from+duration} && ${element}}`;
  });
  return {entry:'index.tsx',composition:id,files:{
    'index.tsx':`import {Composition, registerRoot} from 'remotion';\nimport {Scene} from './Scene';\n\nregisterRoot(() => (\n  <Composition id="${id}" component={Scene} width={${project.width}} height={${project.height}} fps={${project.fps}} durationInFrames={${scene.duration}} />\n));\n`,
    'Scene.tsx':`import {AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';\n\nexport function Scene() {\n  const frame = useCurrentFrame();\n  const {width, height, fps} = useVideoConfig();\n  return <AbsoluteFill style={{backgroundColor:${JSON.stringify(scene.background)}}}>\n${lines.join('\n')}\n  </AbsoluteFill>;\n}\n`,
  }};
}

export async function readSceneSource(project,scene,signal) {
  if (scene.source) return scene.source;
  if (!scene.bindings) return primitiveSource(project,scene);
  const response = await fetch('/examples/'+encodeURIComponent(scene.composition)+'-source.json',{signal});
  if (!response.ok) throw Error('Could not read the Remotion example files.');
  return response.json();
}

function validPath(path) {
  return typeof path==='string' && path.length<=160 && filename.test(path) &&
    !path.split('/').some(part=>part==='.' || part==='..');
}

export function patchSources(current,edits) {
  const files = new Map(Object.entries(current.files));
  const changed = new Set();
  let {entry,composition} = current;
  for (const edit of edits) {
    if (Object.keys(edit).some(key=>!Object.hasOwn(sourceEditTool.inputSchema.properties,key)) ||
        !Array.isArray(edit.files) || !edit.files.length || edit.files.length>maxFiles) throw Error('Provide a batch of source files.');
    if (edit.entry !== undefined) entry=edit.entry;
    if (edit.composition !== undefined) composition=edit.composition;
    const paths = new Set();
    for (const change of edit.files) {
      if (!change || Object.keys(change).some(key=>key!=='path' && key!=='source') || !validPath(change.path) || paths.has(change.path)) {
        throw Error('Use a unique project-relative path for each source file.');
      }
      const {path,source}=change;
      paths.add(path);
      if (source===null) {
        if (!files.delete(path)) throw Error('File not found: '+path);
      } else {
        if (typeof source!=='string' || source.length>maxSource) throw Error('Invalid source for '+path);
        files.set(path,source);
      }
      changed.add(path);
    }
  }
  if (!validPath(entry) || !files.has(entry)) throw Error('The entry module is missing.');
  if (typeof composition!=='string' || !composition.trim() || composition.length>100) throw Error('Choose a composition ID.');
  if (files.size>maxFiles || [...files.values()].reduce((total,text)=>total+text.length,0)>maxProjectSource) {
    throw Error('The source file map is too large.');
  }
  return {source:{entry,composition,files:Object.fromEntries(files)},changed:[...changed]};
}

const safeTags = new Set('div span section main article aside header footer h1 h2 h3 h4 h5 h6 p strong b em i br img ms-svg'.split(' '));
const customStyle = /^--[a-zA-Z0-9-]+$/;
const remoteStyle = /\\|(?:url|image|image-set|src|paint)\s*\(/i;

function safeTree(nodes) {
  const browserStyle=document.createElement('div').style;
  let count=0;
  function visit(node,depth) {
    if (++count>5000 || depth>64) throw Error('The Remotion frame is too complex for Studio.');
    if (node.type==='#text') return {type:'#text',path:node.path,text:String(node.text ?? ''),children:[]};
    if (!safeTags.has(node.type)) throw Error('Unsupported source element: '+node.type);
    const style={};
    for (const [key,value] of Object.entries(node.style ?? {})) {
      if (key==='cssText' || (typeof browserStyle[key]!=='string' && !customStyle.test(key))) continue;
      if (typeof value==='number' && Number.isFinite(value) || typeof value==='string' && !remoteStyle.test(value)) style[key]=value;
    }
    const {type,path,src} = node;
    if (type==='img' && (typeof src!=='string' || !/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(src))) {
      throw Error('Use an inline image in Remotion source.');
    }
    if (type==='ms-svg' && (typeof src!=='string' || !src.startsWith('<svg') || src.length>200000)) throw Error('Invalid source SVG.');
    return {type,path,style,src,children:node.children.map(child=>visit(child,depth+1))};
  }
  return {type:'div',path:'0',style:{position:'relative',width:'100%',height:'100%'},children:nodes.map(node=>visit(node,0))};
}

export async function openSceneSource(source,signal) {
  const compiled = await compileFiles(source.files,{entry:source.entry,composition:source.composition,isolated:true,signal});
  return {...compiled, async sample(frame) {return safeTree(await compiled.sampleFrame(frame));}};
}

export async function compileSourceEdit(project,scene,current,edits,signal) {
  const {source,changed} = patchSources(current,edits);
  const compiled = await openSceneSource(source,signal);
  try {
    const {id,width,height,fps,durationInFrames:duration} = compiled.composition;
    if (project.scenes.length>1 && (width!==project.width || height!==project.height || fps!==project.fps)) {
      throw Error(`Use ${project.width} × ${project.height} at ${project.fps} fps to match the other scenes.`);
    }
    if (totalFrames(project)-scene.duration+duration>18000) throw Error('The edit would exceed the project duration limit.');
    const overlays = scene.layers.filter(layer=>layer.kind==='video' || (scene.bindings && !layer.binding && layer.kind!=='composition'));
    if (overlays.some(layer=>layer.from+layer.duration>duration)) throw Error('The new duration would cut off an existing clip.');
    await compiled.sample(0);
    if (duration>1) await compiled.sample(duration-1);
    const original = scene.layers.find(layer=>layer.kind==='composition');
    const layer = {id:original?.id ?? crypto.randomUUID(),kind:'composition',name:id,from:0,duration,x:0,y:0,expressions:{}};
    const replacement = {...scene,source,composition:id,duration,background:'#000000',styleOverrides:undefined,
      layers:[layer,...overlays],bindings:{}};
    const scenes = project.scenes.map(item=>item.id===scene.id?replacement:item);
    const next = {...project,width,height,fps,scenes,revision:project.revision+1};
    next.playhead = Math.min(project.playhead,totalFrames(next)-1);
    return {next,changed};
  } finally { compiled.release(); }
}
