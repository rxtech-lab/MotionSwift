'use client';
import {useEffect,useRef,useState} from 'react';
import {Maximize,Minimize,Pause,Play,RotateCcw,Square,Volume2,VolumeX} from 'lucide-react';
import {useLocale} from '@/components/locale';
import {formatMessage} from '@/lib/i18n/messages.mjs';
import {recapMessages} from '@/lib/i18n/recap.mjs';
import {drawApp} from '@/lib/apps/templates.mjs';
import {loadMusic,scheduleMusic} from '@/lib/apps/audio.mjs';

export function AppPreview({project,results,soundtrack,url,studio=false,video=false,FrameCanvas,resolveAsset,onFrameChange,seekRef}) {
  const locale = useLocale()?.locale ?? 'en';
  const t = recapMessages(locale);
  const canvas = useRef(null);
  const transport = useRef({generation:0});
  const [frame,setFrame] = useState(0);
  const [playing,setPlaying] = useState(false);
  const [music,setMusic] = useState(null);
  const [error,setError] = useState('');
  const [muted,setMuted] = useState(false);
  const [fullscreen,setFullscreen] = useState(false);
  const player = useRef(null);
  const max = Math.max(0,project.frames-1);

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
    setFrame(current => Math.min(current,max));
  }, [max]);

  useEffect(() => {
    onFrameChange?.(frame);
  }, [frame,onFrameChange]);

  useEffect(() => {
    const source = soundtrack?.blob || url;
    if (!soundtrack || !source) { setMusic(null); return; }
    setMusic(null);
    setError('');
    const job = new AbortController();
    loadMusic(source,job.signal).then(buffer => scheduleMusic(buffer,soundtrack,project.frames/project.fps,job.signal))
      .then(buffer => {if (!job.signal.aborted) setMusic(buffer);})
      .catch(err => {if (!job.signal.aborted) setError(err.message);});
    return () => job.abort();
  }, [soundtrack,url,project.frames,project.fps]);

  useEffect(() => {if (!FrameCanvas) drawApp(canvas.current,project,results,frame);}, [frame,project,results,FrameCanvas]);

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
        state.gain ??= state.context.createGain();
        state.gain.connect(state.context.destination);
        state.gain.gain.value = state.muted ? 0 : 1;
        source.connect(state.gain);
        source.start(0,offset/project.fps);
        state.source = source;
      } catch {
        if (generation !== state.generation) return;
        setError(t.soundtrackPlaybackError);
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

  const seekTo = next => {
    const value = Math.min(max,Math.max(0,next));
    setFrame(value);
    if (playing) play(value);
  };

  useEffect(() => {
    if (seekRef) seekRef.current = seekTo;
  });

  const toggle = () => {
    if (playing) {stop();setPlaying(false);}
    else play(frame >= max ? 0 : frame);
  };
  const scrub = <input type="range" aria-label={t.previewPosition} min={0} max={max} value={frame}
    onChange={event => {
      const next = event.target.valueAsNumber;
      setFrame(next);
      if (playing) play(next);
    }}/>;
  const disabled = !!soundtrack && !music && !error;
  useEffect(() => {
    if (!video) return;
    const change = () => setFullscreen(document.fullscreenElement === player.current);
    document.addEventListener('fullscreenchange',change);
    return () => document.removeEventListener('fullscreenchange',change);
  }, [video]);
  if (video) {
    const reset = () => {stop();setPlaying(false);setFrame(0);};
    const mute = () => {
      const state = transport.current;
      state.muted = !muted;
      if (state.gain) state.gain.gain.value = state.muted ? 0 : 1;
      setMuted(!muted);
    };
    const keys = event => {
      if (event.target.closest('button') && [' ','Enter'].includes(event.key)) return;
      const step = event.shiftKey ? project.fps*10 : project.fps*5;
      const actions = {' ':toggle,k:toggle,ArrowLeft:() => seekTo(frame-step),ArrowRight:() => seekTo(frame+step),
        Home:() => seekTo(0),End:() => seekTo(max),m:() => soundtrack && mute(),f:() => toggleFullscreen()};
      if (!actions[event.key] || disabled && [' ','k'].includes(event.key)) return;
      if (event.target.type === 'range' && event.key.startsWith('Arrow')) return;
      event.preventDefault();
      actions[event.key]();
    };
    function toggleFullscreen() {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else player.current?.requestFullscreen?.().catch(() => {});
    }
    const ended = !playing && frame >= max;
    const label = playing ? t.pause : ended ? t.replay : t.play;
    const muteLabel = muted ? t.unmute : t.mute;
    const fsLabel = fullscreen ? t.exitFullScreen : t.fullScreen;
    return <div ref={player} className="ms-video" data-playing={playing || undefined} data-fullscreen={fullscreen || undefined}
      tabIndex={0} onKeyDown={keys} aria-label={formatMessage(t.playerLabel,{name:project.name})} role="group">
      <div className="ms-video-screen" onClick={() => !disabled && toggle()}>
        {FrameCanvas ? <FrameCanvas project={project} frame={frame} resolveAsset={resolveAsset}/> :
          <canvas ref={canvas} width={project.width} height={project.height} aria-label={formatMessage(t.videoPreviewLabel,{name:project.name})}/>}
        <span className="ms-video-center" aria-hidden="true">
          {disabled ? <i className="ms-video-spinner"/> : ended ? <RotateCcw size={30}/> : playing ? <Pause size={30}/> : <Play size={32}/>}</span>
      </div>
      <div className="ms-video-controls">
        <input type="range" className="ms-video-seek" aria-label={t.seek} min={0} max={max} value={frame}
          style={{'--progress':(frame/Math.max(1,max)*100)+'%'}} onChange={event => seekTo(event.target.valueAsNumber)}/>
        <div className="ms-video-row">
          <button type="button" aria-label={label} title={label+' (k)'} disabled={disabled} onClick={toggle}>
            {playing ? <Pause size={18} aria-hidden="true"/> : ended ? <RotateCcw size={18} aria-hidden="true"/> : <Play size={18} aria-hidden="true"/>}</button>
          <button type="button" aria-label={t.stop} title={t.stop} disabled={!playing && frame === 0} onClick={reset}>
            <Square size={15} aria-hidden="true"/></button>
          {soundtrack && <button type="button" aria-label={muteLabel} title={muteLabel+' (m)'} onClick={mute}>
            {muted ? <VolumeX size={18} aria-hidden="true"/> : <Volume2 size={18} aria-hidden="true"/>}</button>}
          <span className="ms-video-time">{clockTime(frame,project.fps)}<span> / {clockTime(project.frames,project.fps)}</span></span>
          <span className="ms-video-spacer"/>
          <span className="ms-video-meta">{project.width} × {project.height}</span>
          <button type="button" aria-label={fsLabel} title={fsLabel+' (f)'} onClick={toggleFullscreen}>
            {fullscreen ? <Minimize size={17} aria-hidden="true"/> : <Maximize size={17} aria-hidden="true"/>}</button>
        </div>
      </div>
      {error && <p role="alert" className="ms-video-error">{error}</p>}
    </div>;
  }
  if (studio) return <div className="ms-app-preview ms-app-preview-studio">
    <div className="ms-stage"><canvas ref={canvas} className="ms-canvas-viewport" width={project.width} height={project.height}
      style={{'--ratio':project.width+'/'+project.height}} aria-label={formatMessage(t.videoPreviewLabel,{name:project.name})}/></div>
    <div className="ms-app-transport">
      <button type="button" className="ms-play" aria-label={playing ? t.pause : t.play} title={playing ? t.pause : t.play} disabled={disabled} onClick={toggle}>
        {playing ? <Pause size={14} aria-hidden="true"/> : <Play size={14} aria-hidden="true"/>}</button>
      <span className="ms-app-time">{time(frame,project.fps)} / {time(project.frames,project.fps)}</span>
      {scrub}
      <span className="ms-toolbar-meta">{project.width} × {project.height} · {project.fps} fps</span>
    </div>
    {error && <p role="alert" className="ms-app-preview-error">{error}</p>}
  </div>;

  return <div className="ms-app-preview">
    <div className="ms-app-stage">{FrameCanvas ? <FrameCanvas project={project} frame={frame} resolveAsset={resolveAsset}/> : <canvas ref={canvas} width={project.width} height={project.height} aria-label={formatMessage(t.videoPreviewLabel,{name:project.name})}/>}</div>
    <div className="ms-app-transport">
      <button type="button" disabled={disabled} onClick={toggle}>{playing ? t.pause : t.play}</button>
      {scrub}
      <span>{project.width} × {project.height}</span>
    </div>
    {error && <p role="alert">{error}</p>}
  </div>;
}

function clockTime(frame,fps) {
  const seconds = Math.floor(frame/fps);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

function time(frame,fps) {
  const seconds = frame/fps;
  return Math.floor(seconds/60)+':'+(seconds%60).toFixed(1).padStart(4,'0');
}
