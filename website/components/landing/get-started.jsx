import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {CodeBlock} from './code-block';
import {repositoryURL} from './data';
import {InstallGuide} from './install-guide';

const files = {
  'MotionPreview.jsx': readFileSync(join(process.cwd(), 'public/samples/MotionPreview.jsx'), 'utf8').trimEnd(),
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

function swiftPackage(version) {
  return `// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "PreviewKit",
    platforms: [.macOS(.v14), .iOS(.v17)],
    products: [.library(name: "PreviewKit", targets: ["PreviewKit"])],
    dependencies: [
        .package(url: "${repositoryURL}.git", from: "${version}")
    ],
    targets: [.target(name: "PreviewKit", dependencies: [
        .product(name: "MotionSwiftUI", package: "MotionSwift")
    ])]
)`;
}

const languages = {'package.json': 'json', 'MotionPreview.jsx': 'javascript',
  'Package.swift': 'swift', 'VideoPreview.swift': 'swift', 'Render.swift': 'swift'};

function InstallUnavailable({copy}) {
  return <>
    <h2 className="font-pixel text-3xl sm:text-5xl">{copy.installTitle}</h2>
    <p className="mt-5 text-muted-foreground">{copy.installUnavailable}</p>
    <a href={repositoryURL + '/releases/latest'} className="mt-3 inline-block text-sm font-medium text-[var(--brand-text)] underline underline-offset-4">
      {copy.showcaseRelease}
    </a>
  </>;
}

function InstallOptions({copy, release}) {
  const sources = {
    ...files,
    'package.json': JSON.stringify({scripts: {render: 'motionswift render src/index.ts MyVideo out/video.mp4'},
      devDependencies: {'@motionswift/cli': release.cliVersion}}, null, 2),
    'Package.swift': swiftPackage(release.version),
  };
  const blocks = Object.fromEntries(Object.entries(sources).map(([file, source]) => [
    file, <CodeBlock key={file} file={file} language={languages[file]} source={source}/>,
  ]));
  return <InstallGuide copy={copy} blocks={blocks} release={release}/>;
}

export function GetStarted({copy, release}) {
  return <section id="install" className="scroll-mt-[var(--site-header-height)] border-y bg-card/35 py-16 sm:py-20">
    <div className="mx-auto max-w-6xl px-5">
      {release ? <InstallOptions copy={copy} release={release}/> : <InstallUnavailable copy={copy}/>}
    </div>
  </section>;
}
