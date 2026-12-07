'use client';
import {useEffect} from 'react';
import {EditorStatus} from '../../../../components/editor/editor';
import {useLocale} from '@/components/locale';

export default function EditorError({error,retry}) {
  const {copy} = useLocale();
  useEffect(()=>{console.error(error);},[error]);
  return <main className="ms-studio ms-studio-app">
    <EditorStatus error>{copy.editorError}</EditorStatus>
    <div className="ms-notice" role="alert">{error?.message || copy.unknownError}
      <button onClick={()=>retry()}>{copy.tryAgain}</button></div>
  </main>;
}
