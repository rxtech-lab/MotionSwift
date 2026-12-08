'use client';
import {useEffect,useRef,useState} from 'react';
import {loadProject} from '@motionswift/wasm';

export function MotionCanvas({project,frame}) {
  const canvas = useRef(null);
  const [renderer,setRenderer] = useState(null);
  const [error,setError] = useState('');
  useEffect(() => {
    const load = new AbortController();
    setError('');
    loadProject(project,{signal:load.signal}).then(value => {
      if (!load.signal.aborted) setRenderer({project,value});
    }).catch(failure => {if (!load.signal.aborted) setError(failure.message);});
    return () => load.abort();
  },[project]);
  useEffect(() => {
    if (renderer?.project !== project) return;
    let current = true;
    renderer.value.renderFrame(canvas.current,frame).catch(failure => {if (current) setError(failure.message);});
    return () => {current=false;};
  },[project,frame,renderer]);
  return <>
    <canvas ref={canvas} width={project.width} height={project.height} aria-label={project.name+' video preview'}/>
    {error && <p role="alert">{error}</p>}
  </>;
}
