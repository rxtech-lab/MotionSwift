'use client';
import {useEffect,useRef,useState} from 'react';
import {Download} from 'lucide-react';
import {totalFrames} from '@motionswift/wasm';
import {Dialog} from './shell';

function resolutions({width,height}) {
  const even = size => Math.max(2, 2 * Math.round(size / 2));
  const original = {label:'Original', width:even(width), height:even(height)};
  const presets = [480,720,1080,2160].map(shortEdge => {
    const longEdge = even(shortEdge * 16 / 9);
    const landscape = width >= height;
    const scale = Math.min((landscape ? longEdge : shortEdge) / width, (landscape ? shortEdge : longEdge) / height);
    return {label:shortEdge+'p', width:even(width * scale), height:even(height * scale)};
  });
  return [original, ...presets.filter(size => size.width !== original.width || size.height !== original.height)];
}

export default function ExportDialog({session,close}) {
  const {project} = session;
  const [resolution,setResolution] = useState('Original');
  const [fps,setFps] = useState(project.fps);
  const [progress,setProgress] = useState(null);
  const [result,setResult] = useState(null);
  const [error,setError] = useState('');
  const running = useRef(null);
  const downloadURL = useRef('');
  const sizes = resolutions(project);
  const rates = [...new Set([24,25,30,50,60,project.fps])].sort((a,b) => a-b);
  const frames = totalFrames(project);

  useEffect(() => () => {
    running.current?.abort();
    if (downloadURL.current) URL.revokeObjectURL(downloadURL.current);
  }, []);

  function dismiss() {
    running.current?.abort();
    close();
  }

  async function start(event) {
    event.preventDefault();
    if (running.current) return;
    const job = new AbortController();
    running.current = job;
    const blobs = new Map(session.blobs);
    const {width,height} = sizes.find(size => size.label === resolution) ?? sizes[0];
    setError('');
    setProgress({done:0,total:Math.ceil(frames * fps / project.fps)});
    try {
      const {exportVideo} = await import('../../lib/editor/export-video.mjs');
      job.signal.throwIfAborted();
      const {blob,extension} = await exportVideo(project, {width,height,fps,signal:job.signal,
        resolveAsset:id => blobs.get(id), onProgress:(done,total) => setProgress({done,total})});
      job.signal.throwIfAborted();
      downloadURL.current = URL.createObjectURL(blob);
      const name = project.name.replace(/[\\/]/g, '-').trim();
      setResult({url:downloadURL.current, filename:(name || 'MotionSwift video')+extension, width, height, fps});
    } catch (failure) {
      if (!job.signal.aborted) setError(failure.message || 'Could not export video.');
    } finally {
      running.current = null;
      if (!job.signal.aborted) setProgress(null);
    }
  }

  return <Dialog title="Export video" onClose={dismiss}>
    {progress ? <div className="ms-export-progress">
      <p role="status">{progress.done === 0 ? 'Preparing video…' : progress.done === progress.total
        ? 'Finalizing video…' : 'Rendering video…'}</p>
      <progress aria-label="Video export progress" value={progress.done} max={progress.total}/>
      <small>{progress.done} / {progress.total} frames</small>
      <div className="ms-export-actions"><button type="button" onClick={dismiss}>Cancel export</button></div>
    </div> : result ? <div className="ms-export-progress">
      <p role="status">Video ready</p>
      <small>{result.width} × {result.height} · {result.fps} fps</small>
      <div className="ms-export-actions"><a className="ms-account-action ms-export-download" href={result.url} download={result.filename}>
        <Download size={15} aria-hidden="true"/>Download video</a></div>
    </div> : <form onSubmit={start}>
      <label>Resolution<select value={resolution} onChange={event => setResolution(event.target.value)}>
        {sizes.map(size => <option key={size.label} value={size.label}>{size.label} · {size.width} × {size.height}</option>)}
      </select></label>
      <label>Frame rate<select value={fps} onChange={event => setFps(Number(event.target.value))}>
        {rates.map(rate => <option key={rate} value={rate}>{rate} fps{rate === project.fps ? ' (project)' : ''}</option>)}
      </select></label>
      <small>Entire timeline · {(frames/project.fps).toLocaleString(undefined,{maximumFractionDigits:1})} s · Video only</small>
      {error && <p className="ms-export-error" role="alert">{error}</p>}
      <div className="ms-export-actions"><button type="submit" className="ms-primary">Export video</button></div>
    </form>}
  </Dialog>;
}
