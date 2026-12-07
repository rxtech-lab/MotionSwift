'use client';
import {useState} from 'react';
import {FileCode2} from 'lucide-react';
import {CopyCommand} from './copy-command';
import {releaseVersion, repositoryURL} from './data';

const files = {
  'package.json': JSON.stringify({scripts:{render:'motionswift render src/index.ts MyVideo out/video.mp4'},
    devDependencies:{'@motionswift/cli':releaseVersion}}, null, 2),
  'Package.swift': `// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "PreviewKit",
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [.library(name: "PreviewKit", targets: ["PreviewKit"])],
    dependencies: [
        .package(url: "${repositoryURL}.git", from: "${releaseVersion}")
    ],
    targets: [.target(name: "PreviewKit", dependencies: [
        .product(name: "MotionSwiftUI", package: "MotionSwift")
    ])]
)`,
  'VideoPreview.swift': `import SwiftUI
import MotionSwiftUI

struct VideoPreview: View {
    let project: URL // The showcase's OpenSource folder

    var body: some View {
        MotionCompositionView(
            source: .portable(project: project, entry: "index.tsx"),
            compositionID: "BackgroundAurora",
            showsControls: true
        )
    }
}`,
  'Render.swift': `import Foundation
import MotionSwiftUI

@MainActor
func renderPoster(project: URL) async throws -> MotionFrame {
    let player = MotionPlayer()
    await player.load(
        .portable(project: project, entry: "index.tsx"),
        compositionID: "BackgroundAurora"
    )
    return try await player.render(frame: 60)
}`,
};
const guides = {
  Node: {
    detail:'Add the native CLI to your Remotion project.',
    steps:[['Install the CLI', 'npm install --save-dev --save-exact @motionswift/cli@'+releaseVersion],
      ['Run the package.json script', 'npm run render']],
  },
  Swift: {
    detail:'Use Swift Package Manager to add the SwiftUI preview and frame-rendering APIs to your app.',
    steps:[['Add the package', 'swift package add-dependency '+repositoryURL+'.git --from '+releaseVersion],
      ['Link the product to your target', 'swift package add-target-dependency MotionSwiftUI PreviewKit --package MotionSwift']],
  },
};
const swiftFiles = [['Package.swift','Package.swift'],['VideoPreview.swift','VideoPreview.swift · SwiftUI view'],['Render.swift','Render.swift · SDK']];

export function GetStarted() {
  const [language,setLanguage] = useState('Node');
  const [swiftFile,setSwiftFile] = useState('Package.swift');
  const guide = guides[language];
  const file = language === 'Swift' ? swiftFile : 'package.json';
  return <section id="install" className="scroll-mt-[var(--site-header-height)] border-y bg-card/35 py-16 sm:py-20">
    <div className="mx-auto max-w-6xl px-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-pixel text-3xl sm:text-5xl">Install MotionSwift</h2>
        <div role="group" aria-label="Installation language" className="flex gap-1 rounded-lg border bg-muted p-1">
          {Object.keys(guides).map(name => <button key={name} type="button" aria-pressed={language === name} onClick={()=>setLanguage(name)}
            className="rounded-md px-5 py-1.5 text-sm font-medium text-muted-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-sm">{name}</button>)}
        </div>
      </div>
      <div className="mt-9 grid items-start gap-8 lg:grid-cols-[minmax(0,.85fr)_minmax(0,1.4fr)]">
        <div><p className="max-w-sm text-muted-foreground">{guide.detail}</p>
          <ol className="mt-6 space-y-5">{guide.steps.map(([title,command]) =>
            <li key={command}><p className="mb-2 text-sm font-medium">{title}</p>
              <CopyCommand command={command} className="[&_code]:whitespace-normal [&_code]:break-words"/></li>)}</ol>
          {language === 'Swift' && <p className="mt-4 text-xs text-muted-foreground">Replace <code>PreviewKit</code> with your target name.</p>}
        </div>
        <div className="min-w-0 overflow-hidden rounded-xl border bg-card">
          <div className="flex min-h-12 items-center gap-2 border-b px-4 font-mono text-xs text-muted-foreground">
            <FileCode2 aria-hidden="true" className="size-4"/>
            {language === 'Swift' ? <select aria-label="Swift example file" value={swiftFile} onChange={e=>setSwiftFile(e.target.value)}
              className="cursor-pointer rounded border bg-card px-2 py-1 text-foreground">
              {swiftFiles.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select> : file}
          </div>
          <pre className="overflow-x-auto p-5 font-mono text-[13px] leading-6"><code>{files[file]}</code></pre>
        </div>
      </div>
    </div>
  </section>;
}
