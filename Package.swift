// swift-tools-version: 6.0
import PackageDescription
import Foundation

let packageRoot = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let cliModules: [Target.Dependency] = ["MotionCompiler", "MotionPortable", "MotionRuntime", "MotionRender", "MotionEncode"]
let yoga = Package.Dependency.package(url: "https://github.com/facebook/yoga.git", exact: "3.2.2")
#if os(Linux)
let dependencies = [yoga]
let platformProducts: [Product] = [
  .library(name: "MotionSwift", targets: ["MotionCompiler", "MotionRuntime", "MotionRender", "MotionEncode"]),
]
let platformTargets: [Target] = [
  .systemLibrary(name: "CJavaScriptCore", pkgConfig: "javascriptcoregtk-4.1"),
  .systemLibrary(name: "COpenSSL", pkgConfig: "libcrypto"),
  .target(name: "MotionJavaScript", dependencies: ["CJavaScriptCore"]),
]
let js: [Target.Dependency] = ["MotionJavaScript"]
let crypto: [Target.Dependency] = ["COpenSSL"]
let skiaDependencies: [Target.Dependency] = ["CSkia", "MotionCore"]
let skiaLink: [LinkerSetting] = [
  .unsafeFlags(["-L" + packageRoot.appendingPathComponent("native/target/release").path]),
  .linkedLibrary("stdc++"), .linkedLibrary("fontconfig"), .linkedLibrary("freetype"), .linkedLibrary("z"),
]
let renderExcludes = ["Three", "MediaDecoder.swift"]
let skiaExcludes = ["MetalVideoFrame.swift"]
let encodeExcludes = ["SharedVideoStream.swift"]
let cliExcludes = ["Graph.swift"]
#else
// Updated by release preparation after signing and packaging the native binary.
let nativeReleaseTag = "v1.3.0"
let nativeReleaseChecksum = "d24e24a6113155c0447d453d2963d8ae420c7638c68f8a9d16fed73f2348d2b9"
let localNative = "native/MotionSwiftNative.xcframework"
let nativeReleaseURL = "https://github.com/rxtech-lab/MotionSwift/releases/download/\(nativeReleaseTag)/"
  + "MotionSwiftNative-\(nativeReleaseTag).xcframework.zip"
let nativeTarget: Target = FileManager.default.fileExists(atPath: packageRoot.appendingPathComponent(localNative).path)
  ? .binaryTarget(name: "MotionSwiftNative", path: localNative)
  : .binaryTarget(name: "MotionSwiftNative",
                  url: nativeReleaseURL,
                  checksum: nativeReleaseChecksum)

let macOnly = TargetDependencyCondition.when(platforms: [.macOS])
let dependencies = [yoga, .package(url: "https://github.com/sparkle-project/Sparkle", exact: "2.10.1")]
let platformProducts: [Product] = [
  .library(name: "MotionSwift", targets: [
    "MotionPortable", "MotionRuntime", "MotionRender", "MotionEncode", "MotionSwiftUI", "MotionEditor",
  ]),
  .library(name: "MotionSwiftUI", targets: ["MotionSwiftUI"]),
  .library(name: "MotionEditor", targets: ["MotionEditor"]),
  .executable(name: "motionswift-showcase", targets: ["motionswift-showcase"]),
]
let platformTargets: [Target] = [
  nativeTarget,
  .target(name: "MotionSwiftUI", dependencies: [
    "MotionCore", "MotionPortable", .target(name: "MotionCompiler", condition: macOnly), "MotionRuntime",
    "MotionRender", "SkiaKit",
  ]),
  .target(name: "MotionEditor", dependencies: [
    "MotionCore", "MotionPortable", "MotionRender", "MotionSwiftUI",
  ]),
  .executableTarget(
    name: "motionswift-showcase",
    dependencies: [
      "MotionCore", "MotionRender", "MotionEncode", "MotionSwiftUI", "MotionEditor", "MotionPortable",
      .product(name: "Sparkle", package: "Sparkle", condition: macOnly),
    ],
    path: "Examples/MotionShowcase",
    resources: [
      .copy("Media"), .copy("Designs"), .copy("Railway"), .copy("MapStudio"), .copy("Film"),
      .copy("OpenSource"),
    ],
    linkerSettings: [
      .unsafeFlags(["-Xlinker", "-rpath", "-Xlinker", "@executable_path/../Frameworks"],
                   .when(platforms: [.macOS])),
    ]),
  .testTarget(name: "MotionSwiftTests", dependencies: [
    "MotionCompiler", "MotionPortable", "MotionRuntime", "MotionRender", "MotionEncode", "MotionSwiftUI",
    "MotionEditor",
  ], path: "tests/Swift"),
  .testTarget(name: "MotionShowcaseTests", dependencies: [
    "motionswift-showcase", "MotionSwiftUI", "MotionCore", "MotionEditor",
  ], path: "tests/Showcase"),
]
let js: [Target.Dependency] = []
let crypto: [Target.Dependency] = []
let skiaDependencies: [Target.Dependency] = ["CSkia", "MotionCore", "MotionSwiftNative"]
let skiaLink: [LinkerSetting] = [
  .linkedLibrary("c++"), .linkedFramework("CoreText"), .linkedFramework("CoreGraphics"), .linkedFramework("ImageIO"),
  .linkedFramework("CoreServices", .when(platforms: [.macOS])), .linkedFramework("UIKit", .when(platforms: [.iOS])),
  .linkedFramework("Metal"), .linkedFramework("QuartzCore"), .linkedFramework("Foundation"),
]
let renderExcludes = ["LinuxMediaDecoder.swift"]
let skiaExcludes: [String] = []
let encodeExcludes: [String] = []
let cliExcludes: [String] = []
#endif

let sharedTargets: [Target] = [
  .systemLibrary(name: "CSkia"),
  .target(name: "MotionCore", dependencies: crypto),
  .target(name: "SkiaKit", dependencies: skiaDependencies, exclude: skiaExcludes, linkerSettings: skiaLink),
  .target(name: "MotionLayout", dependencies: ["MotionCore", "SkiaKit", .product(name: "yoga", package: "yoga")]),
  .target(name: "MotionPortable", dependencies: ["MotionCore"] + js, resources: [.copy("JavaScript")]),
  .target(name: "MotionCompiler", dependencies: ["MotionCore", "MotionPortable"] + js, resources: [.copy("Resources")]),
  .target(name: "MotionRuntime", dependencies: ["MotionCore"] + js, resources: [.copy("JavaScript")]),
  .target(name: "MotionRender", dependencies: ["MotionCore", "MotionRuntime", "SkiaKit", "MotionLayout"], exclude: renderExcludes),
  .target(name: "MotionEncode", dependencies: ["MotionCore"], exclude: encodeExcludes),
  .executableTarget(name: "motionswift-cli", dependencies: cliModules, exclude: cliExcludes),
  .testTarget(name: "MotionCLITests", dependencies: cliModules + ["MotionLayout", "SkiaKit", "MotionCore"], path: "tests/CLI"),
]

let package = Package(
  name: "MotionSwift",
  platforms: [.macOS(.v14), .iOS(.v17)],
  products: platformProducts + [
    .library(name: "MotionCompiler", targets: ["MotionCompiler"]),
    .executable(name: "motionswift", targets: ["motionswift-cli"]),
  ],
  dependencies: dependencies,
  targets: sharedTargets + platformTargets
)
