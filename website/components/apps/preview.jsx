'use client';
import {useEffect,useRef,useState} from 'react';
import {drawApp} from '@/lib/apps/templates.mjs';
import {loadMusic,scheduleMusic} from '@/lib/apps/audio.mjs';

export function AppPreview({project,results,soundtrack,url}) {
  const canvas = useRef(null);
  const transport = useRef({generation:0});
  const [frame,setFrame] = useState(0);
  const [playing,setPlaying] = useState(false);
  const [music,setMusic] = useState(null);
  const [error,setError] = useState('');
  const max = project.frames-1;

  function stop() {
    const state = transport.current;
    state.generation++;
    if (state.source) state.source.stop();
    cancelAnimationFrame(state.animation);
    state.source = null;
    state.animation = null;
  }

  useEffect(() => {
    const state = transport.current;
    return () => {
      stop();
      state.context?.close().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!soundtrack || !url) return;
    const job = new AbortController();
    loadMusic(url,job.signal).then(buffer => scheduleMusic(buffer,soundtrack,project.frames/project.fps,job.signal))
      .then(buffer => {if (!job.signal.aborted) setMusic(buffer);})
      .catch(error => {if (!job.signal.aborted) setError(error.message);});
    return () => job.abort();
  }, [soundtrack,url,project.frames,project.fps]);

  useEffect(() => {drawApp(canvas.current,project,results,frame);}, [frame,project,results]);

  async function play(offset) {
    stop();
    const state = transport.current;
    const generation = state.generation;
    if (music) {
      try {
        state.context ??= new AudioContext();
        await state.context.resume();
        if (generation !== state.generation) return;
        const source = state.context.createBufferSource();
        source.buffer = music;
        source.connect(state.context.destination);
        source.start(0,offset/project.fps);
        state.source = source;
      } catch {
        if (generation !== state.generation) return;
        setError('The browser could not play the soundtrack.');
      }
    }
    const clock = state.source ? () => state.context.currentTime : () => performance.now()/1000;
    const start = clock() - offset/project.fps;
    setFrame(offset);
    setPlaying(true);
    function tick() {
      const current = Math.floor((clock()-start)*project.fps);
      setFrame(Math.min(max,Math.max(offset,current)));
      if (current < project.frames) state.animation = requestAnimationFrame(tick);
      else {stop();setPlaying(false);}
    }
    state.animation = requestAnimationFrame(tick);
  }

  return <div className="ms-app-preview">
    <div className="ms-app-stage"><canvas ref={canvas} width={project.width} height={project.height} aria-label={project.name+' video preview'}/></div>
    <div className="ms-app-transport">
      <button type="button" disabled={!!soundtrack && !music && !error} onClick={() => {
        if (playing) {stop();setPlaying(false);}
        else play(frame >= max ? 0 : frame);
      }}>{playing ? 'Pause' : 'Play'}</button>
      <input type="range" aria-label="Preview position" min={0} max={max} value={frame}
        onChange={event => {
          const next = event.target.valueAsNumber;
          setFrame(next);
          if (playing) play(next);
        }}/>
      <span>{project.width} × {project.height}</span>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}
