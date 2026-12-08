'use client';
import {useCallback,useEffect,useEffectEvent,useReducer,useRef,useState} from 'react';
import {ArrowLeft,Check,CircleAlert,Download,LoaderCircle,PanelLeft,PanelRight,Pencil,Redo2,Undo2} from 'lucide-react';
import {sceneAt,totalFrames} from '@motionswift/wasm';
import {EditorSession} from '../../lib/editor/session.mjs';
import {cleanMedia} from '../../lib/editor/storage.mjs';
import {registerStudioWebMCP} from '../../lib/editor/webmcp.mjs';
import Flowcy from './flowcy';
import ExportDialog from './export-dialog';
import Inspector,{InspectorDialog} from './inspector';
import {InspectorSettingsDialog} from './inspector-settings';
import {DeletePropertyDialog,PropertyDialog} from './properties';
import Timeline from './timeline';
import Preview from './preview';
import ShowcasePreview from './showcase-preview';
import {CameraDialog} from './showcase-camera';
import SourceDialog from './source-dialog';
import {Resizer,usePanelLayout} from './resizer';
import {SiteMenu} from '@/components/landing/site-header';
import {localizedPath} from '@/lib/i18n/routing.mjs';
import {useLocale} from '@/components/locale';

export default function Editor({id,example}) {
  const {copy} = useLocale();
  const [session,setSession] = useState(null);
  const [error,setError] = useState('');
  const pending = useRef(null);
  useEffect(()=>{
    let active=true;
    pending.current ??= EditorSession.open(id === 'new' && example ? crypto.randomUUID() : id,example);
    pending.current.then(s=>{if(active){setSession(s);cleanMedia().catch(()=>{});}}).catch(e=>{if(active)setError(e.message);});
    return ()=>{active=false;};
  },[id,example]);
  if (!session) return <EditorStatus error={!!error}>{error || copy.openingLocal}</EditorStatus>;
  return <Workspace session={session}/>;
}

function BackButton({onClick}) {
  const {locale, copy} = useLocale();
  return <a className="ms-back" href={localizedPath(locale,'/video-studio')} aria-label={copy.back} title={copy.back} onClick={onClick}><ArrowLeft size={16} aria-hidden="true"/></a>;
}

export function EditorStatus({error,children}) {
  const {locale, copy} = useLocale();
  return <div className="ms-editor">
    <header className="ms-toolbar"><BackButton/><span className="ms-toolbar-divider"/><span className="ms-toolbar-title">MotionSwift Studio</span></header>
    <div className="ms-editor-status" role={error?'alert':'status'}>
      {error ? <CircleAlert size={18} aria-hidden="true"/> : <LoaderCircle className="ms-spin" size={18} aria-hidden="true"/>}
      <p>{children ?? copy.opening}</p>{error && <a className="ms-account-action" href={localizedPath(locale,'/video-studio')}>{copy.openGallery}</a>}</div>
  </div>;
}

// Never let a bad saved frame take down the editor: clamp it and fall back to an empty scene.
function safeFrame(value,frames) {
  if (frames < 1) return 0;
  const n = Number.isFinite(value) ? Math.round(value) : 0;
  return Math.max(0,Math.min(frames-1,n));
}
const emptyScene = {id:'',name:'Empty',duration:1,background:'#000000',layers:[]};
function sceneFor(project,frame) {
  try { return sceneAt(project,frame).scene; }
  catch { return project.scenes[0] ?? emptyScene; }
}

const saveIcons={saved:Check,saving:LoaderCircle,error:CircleAlert,conflict:CircleAlert};

function Workspace({session}) {
  const {locale, copy, site} = useLocale();
  const [,update] = useReducer(n=>n+1,0);
  const [playing,setPlaying] = useState(false);
  const [cursor,setCursor] = useState(session.project.playhead);
  const cursorRef = useRef(cursor);
  const [selected,select] = useState(null);
  const [editingText,setEditingText] = useState(null);
  const [modal,setModal] = useState(null);
  const [sizes,resize,resetSize,hidden,togglePanel] = usePanelLayout();
  const [notice,setNotice] = useState(()=>session.repaired?copy.playheadReset:'');
  const stop = useCallback(()=>{setPlaying(false);},[]);
  const seek = useCallback(next=>{stop();setEditingText(null);setCursor(next);cursorRef.current=next;session.seek(next);},[session,stop]);
  const undo = useCallback(()=>{
    if (!session.undo()) return;
    stop();
    setEditingText(null);
    setNotice(copy.editUndone);
  },[session,stop,copy.editUndone]);
  const redo = useCallback(()=>{
    if (!session.redo()) return;
    stop();
    setEditingText(null);
    setNotice(copy.editRedone);
  },[session,stop,copy.editRedone]);
  const {project,status} = session;
  const frames = totalFrames(project);
  const frame = safeFrame(playing ? cursor : project.playhead,frames);
  const scene = sceneFor(project,frame);
  const layer = scene.layers.find(l=>l.id===selected) ?? scene.layers.at(-1);
  const readWebMCPState = useEffectEvent(()=>({
    playhead:safeFrame(playing ? cursorRef.current : session.project.playhead,totalFrames(session.project)),
    dialogOpen:!!modal,
  }));
  useEffect(()=>registerStudioWebMCP(session,{
    readWorkspace:()=>readWebMCPState(),seek,undo,
    editApplied:()=>{stop();setNotice(copy.agentApplied);},
  }),[session,seek,undo,stop,copy.agentApplied]);
  useEffect(()=>{
    const unsub=session.subscribe(update);
    update();
    return unsub;
  },[session]);
  useEffect(()=>{
    if(status==='saved') history.replaceState(history.state,'',localizedPath(locale,'/editor/'+project.id));
    const before = e=>{if(session.status!=='saved'){e.preventDefault();e.returnValue='';}};
    window.addEventListener('beforeunload',before);
    return ()=>window.removeEventListener('beforeunload',before);
  },[session,status,project.id,locale]);
  useEffect(()=>{
    // ⌘B / Ctrl+B toggles the inspector; ⌘⌥B / Ctrl+Alt+B toggles the agent panel.
    const keydown=e=>{
      if (e.defaultPrevented || e.isComposing || !(e.metaKey || e.ctrlKey)) return;
      if (e.code === 'KeyB' && !e.shiftKey && !e.repeat) {
        e.preventDefault();
        togglePanel(e.altKey?'right':'left');
        return;
      }
      if (modal || e.altKey) return;
      const key = e.key.toLowerCase();
      const redoWithY = key === 'y' && e.ctrlKey && !e.metaKey && !e.shiftKey;
      if (key !== 'z' && !redoWithY) return;
      const target = e.target;
      if (target instanceof HTMLElement &&
          (target.isContentEditable || target.matches('input:not([type="range"]), textarea, select'))) return;
      e.preventDefault();
      if (e.shiftKey || redoWithY) redo();
      else undo();
    };
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  });
  useEffect(()=>{
    if(!notice) return;
    const timer=setTimeout(()=>setNotice(''),2200);
    return ()=>clearTimeout(timer);
  },[notice]);
  useEffect(()=>{
    if (!playing) return;
    const start=performance.now();
    const initial=cursorRef.current;
    let animation;
    const tick=now=>{
      const next=Math.min(frames-1,initial+Math.floor((now-start)*project.fps/1000));
      cursorRef.current=next; setCursor(next);
      if(next>=frames-1){session.seek(next);setPlaying(false);}
      else animation=requestAnimationFrame(tick);
    };
    animation=requestAnimationFrame(tick);
    const saveFrame=()=>session.seek(cursorRef.current);
    const hide=()=>{if(document.visibilityState==='hidden'){saveFrame();setPlaying(false);}};
    window.addEventListener('pagehide',saveFrame);
    document.addEventListener('visibilitychange',hide);
    return ()=>{cancelAnimationFrame(animation);window.removeEventListener('pagehide',saveFrame);document.removeEventListener('visibilitychange',hide);};
  },[playing,project.fps,frames,session]);
  function toggle(){
    if(playing){seek(cursorRef.current);return;}
    setEditingText(null);
    cursorRef.current=frame>=frames-1?0:frame;
    setCursor(cursorRef.current);setPlaying(true);
  }
  async function leaveWorkspace(event) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (playing) seek(cursorRef.current);
    if (!session.hasPendingSave) return;
    event.preventDefault();
    const href = event.currentTarget.href;
    do {
      await session.flush();
    } while (session.hasPendingSave);
    if (session.status === 'saved') location.assign(href);
  }
  function editText(id, at = frame) {
    const target = sceneFor(session.project,at).layers.find(l => l.id === id && l.kind === 'text');
    if (!target || modal) return;
    seek(at);
    select(id);
    setEditingText(id);
  }
  function finishText(id,value) {
    setEditingText(current => current === id ? null : current);
    if (value === null) return;
    try {
      session.edit([{op:'set_text',layerId:id,text:value}]);
      setNotice(copy.editApplied);
    } catch (error) { setNotice(error.message); }
  }
  function reorderLayer(layerId,targetLayerId,placement) {
    seek(frame);
    try {
      session.edit([{op:'reorder_layer',layerId,targetLayerId,placement}]);
      select(layerId);
      setNotice(copy.reordered);
    } catch (error) { setNotice(error.message); }
  }
  function trimLayer(target,{from,duration}) {
    const current = session.project.scenes.find(item=>item.id===scene.id)?.layers.find(item=>item.id===target.id);
    if (!current || current.from!==target.from || current.duration!==target.duration) {
      setNotice(copy.timingChanged);
      return;
    }
    seek(frame);
    try {
      session.edit([{op:'set_timing',layerId:current.id,from,duration}]);
      select(current.id);
      setNotice(from===current.from ? copy.durationUpdated : copy.startUpdated);
    } catch (error) { setNotice(error.message); }
  }
  const saveLabel={saved:copy.saved,saving:copy.saving,error:copy.saveError,conflict:copy.conflict}[status];
  function open(mode,target=layer,propertyKey) {
    seek(frame);
    setModal({mode,scene,layer:target,propertyKey});
  }
  function pausePreview(local) { seek(frame - sceneAt(project,frame).local + local); }
  function openCamera(camera, target) {
    const timelineFrame = frame - sceneAt(project,frame).local + target.from + camera.frame;
    seek(timelineFrame);
    setModal({mode:'camera',scene,layer:target,camera,timelineFrame});
  }
  function close() { setModal(null); }
  const SaveIcon=saveIcons[status] ?? Check;
  return <div className="ms-editor">
    <header className="ms-toolbar">
      <BackButton onClick={leaveWorkspace}/><span className="ms-toolbar-divider"/>
      <button className="ms-project-name" aria-label={copy.renameProject} title={copy.renameProject} onClick={()=>open('rename')}>
        <span>{project.name}</span><Pencil size={12} aria-hidden="true"/></button>
      <span className="ms-toolbar-meta">{project.width} × {project.height} · {project.fps} fps</span>
      <div className="ms-toolbar-end">
        <span className="ms-save" role="status" data-save={status}><SaveIcon size={13} aria-hidden="true" className={status==='saving'?'ms-spin':undefined}/>{saveLabel}</span>
        <button className="ms-tool" aria-label={copy.undo} title={copy.undo+' (⌘Z / Ctrl+Z)'} aria-keyshortcuts="Meta+Z Control+Z"
          disabled={!session.history.length} onClick={undo}><Undo2 size={15} aria-hidden="true"/></button>
        <button className="ms-tool" aria-label={copy.redo} title={copy.redo+' (⇧⌘Z / Ctrl+Shift+Z / Ctrl+Y)'}
          aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z Control+Y" disabled={!session.redoHistory.length}
          onClick={redo}><Redo2 size={15} aria-hidden="true"/></button>
        <span className="ms-toolbar-divider"/>
        <button className="ms-tool" aria-label={copy.inspectorPanel} aria-pressed={!hidden.left} title={(hidden.left?copy.showInspector:copy.hideInspector)+' (⌘B)'}
          onClick={()=>togglePanel('left')}><PanelLeft size={15} aria-hidden="true"/></button>
        <button className="ms-tool" aria-label={copy.agentPanel} aria-pressed={!hidden.right} title={(hidden.right?copy.showAgent:copy.hideAgent)+' (⌘⌥B)'}
          onClick={()=>togglePanel('right')}><PanelRight size={15} aria-hidden="true"/></button>
        <button className="ms-primary ms-export-trigger" aria-label={copy.exportVideo} onClick={()=>open('export')}>
          <Download size={14} aria-hidden="true"/>{copy.export}</button>
        <SiteMenu locale={locale} copy={site} currentPath={'/editor/'+project.id} onNavigate={leaveWorkspace}/>
      </div>
    </header>
    <div className="ms-workspace" data-left={hidden.left?'hidden':'shown'} data-right={hidden.right?'hidden':'shown'} style={{'--left':sizes.left+'px','--right':sizes.right+'px','--bottom':sizes.bottom+'px'}}>
      <Inspector project={project} scene={scene} layer={layer} select={select} open={open}
        applySettings={(sceneId,changes) => {
          if (session.changeInspectorValues(sceneId,changes)) {
            if (playing) seek(cursorRef.current);
            setNotice(copy.editApplied);
          }
        }}
        selectScene={id=>{let start=0;for(const s of project.scenes){if(s.id===id)break;start+=s.duration;}seek(start);}}/>
      {!hidden.left && <Resizer edge="left" label={copy.resizeInspector} value={sizes.left} onResize={v=>resize('left',v)} onReset={()=>resetSize('left')}/>}
      <div className="ms-center">
        {scene.bindings
          ? <ShowcasePreview key={scene.id} session={session} scene={scene} frame={sceneAt(project,frame).local} onError={stop}
              editingText={editingText} editText={editText} finishText={finishText} pause={pausePreview} openCamera={openCamera} notify={setNotice}/>
          : <Preview key={project.id} session={session} frame={frame} onError={stop}
              editingText={editingText} editText={editText} finishText={finishText}/>}
        <Resizer edge="bottom" label={copy.resizeTimeline} value={sizes.bottom} onResize={v=>resize('bottom',v)} onReset={()=>resetSize('bottom')}/>
        <Timeline project={project} frame={frame} playing={playing} toggle={toggle} seek={seek} selected={layer?.id} select={select}
          reorder={reorderLayer} openLayer={open} trimLayer={trimLayer}/>
      </div>
      {!hidden.right && <Resizer edge="right" label={copy.resizeChat} value={sizes.right} onResize={v=>resize('right',v)} onReset={()=>resetSize('right')}/>}
      <Flowcy key={project.id} session={session} scene={scene} onApplied={()=>{stop();select(null);setEditingText(null);}}/>
    </div>
    {(status==='error' || status==='conflict') && <div className="ms-notice" role="alert">{session.error}
      <button onClick={()=>status==='conflict'?open('copy'):session.retry()}>{status==='conflict'?copy.saveCopy:copy.retrySave}</button></div>}
    {notice && status!=='error' && status!=='conflict' && <div className="ms-notice" role="status">{notice}</div>}
    {modal?.mode === 'export' ? <ExportDialog session={session} close={close} allowTransparency/>
      : modal?.mode === 'source' ? <SourceDialog project={project} scene={modal.scene} close={close}/>
      : modal?.mode === 'camera' ? <CameraDialog session={session} scene={modal.scene} layer={modal.layer}
          camera={modal.camera} timelineFrame={modal.timelineFrame} close={close} notify={setNotice}/>
      : modal?.mode === 'inspectorSettings' ? <InspectorSettingsDialog session={session} scene={modal.scene}
          close={close} notify={setNotice}/>
      : modal?.mode === 'property' ? <PropertyDialog session={session} scene={modal.scene} layer={modal.layer}
          propertyKey={modal.propertyKey} close={close} notify={setNotice}/>
      : modal?.mode === 'deleteProperty' ? <DeletePropertyDialog session={session} scene={modal.scene} layer={modal.layer}
          propertyKey={modal.propertyKey} close={close} notify={setNotice}/>
      : modal && <InspectorDialog mode={modal.mode} session={session} scene={modal.scene} layer={modal.layer}
          selected={select} close={close} notify={setNotice}/>}
  </div>;
}
