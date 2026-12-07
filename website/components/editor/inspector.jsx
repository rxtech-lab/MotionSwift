'use client';
import {useState} from 'react';
import {Film,Plus,Settings2,Shapes,Type} from 'lucide-react';
import {LayerProperties} from './properties';
import {Dialog} from './shell';

const kindIcon = {shape:Shapes,text:Type,video:Film};

export default function Inspector({project,scene,layer,select,selectScene,open}) {
  return <aside className="ms-inspector" aria-label="Scene inspector">
    <div className="ms-panel-head"><h2>Inspector</h2></div>
    <div className="ms-panel-scroll">
      <section className="ms-section"><div className="ms-section-head"><h3>Scene</h3>
        <button className="ms-tool" aria-label="Add scene" title="Add scene" onClick={()=>open('addScene')}><Plus size={14}/></button></div>
        <div className="ms-scene-row"><select aria-label="Scene" value={scene.id} onChange={e=>selectScene(e.target.value)}>
          {project.scenes.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
          <button className="ms-tool" aria-label="Scene settings" title="Scene settings" onClick={()=>open('scene')}><Settings2 size={14}/></button></div>
      </section>
      <section className="ms-section"><div className="ms-section-head"><h3>Layers</h3>
        <button className="ms-tool" aria-label="Add layer" title="Add layer" onClick={()=>open('add')}><Plus size={14}/></button></div>
        <div className="ms-layer-list">{scene.layers.map(l=>{const Icon=kindIcon[l.kind] ?? Shapes;
          return <button className="ms-layer" data-selected={layer?.id===l.id} key={l.id}
            onClick={()=>select(l.id)}><Icon size={13} aria-hidden="true"/><span>{l.name}</span></button>;})}</div>
        {!scene.layers.length && <button className="ms-empty-action" onClick={()=>open('add')}>Add first layer</button>}
      </section>
      {layer && <section className="ms-section ms-props"><div className="ms-section-head"><h3>{layer.kind} layer</h3></div>
        <p className="ms-layer-name">{layer.name}</p>
        {layer.kind==='text' && <button onClick={()=>open('text')}>Edit text <span>{layer.text}</span></button>}
        <button onClick={()=>open('position')}>Position <span>{layer.expressions.x?'ƒ':layer.x}, {layer.expressions.y?'ƒ':layer.y}</span></button>
        <button onClick={()=>open('timing')}>Timing <span>{layer.from} – {layer.from+layer.duration-1}</span></button>
        {Object.keys(layer.expressions).length>0 && <dl className="ms-expressions"><dt>Expression-driven</dt>
          {Object.entries(layer.expressions).map(([k,v])=><dd key={k}><b>{k}</b> {v}</dd>)}</dl>}
        {layer.kind==='video' && <button onClick={()=>open('replace')}>Replace video</button>}</section>}
      {layer && <LayerProperties scene={scene} layer={layer} onOpen={(mode,key)=>open(mode,layer,key)}/>}
    </div></aside>;
}

const titles = {scene:'Scene settings',addScene:'Add scene',add:'Add layer',replace:'Replace video',rename:'Rename project',
  renameLayer:'Rename layer',text:'Edit text',position:'Layer position',timing:'Layer timing',remove:'Delete layer',copy:'Save separate project'};
export function InspectorDialog({mode,session,scene,layer,close,selected,notify}) {
  const [kind,setKind] = useState('text');
  const [error,setError] = useState('');
  const [from,setFrom] = useState(layer?.from ?? 0);
  const [length,setLength] = useState(layer?.duration ?? scene.duration);
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = key => form.get(key);
    const number = key => Number(value(key));
    try {
      switch (mode) {
      case 'rename': session.rename(value('name')); break;
      case 'renameLayer': {
        const name = value('name').trim();
        if (name === layer.name) {close();return;}
        session.edit([{op:'rename_layer',layerId:layer.id,name}]);
        break;
      }
      case 'scene': session.edit([{op:'set_scene',sceneId:scene.id,name:value('name'),duration:number('duration'),background:value('background')}]); break;
      case 'addScene': {
        const sceneId = crypto.randomUUID();
        session.edit([{op:'create_scene',sceneId,name:value('name'),duration:number('duration')}]);
        const offset = session.project.scenes.slice(0,-1).reduce((sum,s)=>sum+s.duration,0);
        session.seek(offset);
        break;
      }
      case 'add':
        if (kind==='text') {
          const layerId = crypto.randomUUID();
          session.edit([{op:'create_text',sceneId:scene.id,layerId,text:value('text'),x:52,y:150,from:0,duration:scene.duration,entrance:value('entrance')}]);
          selected(layerId);
        } else {
          session.importVideo(scene.id,value('file'));
          selected(session.project.scenes.find(s=>s.id===scene.id).layers.at(-1).id);
        }
        break;
      case 'replace': session.importVideo(scene.id,value('file'),layer.id); break;
      case 'text': session.edit([{op:'set_text',layerId:layer.id,text:value('text')},{op:'set_entrance',layerId:layer.id,entrance:value('entrance')}]); break;
      case 'position': {
        const coords = {};
        for (const axis of ['x','y']) if (!layer.expressions[axis]) coords[axis] = number(axis);
        session.edit([{op:'set_position',layerId:layer.id,...coords}]); break;
      }
      case 'timing': session.edit([{op:'set_timing',layerId:layer.id,from,duration:length}]); break;
      case 'remove': session.edit([{op:'remove_layer',layerId:layer.id}]); break;
      case 'copy': session.saveCopy(); break;
      }
      const status = {remove:'Layer deleted',renameLayer:'Layer renamed',copy:'Saving separate project'};
      notify(status[mode] ?? 'Edit applied');
      close();
    } catch(e) {setError(e.message);}
  }
  return <Dialog title={titles[mode]} onClose={close}><form onSubmit={submit}>
    {['rename','scene','addScene'].includes(mode) && <label>Name<input name="name" required maxLength="100"
      defaultValue={mode==='rename'?session.project.name:mode==='scene'?scene.name:'Scene '+(session.project.scenes.length+1)}/></label>}
    {mode==='renameLayer' && <label>Layer name<input name="name" required maxLength="100" defaultValue={layer.name}
      ref={input=>{if(input) input.autofocus=true;}} onFocus={event=>event.currentTarget.select()}/></label>}
    {['scene','addScene'].includes(mode) && <label>Duration (frames)<input name="duration" type="number" min="1" max="18000" required defaultValue={mode==='scene'?scene.duration:90}/></label>}
    {mode==='scene' && <label>Background<input type="color" name="background" defaultValue={scene.background}/></label>}
    {mode==='add' && <label>Layer type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="text">Text</option><option value="video">Imported video</option></select></label>}
    {(mode==='text' || mode==='add' && kind==='text') && <><label>Text<input name="text" maxLength="240" defaultValue={mode==='text'?layer.text:'New title'}/></label>
      <label>Entrance<select name="entrance" defaultValue={layer?.entrance ?? 'none'}><option value="none">None</option><option value="rise">Rise</option></select></label></>}
    {(mode==='replace' || mode==='add' && kind==='video') && <label>Video file<input type="file" name="file" accept="video/*" required/></label>}
    {mode==='position' && ['x','y'].map(axis=><label key={axis}>{axis.toUpperCase()} position<input name={axis} type="number" min="-2048" max="2048"
      disabled={!!layer.expressions[axis]} defaultValue={Math.round(layer[axis])} required/>{layer.expressions[axis] && <small>Expression-driven · {layer.expressions[axis]}</small>}</label>)}
    {mode==='timing' && <><label>Start frame<input type="number" min="0" max={scene.duration-1} value={from} required onChange={e=>{
      const start=Number(e.target.value);setFrom(start);setLength(n=>Math.min(n,scene.duration-start));
    }}/></label><label>Duration (frames)<input type="number" min="1" max={scene.duration-from} value={length} required onChange={e=>setLength(Number(e.target.value))}/></label></>}
    {mode==='remove' && <p>Delete “{layer.name}” from this scene?</p>}{mode==='copy' && <p>Keep your current edit in a new local project. The other tab’s saved version stays available in the gallery.</p>}
    {error && <p role="alert">{error}</p>}
    {mode==='remove' ? <div className="ms-dialog-actions">
      <button type="button" onClick={close}>Cancel</button><button className="ms-danger">Delete layer</button>
    </div> : <button className="ms-primary" disabled={mode==='position' && !!layer.expressions.x && !!layer.expressions.y}>
      {mode==='copy'?'Save separate project':mode==='renameLayer'?'Rename':'Apply'}</button>}
  </form></Dialog>;
}
