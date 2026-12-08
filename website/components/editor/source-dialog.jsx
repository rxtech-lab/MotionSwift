'use client';
import {useEffect,useState} from 'react';
import {readSceneSource} from '../../lib/editor/sources.mjs';
import {useLocale} from '@/components/locale';
import {Dialog} from './shell';

export default function SourceDialog({project,scene,close}) {
  const {copy} = useLocale();
  const [source,setSource]=useState(null);
  const [path,setPath]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    readSceneSource(project,scene,controller.signal).then(result=>{
      if (controller.signal.aborted) return;
      setSource(result);
      setPath(result.entry);
    }).catch(failure=>{if(!controller.signal.aborted)setError(failure.message);});
    return ()=>controller.abort();
  },[project,scene]);
  return <Dialog title={copy.sourceFiles} onClose={close}>
    {source ? <div className="ms-source-content">
      <label>{copy.sourceFile}<select aria-label={copy.sourceFile} value={path} onChange={event=>setPath(event.target.value)}>
        {Object.keys(source.files).sort().map(file=><option key={file}>{file}</option>)}
      </select></label>
      <pre className="ms-source-code" tabIndex={0}><code>{source.files[path]}</code></pre>
    </div> : <p role={error?'alert':'status'}>{error || copy.loadComposition}</p>}
  </Dialog>;
}
