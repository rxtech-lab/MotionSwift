'use client';
import {useEffect} from 'react';
import {EditorStatus} from '../../../../components/editor/editor';

export default function EditorError({error,retry}) {
  useEffect(()=>{console.error(error);},[error]);
  return <main className="ms-studio ms-studio-app">
    <EditorStatus error>The editor hit a problem loading this project.</EditorStatus>
    <div className="ms-notice" role="alert">{error?.message || 'Something went wrong'}
      <button onClick={()=>retry()}>Try again</button></div>
  </main>;
}
