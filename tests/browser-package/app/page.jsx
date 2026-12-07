'use client';
import {useEffect, useRef, useState} from 'react';
import {createProject, loadProject} from '@motionswift/wasm';

export default function Probe() {
  const canvas = useRef(null);
  const [status, setStatus] = useState('Loading Pulse');
  useEffect(() => {
    let renderer;
    const controller = new AbortController();
    async function sample(example, frame, patch = {}) {
      renderer?.release();
      const project = createProject(example);
      renderer = await loadProject(project, {signal:controller.signal});
      const edited = structuredClone(project);
      Object.assign(edited.scenes[0].layers.at(-1), patch);
      edited.revision++;
      renderer.applyRevision(edited);
      await renderer.renderFrame(canvas.current, frame);
      return canvas.current.toDataURL();
    }
    window.sampleMotionFrame = sample;
    sample('Pulse', 15).then(() => setStatus('Frame ready'), error => setStatus(error.message));
    return () => {controller.abort(); delete window.sampleMotionFrame;};
  }, []);
  return <><canvas ref={canvas} width={640} height={360}/><p role="status">{status}</p></>;
}
