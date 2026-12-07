'use client';
import {createElement, useEffect, useRef, useState} from 'react';
import {showcasePaintLayers,showcasePosition,showcaseRuntime,visible} from '../../lib/editor/showcase-frame.mjs';
import {PreviewText, usePreviewScale, useTextActivation} from './inline-text';

function sourceNode(node, textEditor) {
  if (!node) return null;
  if (node.type === '#text') return node.layerId
    ? <PreviewText key={node.path} id={node.layerId} text={node.text} {...textEditor}/> : node.text;
  if (node.type === 'img') return <img key={node.path} alt="" style={node.style} src={node.src}/>;
  return createElement(node.type, {key:node.path, style:node.style}, node.children.map(child => sourceNode(child,textEditor)));
}

function VideoLayer({blob, time, style}) {
  const ref = useRef(null);
  const [url,setURL] = useState('');
  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    setURL(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  function seek() {
    const video = ref.current;
    if (video?.readyState >= 1) video.currentTime = Math.min(time, Math.max(0, video.duration - 0.001));
  }
  useEffect(seek, [time]);
  return <video muted playsInline src={url || undefined} style={style} ref={ref} onLoadedMetadata={seek}/>;
}

export default function ShowcasePreview({session, scene, frame, onError, editingText, editText, finishText}) {
  const {project} = session;
  const [viewport,scale] = usePreviewScale(project.width);
  const worker = useRef(null);
  const [sample,setSample] = useState(null);
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const base = scene.layers.find(layer => layer.kind === 'composition');
  const sampleFrame = visible(base, frame) ? Math.max(0, frame-base.from) : null;
  const activation = useTextActivation(editText);
  const textEditor = {editingText,finishText};
  useEffect(() => {
    setError(''); setSample(null);
    const runtime = new Worker(showcaseRuntime);
    worker.current = runtime;
    function fail(message) { setError(message); onError(); }
    runtime.onmessage = ({data}) => data.error ? fail(data.error) : setSample(data);
    runtime.onerror = () => fail('Could not load the showcase renderer');
    return () => {runtime.terminate(); worker.current = null;};
  }, [scene.composition, attempt, onError]);
  useEffect(() => {
    if (sampleFrame !== null) worker.current.postMessage({composition:scene.composition, frame:sampleFrame});
  }, [scene.composition, sampleFrame, attempt]);

  return <div className="ms-stage">
    <div className="ms-showcase-viewport" aria-label="Scene preview" data-frame={sampleFrame === null ? frame : sample && sample.frame+base.from}
      ref={viewport} style={{'--ratio':project.width+'/'+project.height,background:scene.background}} {...activation}>
      <div className="ms-showcase-frame" style={{width:project.width,height:project.height,transform:'scale('+scale+')'}}>
        {showcasePaintLayers(scene,frame,sampleFrame === null ? null : sample?.tree).map(({layer,tree}) => {
          if (layer.binding || layer.kind === 'composition') return tree && <div className="ms-showcase-source" key={layer.id}>
            {sourceNode(tree,textEditor)}
          </div>;
          const {x,y} = showcasePosition(layer, frame);
          const style = {position:'absolute',top:0,left:0,translate:`${x}px ${y}px`};
          if (layer.kind === 'video') return <VideoLayer key={layer.id} blob={session.blobs.get(layer.assetId)}
            time={(frame-layer.from)/project.fps} style={{...style,width:layer.width,height:layer.height,objectFit:'fill'}}/>;
          return <PreviewText key={layer.id} id={layer.id} text={layer.text} {...textEditor}
            style={{...style,color:layer.color,fontSize:layer.fontSize,fontFamily:'monospace','--inline-width':`${project.width - Math.max(0,x)}px`}}/>;
        })}
      </div>
    </div>
    {(error || (sampleFrame !== null && !sample)) && <div className="ms-preview-status" role="status">{error || 'Loading composition…'}
      {error && <button onClick={()=>setAttempt(n=>n+1)}>Retry preview</button>}</div>}
  </div>;
}
