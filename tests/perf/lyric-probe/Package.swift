// swift-tools-version: 6.0
import Foundation
import PackageDescription

guard let motionSwiftSource = ProcessInfo.processInfo.environment["MOTIONSWIFT_SOURCE"] else {
  fatalError("Set MOTIONSWIFT_SOURCE to the MotionSwift checkout to measure")
}

let package = Package(
  name: "LyricPreviewProbe",
  platforms: [.macOS(.v14)],
  dependencies: [.package(name: "MotionSwift", path: motionSwiftSource)],
  targets: [
    .executableTarget(
      name: "lyric-preview-probe",
      dependencies: [.product(name: "MotionSwiftUI", package: "MotionSwift")],
      path: "Sources")
  ]
)
