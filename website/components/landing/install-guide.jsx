'use client';
import {useState} from 'react';
import {Download, FileCode2} from 'lucide-react';
import {trackEvent} from '@/lib/analytics.mjs';
import {CopyCommand} from './copy-command';
import {releaseVersion, repositoryURL} from './data';

function CodeNote({message, children}) {
  const [before, after] = message.split('{code}');
  return <>{before}<code>{children}</code>{after}</>;
}

export function InstallGuide({copy, blocks, archive, download}) {
  const [target, setTarget] = useState('Node');
  const [swiftFile, setSwiftFile] = useState('Package.swift');
  const swiftFiles = [['Package.swift', 'Package.swift'], ['VideoPreview.swift', 'VideoPreview.swift · ' + copy.swiftView],
    ['Render.swift', 'Render.swift · SDK']];
  const guides = {
    Node: {
      file: 'package.json',
      detail: copy.nodeDescription,
      steps: [[copy.installCLI, 'npm install --save-dev --save-exact @motionswift/cli@' + releaseVersion],
        [copy.runScript, 'npm run render']],
    },
    'React (WASM)': {
      file: 'MotionPreview.jsx',
      source: '/samples/MotionPreview.jsx',
      detail: copy.webDescription,
      steps: [[copy.installWasm, 'npm install --save-exact ./' + archive],
        [copy.copyAssets, `node --input-type=module -e "import {copyAssets} from '@motionswift/wasm/assets'; await copyAssets('public')"`]],
      note: <CodeNote message={copy.webNote}>&lt;MotionPreview /&gt;</CodeNote>,
    },
    Swift: {
      file: swiftFile,
      detail: copy.swiftDescription,
      steps: [[copy.swiftAdd, 'swift package add-dependency ' + repositoryURL + '.git --from ' + releaseVersion],
        [copy.swiftLink, 'swift package add-target-dependency MotionSwiftUI PreviewKit --package MotionSwift']],
      note: <CodeNote message={copy.swiftNote}>PreviewKit</CodeNote>,
    },
  };
  const {file, detail, steps, note, source} = guides[target];
  function selectTarget(name) {
    if (target === name) return;
    setTarget(name);
    trackEvent('install_target_select', {destination: name});
  }

  return <section id="install" className="scroll-mt-[var(--site-header-height)] border-y bg-card/35 py-16 sm:py-20">
    <div className="mx-auto max-w-6xl px-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-pixel text-3xl sm:text-5xl">{copy.installTitle}</h2>
        <div role="group" aria-label={copy.installTarget} className="flex gap-1 rounded-lg border bg-muted p-1">
          {Object.keys(guides).map(name => <button key={name} type="button" aria-pressed={target === name} onClick={() => selectTarget(name)}
            className="rounded-md px-4 py-1.5 text-sm font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm sm:px-5">{name}</button>)}
        </div>
      </div>
      <div className="mt-9 grid items-start gap-8 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.4fr)]">
        <div className="min-w-0">
          <p className="max-w-sm text-muted-foreground">{detail}</p>
          {source && <a href={download} download={archive} data-analytics-download="wasm"
            className="mt-3 inline-flex items-center gap-2 text-sm font-medium text-[var(--brand-text)] underline underline-offset-4">
            <Download aria-hidden="true" className="size-4"/>{copy.downloadWasm}
          </a>}
          <ol className="mt-6 space-y-5">{steps.map(([title, command]) =>
            <li key={command}><p className="mb-2 text-sm font-medium">{title}</p>
              <CopyCommand copy={copy} command={command} className="[&_code]:whitespace-normal [&_code]:break-words"/></li>)}</ol>
          {note && <p className="mt-4 text-xs text-muted-foreground">{note}</p>}
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          <div className="flex min-h-12 items-center gap-2 border-b px-4 font-mono text-xs text-muted-foreground">
            <FileCode2 aria-hidden="true" className="size-4 shrink-0"/>
            {target === 'Swift' ? <select aria-label={copy.swiftFile} value={swiftFile} onChange={event => setSwiftFile(event.target.value)}
              className="max-w-full cursor-pointer rounded border bg-card px-2 py-1 text-foreground">
              {swiftFiles.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select> : source
              ? <a href={source} download={file} data-analytics-download="react_example"
                  className="inline-flex items-center gap-2 underline underline-offset-4">
                  {file}<Download aria-hidden="true" className="size-3.5"/>
                </a>
              : file}
          </div>
          {blocks[file]}
        </div>
      </div>
    </div>
  </section>;
}
