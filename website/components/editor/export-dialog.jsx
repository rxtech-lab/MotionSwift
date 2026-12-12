'use client';
import {useEffect,useRef,useState} from 'react';
import {Download} from 'lucide-react';
import {totalFrames} from '@motionswift/wasm';
import {Dialog} from './shell';
import {useLocale} from '@/components/locale';
import {trackEvent} from '@/lib/analytics.mjs';
import {formatMessage} from '@/lib/i18n/messages.mjs';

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

export default function ExportDialog({session,close,jobRef,changeAnswers,allowTransparency=false,downloadAnalyticsEvent}) {
  const {project} = session;
  const {locale, copy} = useLocale();
  const [format,setFormat] = useState('auto');
  const [resolution,setResolution] = useState('Original');
  const [fps,setFps] = useState(project.fps);
  const [progress,setProgress] = useState(null);
  const [result,setResult] = useState(null);
  const [error,setError] = useState('');
  const localJob = useRef(null);
  const running = jobRef ?? localJob;
  const downloadURL = useRef('');
  const sizes = resolutions(project);
  const rates = [...new Set([24,25,30,50,60,project.fps])].sort((a,b) => a-b);
  const frames = session.frames ?? totalFrames(project);
  const transparentBackground = format === 'transparent-webm';

  useEffect(() => () => {
    running.current?.abort();
    if (downloadURL.current) URL.revokeObjectURL(downloadURL.current);
  }, []);

  function dismiss(action=close) {
    const job = running.current;
    running.current = null;
    job?.abort();
    action();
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
      const {blob,extension} = await exportVideo(project, {width,height,fps,transparentBackground,signal:job.signal,
        resolveAsset:id => blobs.get(id), renderFrame:session.renderFrame, soundtrack:session.soundtrack, onProgress:(done,total) => setProgress({done,total})});
      job.signal.throwIfAborted();
      downloadURL.current = URL.createObjectURL(blob);
      const name = project.name.replace(/[\\/]/g, '-').trim();
      setResult({url:downloadURL.current, filename:(name || copy.videoName)+extension, width, height, fps});
      trackEvent('video_export_complete', {video_format: extension.slice(1)});
    } catch (failure) {
      if (!job.signal.aborted) setError(transparentBackground && failure.name === 'NotSupportedError'
        ? copy.transparentExportUnsupported : failure.message || copy.exportFailed);
    } finally {
      if (running.current === job) running.current = null;
      if (!job.signal.aborted) setProgress(null);
    }
  }

  return <Dialog title={copy.exportVideo} onClose={() => dismiss()}>
    {progress ? <div className="ms-export-progress">
      <p role="status">{progress.done === 0 ? copy.preparing : progress.done === progress.total
        ? copy.finalizing : copy.rendering}</p>
      <progress aria-label={copy.exportProgress} value={progress.done} max={progress.total}/>
      <small>{formatMessage(copy.framesMany,{count:progress.done + ' / ' + progress.total})}</small>
      <div className="ms-export-actions">
        {changeAnswers && <button type="button" onClick={() => dismiss(changeAnswers)}>{copy.changeExportAnswers}</button>}
        <button type="button" onClick={() => dismiss()}>{copy.cancelExport}</button>
      </div>
    </div> : result ? <div className="ms-export-progress">
      <p role="status">{copy.videoReady}</p>
      <small>{result.width} × {result.height} · {result.fps} fps</small>
      <div className="ms-export-actions"><a className="ms-account-action ms-export-download" href={result.url} download={result.filename}
        data-analytics-download="video_export" data-analytics-download-event={downloadAnalyticsEvent}>
        <Download size={15} aria-hidden="true"/>{copy.downloadVideo}</a></div>
    </div> : <form onSubmit={start}>
      {allowTransparency && <label>{copy.exportFormat}<select value={format} onChange={event => {
        setFormat(event.target.value);
        setError('');
      }}>
        <option value="auto">{copy.automaticVideoFormat}</option>
        <option value="transparent-webm">{copy.transparentWebM}</option>
      </select></label>}
      <label>{copy.resolution}<select value={resolution} onChange={event => setResolution(event.target.value)}>
        {sizes.map(size => <option key={size.label} value={size.label}>{size === sizes[0] ? copy.original : size.label} · {size.width} × {size.height}</option>)}
      </select></label>
      <label>{copy.frameRate}<select value={fps} onChange={event => setFps(Number(event.target.value))}>
        {rates.map(rate => <option key={rate} value={rate}>{rate} fps{rate === project.fps ? copy.projectRate : ''}</option>)}
      </select></label>
      <small>{formatMessage(copy.exportSummary,{seconds:(frames/project.fps).toLocaleString(locale,{maximumFractionDigits:1})})}</small>
      {transparentBackground && <small>{copy.transparentExportDetail}</small>}
      {error && <p className="ms-export-error" role="alert">{error}</p>}
      <div className="ms-export-actions"><button type="submit" className="ms-primary">{copy.exportVideo}</button></div>
    </form>}
  </Dialog>;
}
