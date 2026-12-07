import {Suspense} from 'react';
import Editor,{EditorStatus} from '../../../../components/editor/editor';

async function Project({params,searchParams}) {
  const {id} = await params;
  const {example} = await searchParams;
  return <Editor key={id} id={id} example={example}/>;
}
export default function Page(props) {
  return <main className="ms-studio ms-studio-app">
    <Suspense fallback={<EditorStatus>Opening project…</EditorStatus>}><Project {...props}/></Suspense>
  </main>;
}
