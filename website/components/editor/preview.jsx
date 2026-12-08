'use client';
import {useEffect, useRef, useState} from 'react';
import {loadProject, sceneAt} from '@motionswift/wasm';
import {showcasePosition, visible} from '../../lib/editor/showcase-frame.mjs';
import {PreviewText, usePreviewScale, useTextActivation} from './inline-text';
import {useLocale} from '@/components/locale';

export default function Preview({session,frame,onError,editingText,editText,finishText}) {
  const {project} = session;
  const {copy} = useLocale();
  const canvas = useRef(null);
  const [viewport,scale] = usePreviewScale(project.width);
  const [renderer,setRenderer] = useState(null);
  const [attempt,retry] = useState(0);
  const [error,setError] = useState('');
  const [drawn,setDrawn] = useState(null);
  const latest = useRef(project);
  latest.current = project;
  const {id,revision} = project;
  const activation = useTextActivation(id => editText(id,drawn?.frame));
  useEffect(()=>{
    const controller = new AbortController();
    setRenderer(null); setError(''); setDrawn(null);
    loadProject(latest.current,{signal:controller.signal,resolveAsset:session.resolveAsset})
      .then(r=>{if (!controller.signal.aborted) setRenderer(r);})
      .catch(e=>{if (!controller.signal.aborted) {setError(e.message);onError();}});
    return ()=>controller.abort();
  },[session,id,attempt,onError]);
  useEffect(()=>{
    if (!renderer || error) return;
    let current = true;
    try {
      const snapshot = latest.current;
      const {scene,local} = sceneAt(snapshot,frame);
      // The HTML input replaces this layer in the preview until the edit ends.
      const preview = editingText ? {...snapshot, scenes:snapshot.scenes.map(item => item === scene
        ? {...item,layers:item.layers.filter(layer => layer.id !== editingText)} : item)} : snapshot;
      renderer.applyRevision(preview);
      renderer.renderFrame(canvas.current,frame).then(painted=>{
        if (current && painted) setDrawn({frame,revision,scene,local});
      }).catch(e=>{if(current){setError(e.message);onError();}});
    } catch(e) {setError(e.message);onError();}
    return ()=>{current=false;};
  },[renderer,frame,revision,editingText,error,onError]);
  return <div className="ms-stage">
    <div className="ms-canvas-viewport" ref={viewport} style={{'--ratio':project.width+'/'+project.height}} {...activation}>
      <canvas ref={canvas} width={project.width} height={project.height}
        aria-label={copy.preview} data-frame={drawn?.frame} data-revision={drawn?.revision}/>
      {drawn && !error && <div className="ms-canvas-text" style={{width:project.width,height:project.height,transform:`scale(${scale})`}}>
        {drawn.scene.layers.filter(layer => visible(layer,drawn.local)).map(layer => {
          const {x,y} = showcasePosition(layer,drawn.local);
          const style = {left:x,top:y};
          if (layer.kind === 'video') return <span key={layer.id} className="ms-canvas-video-hit" aria-hidden="true"
            style={{...style,width:layer.width,height:layer.height}}/>;
          if (layer.kind !== 'text') return null;
          return <PreviewText key={layer.id} id={layer.id} text={layer.text} editingText={editingText} finishText={finishText} ghost
            style={{...style,fontSize:layer.fontSize,'--inline-width':`${project.width - Math.max(0,x)}px`}}/>;
        })}
      </div>}
    </div>
    {(!renderer || error) && <div className="ms-preview-status" role="status">{error || copy.loadRenderer}
      {error && <button onClick={()=>retry(n=>n+1)}>{copy.retryPreview}</button>}</div>}</div>;
}
