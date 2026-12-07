'use client';
import {useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Clock,GripVertical,Pause,Pencil,Play,SkipBack,SkipForward,Trash2} from 'lucide-react';
import {ContextMenu} from 'radix-ui';
import {sceneAt,totalFrames} from '@motionswift/wasm';
import {openKeyboardMenu} from './shell';
import {useLocale} from '@/components/locale';
import {formatMessage} from '@/lib/i18n/messages.mjs';

const pad = n => String(n).padStart(2,'0');
function timecode(frame,fps) {
  const seconds=Math.floor(frame/fps);
  return pad(Math.floor(seconds/60))+':'+pad(seconds%60)+':'+pad(frame%fps);
}

function timingAt({from,duration},edge,value) {
  return edge==='start' ? {from:value,duration:from+duration-value} : {from,duration:value};
}

function LayerClip({layer,button,start,frames,sceneDuration,onTrimStart,onTrim}) {
  const {copy} = useLocale();
  const lane = useRef(null);
  const drag = useRef(null);
  const [draft,setDraft] = useState(null);
  const {name} = layer;
  const {from,duration} = draft?.timing ?? layer;
  const percentage = value => 100*value/frames+'%';
  const clamp = (value,{min,max}) => Math.max(min,Math.min(max,value));
  const controls = [
    {edge:'start',label:formatMessage(copy.startOf,{name}),title:copy.dragStart,value:from,min:0,max:from+duration-1},
    {edge:'end',label:formatMessage(copy.durationOf,{name}),title:copy.dragDuration,value:duration,min:1,max:sceneDuration-from},
  ];

  function valueAt(event,gesture) {
    const delta = Math.round((event.clientX-gesture.x)*gesture.framesPerPixel);
    return clamp(gesture.control.value+delta,gesture.control);
  }

  function startTrim(event,control) {
    if (event.button!==0 || !event.isPrimary || drag.current) return;
    const width = lane.current.getBoundingClientRect().width;
    if (!width) return;

    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    handle.focus({preventScroll:true});
    drag.current = {pointerId:event.pointerId,x:event.clientX,framesPerPixel:frames/width,layer,control};
    setDraft({edge:control.edge,timing:layer});
    onTrimStart();
  }

  function moveTrim(event) {
    const gesture = drag.current;
    if (gesture?.pointerId!==event.pointerId) return;
    const {edge} = gesture.control;
    setDraft({edge,timing:timingAt(gesture.layer,edge,valueAt(event,gesture))});
  }

  function endTrim(event) {
    const gesture = drag.current;
    if (gesture?.pointerId!==event.pointerId) return;
    drag.current = null;
    setDraft(null);
    if (event.type==='pointerup') {
      const next = valueAt(event,gesture);
      const {edge,value} = gesture.control;
      if (next!==value) onTrim(gesture.layer,timingAt(gesture.layer,edge,next));
    }
  }

  function trimWithKeys(event,control) {
    if (drag.current) {
      if (event.key==='Escape') {
        event.preventDefault();
        event.currentTarget.releasePointerCapture(drag.current.pointerId);
        drag.current = null;
        setDraft(null);
      }
      return;
    }
    const {edge,value,min,max} = control;
    const next = {ArrowLeft:value-1,ArrowDown:value-1,ArrowRight:value+1,ArrowUp:value+1,Home:min,End:max}[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    const snapped = clamp(next,control);
    if (snapped!==value) onTrim(layer,timingAt(layer,edge,snapped));
  }

  return <div className="ms-lane" ref={lane} style={{'--clip-start':percentage(start+from),'--clip-length':percentage(duration)}}>
    <div className="ms-clip">
      <button {...button} className="ms-clip-select" aria-label={formatMessage(copy.selectTimeline,{name})}><span>{name}</span></button>
      {layer.cameraKeys?.filter(key => key.frame < duration).map(({frame}) =>
        <i key={frame} className="ms-camera-keyframe" data-camera-keyframe={frame} aria-hidden="true"
          style={{left:100*(frame+0.5)/duration+'%'}}/>)}
    </div>
    <div className="ms-clip-handles">
      {controls.map(control=>{
        const {edge,label,title,min,max,value} = control;
        const trimming = draft?.edge===edge;
        const valueText = edge==='start' ? formatMessage(copy.frameNumber,{number:value})
          : formatMessage(value===1?copy.framesOne:copy.framesMany,{count:value});
        return <div key={edge} className="ms-clip-trim" data-edge={edge} data-trimming={trimming} role="slider" tabIndex={0}
          aria-label={label} title={title} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={valueText}
          onPointerDown={event=>startTrim(event,control)} onPointerMove={moveTrim} onPointerUp={endTrim} onPointerCancel={endTrim}
          onLostPointerCapture={endTrim} onKeyDown={event=>trimWithKeys(event,control)}>
          {trimming && <span className="ms-clip-trim-value" aria-hidden="true">{valueText}</span>}
        </div>;
      })}
    </div>
  </div>;
}

function LayerTracks({scene,start,frames,frame,playing,seek,selected,select,reorder,openLayer,trimLayer}) {
  const {copy} = useLocale();
  const {layers,duration:sceneDuration} = scene;
  const [dragged,setDragged] = useState(null);
  const [over,setOver] = useState(null);
  const draggedIndex = layers.findIndex(layer=>layer.id===dragged);
  const end = frames-1;
  const playline = {left:(end ? 100*frame/end : 0)+'%'};

  function endDrag() {
    setDragged(null);
    setOver(null);
  }

  return <div className="ms-tracks" onDragEnd={endDrag}>
    <div className="ms-track-head">
      <span>{copy.layers}</span>
      <div className="ms-ruler">
        {[0,.25,.5,.75,1].map(p=><span key={p}>{Math.round(p*end)}</span>)}
        <i className="ms-playline" style={playline}/>
        <input type="range" className="ms-scrub" aria-label={copy.playhead} min="0" max={end} value={frame}
          onChange={event=>seek(Number(event.target.value))}/>
      </div>
    </div>
    <div className="ms-track-body">
      <div className="ms-track-grid" aria-hidden="true"><div><i className="ms-playline" style={playline}/></div></div>
      {layers.map((layer,index)=>{
        const {id,name} = layer;
        const placement = draggedIndex < index ? 'after' : 'before';
        const canDrop = draggedIndex !== -1 && draggedIndex !== index;
        const layerButton = {type:'button',draggable:layers.length>1,'data-selected':selected===id,'aria-keyshortcuts':'Shift+F10',
          onClick:()=>select(id),onDragStart:event=>{
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('application/x-motionswift-layer',id);
            setDragged(id);
          }};
        return <ContextMenu.Root key={id} modal={false} onOpenChange={open=>{
          if (!open) return;
          select(id);
          if (playing) seek(frame);
        }}>
          <ContextMenu.Trigger asChild>
            <div className="ms-track-row" data-dragging={dragged===id} data-drop={canDrop && over===id ? placement : undefined}
              onKeyDown={openKeyboardMenu}
              onDragOver={event=>{
                if (!canDrop) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setOver(id);
              }}
              onDragLeave={event=>{
                if (!event.currentTarget.contains(event.relatedTarget)) setOver(current=>current===id ? null : current);
              }}
              onDrop={event=>{
                if (!canDrop) return;
                event.preventDefault();
                endDrag();
                reorder(dragged,id,placement);
              }}>
              <button {...layerButton} className="ms-track-name" title={name}>
                {layers.length>1 && <GripVertical size={14} aria-hidden="true"/>}<span>{name}</span>
              </button>
              <LayerClip layer={layer} button={layerButton} start={start} frames={frames} sceneDuration={sceneDuration}
                onTrimStart={()=>{select(id);if(playing) seek(frame);}} onTrim={trimLayer}/>
            </div>
          </ContextMenu.Trigger>
          <ContextMenu.Portal>
            <ContextMenu.Content className="ms-layer-menu" aria-label={formatMessage(copy.actionsFor,{name})} collisionPadding={8}>
              <ContextMenu.Item onSelect={()=>openLayer('renameLayer',layer)}><Pencil size={14} aria-hidden="true"/>{copy.renameLayer}</ContextMenu.Item>
              <ContextMenu.Item onSelect={()=>openLayer('timing',layer)}><Clock size={14} aria-hidden="true"/>{copy.layerTiming}…</ContextMenu.Item>
              {layers.length>1 && <>
                <ContextMenu.Item disabled={index===0} onSelect={()=>reorder(id,layers[index-1].id,'before')}>
                  <ArrowUp size={14} aria-hidden="true"/>{copy.moveUp}</ContextMenu.Item>
                <ContextMenu.Item disabled={index===layers.length-1} onSelect={()=>reorder(id,layers[index+1].id,'after')}>
                  <ArrowDown size={14} aria-hidden="true"/>{copy.moveDown}</ContextMenu.Item>
              </>}
              <ContextMenu.Separator/>
              <ContextMenu.Item className="ms-layer-menu-delete" onSelect={()=>openLayer('remove',layer)}>
                <Trash2 size={14} aria-hidden="true"/>{copy.deleteLayer}</ContextMenu.Item>
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>;
      })}
    </div>
  </div>;
}

export default function Timeline({project,frame,playing,toggle,seek,selected,select,reorder,openLayer,trimLayer}) {
  const {copy} = useLocale();
  const frames = Math.max(1,totalFrames(project));
  const end = frames-1;
  let scene={layers:[]},start=0;
  try {({scene,start} = sceneAt(project,frame));} catch {}
  return <section className="ms-timeline" aria-label={copy.timeline}>
    <div className="ms-timeline-head">
      <div className="ms-transport">
        <button className="ms-tool" aria-label={copy.jumpStart} title={copy.jumpStart} onClick={()=>seek(0)}><SkipBack size={14}/></button>
        <button className="ms-play" onClick={toggle} aria-label={playing?copy.pause:copy.play} title={playing?copy.pause:copy.play}>
          {playing?<Pause size={14} fill="currentColor"/>:<Play size={14} fill="currentColor"/>}</button>
        <button className="ms-tool" aria-label={copy.jumpEnd} title={copy.jumpEnd} onClick={()=>seek(end)}><SkipForward size={14}/></button>
      </div>
      <output className="ms-timecode">{timecode(frame,project.fps)}<span>{copy.frame} <b>{frame}</b> / {end}</span></output>
      <h2>{copy.timeline}</h2></div>
    <LayerTracks key={scene.id} scene={scene} start={start} frames={frames} frame={frame} playing={playing} seek={seek}
      selected={selected} select={select} reorder={reorder} openLayer={openLayer} trimLayer={trimLayer}/>
  </section>;
}
