'use client';
import {useEffect,useRef,useState} from 'react';
import {SlidersHorizontal} from 'lucide-react';
import {appProject} from '@/lib/apps/definition.mjs';
import {changeAnswer,completeLookup,createRun,lookupInputs,readyForPreview,validateStep} from '@/lib/apps/run.mjs';
import {drawApp} from '@/lib/apps/templates.mjs';
import ExportDialog from '@/components/editor/export-dialog';
import {RenderControls} from './controls';
import {AppPreview} from './preview';

export default function AppRunner({definition,soundtrackUrl,studio=false,overlay,reviewSourceRef}) {
  const [run,setRun] = useState(() => createRun(definition));
  const latest = useRef(run);
  const job = useRef(null);
  const exportJob = useRef(null);
  const [exporting,setExporting] = useState(false);
  const [previewRevision,setPreviewRevision] = useState(0);
  const step = definition.steps[run.step];
  const project = appProject(definition,run.answers);
  const final = step.next === null;
  const ready = readyForPreview(definition,run) && !run.request;
  const canExport = ready && final && !validateStep(step,run.answers);
  useEffect(() => () => job.current?.abort(), []);

  useEffect(() => {
    if (!reviewSourceRef) return;
    reviewSourceRef.current = ready ? {project,frames:project.frames,
      render:(canvas,frame) => drawApp(canvas,project,run.results,frame)} : null;
    return () => {reviewSourceRef.current = null;};
  }, [reviewSourceRef,ready,project,run.results]);

  function update(next) {
    latest.current = next;
    setRun(next);
  }

  function change(id,value) {
    const current = latest.current;
    const next = changeAnswer(definition,current,id,value);
    if (next === current) return;
    job.current?.abort();
    exportJob.current?.abort();
    setExporting(false);
    // Preserve the frame for live controls and stop playback when lookup data becomes stale.
    if (next.results.profile !== current.results.profile || next.results.activity !== current.results.activity) {
      setPreviewRevision(revision => revision+1);
    }
    update(next);
  }

  function back() {
    const current = latest.current;
    job.current?.abort();
    exportJob.current?.abort();
    setExporting(false);
    update({...current,step:Math.max(0,current.step-1),request:null,error:''});
  }

  async function advance(event) {
    event.preventDefault();
    const current = latest.current;
    const activeStep = definition.steps[current.step];
    if (!activeStep.next || current.request) return;
    const error = validateStep(activeStep,current.answers);
    if (error) return update({...current,error});
    if (!activeStep.lookup) return update({...current,step:current.step+1,error:''});

    const {username,year} = lookupInputs(activeStep,current.answers);
    if (activeStep.lookup.type === 'github-profile' && current.results.profile?.requestedUsername === username ||
        activeStep.lookup.type === 'github-year' && current.results.activity?.username === username && current.results.activity.year === year) {
      return update({...current,step:current.step+1,error:''});
    }
    const controller = new AbortController();
    job.current = controller;
    const request = {id:crypto.randomUUID(),step:activeStep.id,username,year};
    update({...current,error:'',request});
    const params = new URLSearchParams({requestId:request.id,username,...(year && {year:String(year)})});
    let response;
    try {
      const result = await fetch('/api/apps/github?'+params,{signal:controller.signal,cache:'no-store'});
      response = await result.json();
    } catch {
      response = {requestId:request.id,username,year,error:'GitHub lookup unavailable. Try again.'};
    }
    if (controller.signal.aborted || job.current !== controller) return;
    job.current = null;
    const next = completeLookup(definition,latest.current,request,response);
    if (next !== latest.current) update(next);
    else if (latest.current.request?.id === request.id) update({...latest.current,request:null,error:'GitHub returned an unexpected response. Try again.'});
  }

  const heading = <>
    {!studio && definition.steps.length > 1 && <p className="ms-app-step">Step {run.step+1} of {definition.steps.length}</p>}
    <h2>{step.title}</h2>
    {run.results.profile && <p className="ms-app-profile">
      <strong>@{run.results.profile.login}</strong>{run.results.profile.name && <span>{run.results.profile.name}</span>}
    </p>}
  </>;
  const form = <>
    <form onSubmit={advance}>
      <RenderControls fields={step.fields} navigation runtime={{answers:run.answers,change,step:run.step,back,final,busy:!!run.request,canExport,multiStep:definition.steps.length > 1,
        exportVideo:() => setExporting(true)}}/>
    </form>
    {run.error && <p role="alert" className="ms-export-error">{run.error}</p>}
  </>;
  const preview = ready ? <AppPreview key={previewRevision+':'+project.width} project={project} results={run.results}
    soundtrack={definition.soundtrack} url={soundtrackUrl} studio={studio}/>
    : <div className={studio ? 'ms-stage ms-app-empty' : 'ms-app-stage ms-app-empty'} aria-label="Video preview">
      {run.request ? 'Waiting for GitHub…' : 'Your video will appear here after the lookups.'}
    </div>;
  const exportDialog = exporting && canExport && <ExportDialog jobRef={exportJob} close={() => setExporting(false)}
    changeAnswers={() => {
      setExporting(false);
      update({...latest.current,step:0,error:''});
    }}
    session={{project,frames:project.frames,renderFrame:(canvas,frame) => drawApp(canvas,project,run.results,frame),
      soundtrack:definition.soundtrack && {...definition.soundtrack,url:soundtrackUrl}}}/>;

  if (studio) return <>
    <aside className="ms-inspector ms-app-controls" aria-label="App controls">
      <header className="ms-panel-head"><SlidersHorizontal size={15} aria-hidden="true"/><h2>Controls</h2>
        {definition.steps.length > 1 && <span className="ms-app-step-count">{run.step+1} / {definition.steps.length}</span>}</header>
      <div className="ms-panel-scroll"><div className="ms-section ms-app-panel">{heading}{form}</div>
        <dl className="ms-app-facts">
          <div><dt>Canvas</dt><dd>{project.width} × {project.height}</dd></div>
          <div><dt>Length</dt><dd>{definition.seconds}s · {definition.fps} fps</dd></div>
          <div><dt>Scene</dt><dd>{definition.scene.kind === 'github-wrap' ? 'GitHub Year Wrap' : 'Neon'}</dd></div>
          <div><dt>Steps</dt><dd>{definition.steps.length}</dd></div>
        </dl>
      </div>
    </aside>
    <section className="ms-center ms-app-center" aria-label="App preview">{overlay}{preview}</section>
    {exportDialog}
  </>;

  return <div className="ms-app-runner">
    <div className="ms-app-panel">{heading}{form}</div>
    {preview}
    {exportDialog}
  </div>;
}
