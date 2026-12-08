'use client';
import {createElement, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {showcasePaintLayers,showcasePosition,showcaseRuntime,visible,withCameraKey} from '../../lib/editor/showcase-frame.mjs';
import {PreviewText, usePreviewScale, useTextActivation} from './inline-text';
import {CameraControls,CameraOrbitArea} from './showcase-camera';
import {CameraMinimap} from './camera-minimap';
import {openSceneSource} from '../../lib/editor/sources.mjs';
import {useLocale} from '@/components/locale';

function sourceNode(node, textEditor, three) {
  if (!node) return null;
  if (node.type === '#text') return node.layerId
    ? <PreviewText key={node.path} id={node.layerId} text={node.text} {...textEditor}/> : node.text;
  if (node.type === 'img') return <img key={node.path} alt="" style={node.style} src={node.src}/>;
  if (node.type === 'ms-three') return <ThreeCanvas key={node.path} scene={node.scene} style={node.style} {...three}/>;
  return createElement(node.type, {key:node.path, style:node.style}, node.children.map(child => sourceNode(child,textEditor,three)));
}

function ThreeCanvas({scene, style, sample, onDraw, onError}) {
  const canvas = useRef(null);
  const renderer = useRef(null);

  useEffect(() => () => {
    renderer.current?.release();
    renderer.current = null;
  }, []);
  useEffect(() => {
    let active = true;
    async function draw() {
      try {
        if (!renderer.current) {
          const {createShowcaseThreeRenderer} = await import('../../lib/editor/showcase-three.mjs');
          if (!active) return;
          renderer.current = createShowcaseThreeRenderer();
        }
        const source = renderer.current.render(scene);
        const target = canvas.current;
        if (target.width !== source.width || target.height !== source.height) {
          target.width = source.width;
          target.height = source.height;
        }
        const context = target.getContext('2d');
        context.globalCompositeOperation = 'copy';
        context.drawImage(source, 0, 0);
        onDraw(sample.path ? {...sample,objects:renderer.current.topViewObjects()} : sample);
      } catch (error) {
        if (active) onError(error.message);
      }
    }
    void draw();
    return () => {active = false;};
  }, [scene, sample, onDraw, onError]);

  return <canvas ref={canvas} style={style} aria-hidden="true"/>;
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

export default function ShowcasePreview({session, scene, frame, onError, editingText, editText, finishText, pause, openCamera, notify}) {
  const {project} = session;
  const {copy} = useLocale();
  const [viewport,scale] = usePreviewScale(project.width);
  const requestFrame = useRef(null);
  const [sample,setSample] = useState(null);
  const [drawn,setDrawn] = useState(null);
  const [orbit,setOrbit] = useState(false);
  const [draft,setDraft] = useState(null);
  const [error,setError] = useState('');
  const [attempt,setAttempt] = useState(0);
  const base = scene.layers.find(layer => layer.kind === 'composition');
  const sampleFrame = visible(base, frame) ? Math.max(0, frame-base.from) : null;
  const displayed = sample?.hasThree ? drawn?.frame : sample?.frame;
  const camera = sampleFrame === null ? null : drawn?.camera;
  const ready = !!camera && camera.frame < base.duration && !draft && drawn.cameraKeys === base.cameraKeys;
  const cameraKeys = base?.cameraKeys;
  const requestedKeys = useMemo(() => draft && draft.frame === sampleFrame
    ? withCameraKey(cameraKeys,draft.frame,draft) : cameraKeys, [cameraKeys,draft,sampleFrame]);
  const activation = useTextActivation(editText);
  const textEditor = {editingText,finishText};
  const fail = useCallback(message => {setError(message); onError();}, [onError]);
  useEffect(() => {
    setError(''); setSample(null); setDrawn(null);
    const controller = new AbortController();
    const runtime = scene.source ? null : new Worker(showcaseRuntime);
    let compiled;
    let pending = null;
    let queued = null;
    function receive(data) {
      if (controller.signal.aborted) return;
      const request = pending;
      pending = null;
      if (data.error) fail(data.error);
      else setSample({...data,cameraKeys:request?.cameraKeys});
      send();
    }
    function send() {
      if (pending || queued === null) return;
      pending = queued;
      queued = null;
      if (runtime) runtime.postMessage({composition:scene.composition,includeCameraPath:true,...pending});
      else {
        const {frame} = pending;
        compiled ??= openSceneSource(scene.source,controller.signal);
        compiled.then(source=>source.sample(frame)).then(tree=>receive({frame,tree}),error=>receive({error:error.message}));
      }
    }
    // Keep one sample in flight so playback and fast scrubs never build a backlog in the worker.
    requestFrame.current = next => {queued = next; send();};
    if (runtime) {
      runtime.onmessage = ({data}) => receive(data);
      runtime.onerror = () => fail(copy.showcaseFailure);
    }
    return () => {controller.abort();runtime?.terminate();requestFrame.current = null;};
  }, [scene.composition, scene.source, attempt, fail, copy.showcaseFailure]);
  useEffect(() => {
    requestFrame.current?.(sampleFrame === null ? null : {frame:sampleFrame,cameraKeys:requestedKeys});
  }, [scene.composition, scene.source, sampleFrame, attempt, requestedKeys]);

  function commitOrbit(pose) {
    try {
      if (!session.changeCameraKey(scene.id,base.id,pose.frame,pose)) return false;
      notify(copy.cameraKeyApplied);
      return true;
    } catch (failure) { notify(failure.message); return false; }
  }

  return <div className="ms-stage">
    <div className="ms-showcase-viewport" aria-label={copy.preview}
      data-revision={sample && !error ? project.revision : undefined}
      data-frame={sampleFrame === null ? frame : displayed == null ? undefined : displayed+base.from}
      ref={viewport} style={{'--ratio':project.width+'/'+project.height,background:scene.background}} {...activation}>
      <div className="ms-showcase-frame" style={{width:project.width,height:project.height,transform:'scale('+scale+')'}}>
        {showcasePaintLayers(scene,frame,sampleFrame === null ? null : sample?.tree).map(({layer,tree}) => {
          if (layer.binding || layer.kind === 'composition') return tree && <div className="ms-showcase-source" key={layer.id}>
            {sourceNode(tree,textEditor,{sample,onDraw:setDrawn,onError:fail})}
          </div>;
          const {x,y} = showcasePosition(layer, frame);
          const style = {position:'absolute',top:0,left:0,translate:`${x}px ${y}px`};
          if (layer.kind === 'video') return <VideoLayer key={layer.id} blob={session.blobs.get(layer.assetId)}
            time={(frame-layer.from)/project.fps} style={{...style,width:layer.width,height:layer.height,objectFit:'fill'}}/>;
          return <PreviewText key={layer.id} id={layer.id} text={layer.text} {...textEditor}
            style={{...style,color:layer.color,fontSize:layer.fontSize,fontFamily:'monospace','--inline-width':`${project.width - Math.max(0,x)}px`}}/>;
        })}
      </div>
      {camera && orbit && <CameraOrbitArea camera={ready ? camera : null} frame={sampleFrame} cameraKeys={cameraKeys}
        onStart={sourceFrame => pause(base.from+sourceFrame)} onDraft={setDraft} onCommit={commitOrbit}/>}
      {camera && <CameraControls camera={camera} ready={ready} orbit={orbit}
        onEdit={() => openCamera(camera,base)} onOrbit={() => setOrbit(current => !current)}/>}
      {camera && drawn.path && <CameraMinimap camera={camera} path={drawn.path} objects={drawn.objects}/>}
    </div>
    {(error || (sampleFrame !== null && displayed == null)) && <div className="ms-preview-status" role="status">{error || copy.loadComposition}
      {error && <button onClick={()=>setAttempt(n=>n+1)}>{copy.retryPreview}</button>}</div>}
  </div>;
}
