import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import wasmPackage from '@motionswift/wasm/package.json';
import {CodeBlock} from './code-block';
import {releaseVersion, repositoryURL} from './data';
import {InstallGuide} from './install-guide';

const files = {
  'package.json': JSON.stringify({scripts:{render:'motionswift render src/index.ts MyVideo out/video.mp4'},
    devDependencies:{'@motionswift/cli':releaseVersion}}, null, 2),
  'MotionPreview.jsx': readFileSync(join(process.cwd(), 'public/samples/MotionPreview.jsx'), 'utf8').trimEnd(),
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

const languages = {'package.json': 'json', 'MotionPreview.jsx': 'javascript',
  'Package.swift': 'swift', 'VideoPreview.swift': 'swift', 'Render.swift': 'swift'};

export function GetStarted({copy}) {
  const blocks = Object.fromEntries(Object.entries(files).map(([file, source]) => [
    file, <CodeBlock key={file} file={file} language={languages[file]} source={source}/>,
  ]));
  const archive = 'motionswift-wasm-' + wasmPackage.version + '.tgz';
  return <InstallGuide copy={copy} blocks={blocks} archive={archive} download={'/motionswift/' + wasmPackage.version + '/' + archive}/>;
}
