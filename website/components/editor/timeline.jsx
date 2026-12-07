'use client';
import {useState} from 'react';
import {ArrowDown,ArrowUp,GripVertical,Pause,Pencil,Play,SkipBack,SkipForward,Trash2} from 'lucide-react';
import {ContextMenu} from 'radix-ui';
import {sceneAt,totalFrames} from '@motionswift/wasm';
import {openKeyboardMenu} from './shell';

const pad = n => String(n).padStart(2,'0');
function timecode(frame,fps) {
  const seconds=Math.floor(frame/fps);
  return pad(Math.floor(seconds/60))+':'+pad(seconds%60)+':'+pad(frame%fps);
}

function LayerTracks({layers,start,end,frame,playing,seek,selected,select,reorder,openLayer}) {
  const [dragged,setDragged] = useState(null);
  const [over,setOver] = useState(null);
  const draggedIndex = layers.findIndex(layer=>layer.id===dragged);
  const percentage = value => 100 * value / (end+1) + '%';
  const playline = {left:(end ? 100*frame/end : 0)+'%'};

  function endDrag() {
    setDragged(null);
    setOver(null);
  }

  return <div className="ms-tracks" onDragEnd={endDrag}>
    <div className="ms-track-head">
      <span>Layers</span>
      <div className="ms-ruler">
        {[0,.25,.5,.75,1].map(p=><span key={p}>{Math.round(p*end)}</span>)}
        <i className="ms-playline" style={playline}/>
        <input type="range" className="ms-scrub" aria-label="Playhead" min="0" max={end} value={frame}
          onChange={event=>seek(Number(event.target.value))}/>
      </div>
    </div>
    <div className="ms-track-body">
      <div className="ms-track-grid" aria-hidden="true"><div><i className="ms-playline" style={playline}/></div></div>
      {layers.map((layer,index)=>{
        const {id,name,from,duration} = layer;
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
              <div className="ms-lane"><button {...layerButton} aria-label={'Select '+name+' on timeline'}
                style={{left:percentage(start+from),width:percentage(duration)}}><span>{name}</span></button></div>
            </div>
          </ContextMenu.Trigger>
          <ContextMenu.Portal>
            <ContextMenu.Content className="ms-layer-menu" aria-label={'Actions for '+name} collisionPadding={8}>
              <ContextMenu.Item onSelect={()=>openLayer('renameLayer',layer)}><Pencil size={14} aria-hidden="true"/>Rename layer</ContextMenu.Item>
              {layers.length>1 && <>
                <ContextMenu.Item disabled={index===0} onSelect={()=>reorder(id,layers[index-1].id,'before')}>
                  <ArrowUp size={14} aria-hidden="true"/>Move up</ContextMenu.Item>
                <ContextMenu.Item disabled={index===layers.length-1} onSelect={()=>reorder(id,layers[index+1].id,'after')}>
                  <ArrowDown size={14} aria-hidden="true"/>Move down</ContextMenu.Item>
              </>}
              <ContextMenu.Separator/>
              <ContextMenu.Item className="ms-layer-menu-delete" onSelect={()=>openLayer('remove',layer)}>
                <Trash2 size={14} aria-hidden="true"/>Delete layer</ContextMenu.Item>
            </ContextMenu.Content>
          </ContextMenu.Portal>
        </ContextMenu.Root>;
      })}
    </div>
  </div>;
}

export default function Timeline({project,frame,playing,toggle,seek,selected,select,reorder,openLayer}) {
  const end = Math.max(0,totalFrames(project)-1);
  let scene={layers:[]},start=0;
  try {({scene,start} = sceneAt(project,frame));} catch {}
  return <section className="ms-timeline" aria-label="Timeline">
    <div className="ms-timeline-head">
      <div className="ms-transport">
        <button className="ms-tool" aria-label="Jump to start" title="Jump to start" onClick={()=>seek(0)}><SkipBack size={14}/></button>
        <button className="ms-play" onClick={toggle} aria-label={playing?'Pause':'Play'} title={playing?'Pause':'Play'}>
          {playing?<Pause size={14} fill="currentColor"/>:<Play size={14} fill="currentColor"/>}</button>
        <button className="ms-tool" aria-label="Jump to end" title="Jump to end" onClick={()=>seek(end)}><SkipForward size={14}/></button>
      </div>
      <output className="ms-timecode">{timecode(frame,project.fps)}<span>Frame <b>{frame}</b> / {end}</span></output>
      <h2>Timeline</h2></div>
    <LayerTracks key={scene.id} layers={scene.layers} start={start} end={end} frame={frame} playing={playing} seek={seek}
      selected={selected} select={select} reorder={reorder} openLayer={openLayer}/>
  </section>;
}
