import AVFoundation
import Foundation
@testable import MotionRender
import Testing

/// A long-GOP H.264 clip with B-frames: one keyframe, so exact seeks decode from the start.
private func longGOPClip() throws -> URL {
  let output = FileManager.default.temporaryDirectory.appendingPathComponent("long-gop-\(UUID().uuidString).mp4")
  let process = Process()
  process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
  process.arguments = [
    "ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=160x90:rate=24", "-t", "3",
    "-c:v", "libx264", "-g", "1000", "-bf", "2", "-pix_fmt", "yuv420p", output.path,
  ]
  try process.run()
  process.waitUntilExit()
  try #require(process.terminationStatus == 0)
  return output
}

private func generatorPixels(_ url: URL, time: Double) throws -> Data {
  let generator = AVAssetImageGenerator(asset: AVURLAsset(url: url))
  generator.appliesPreferredTrackTransform = true
  generator.requestedTimeToleranceBefore = .zero
  generator.requestedTimeToleranceAfter = .zero
  let image = try generator.copyCGImage(at: CMTime(seconds: time, preferredTimescale: 60000), actualTime: nil)
  return try RasterImage(image).pixels
}

private func maximumDifference(_ actual: Data, _ expected: Data) -> Int {
  guard actual.count == expected.count else { return .max }
  return zip(actual, expected).reduce(0) { max($0, abs(Int($1.0) - Int($1.1))) }
}

@Test func sequentialVideoFramesMatchExactSeeks() throws {
  let clip = try longGOPClip()
  defer { try? FileManager.default.removeItem(at: clip) }
  let decoder = MediaDecoder(stillImageCacheBytes: 1 << 20)
  // 60 fps playback over a 24 fps clip, repeats (Freeze), a backward scrub, a far jump, the last frame.
  let frames = Array(0..<40) + [39, 39, 12, 13, 14, 2, 150, 151, 100, 179]
  for frame in frames {
    let time = Double(frame) / 60
    let image = try #require(try decoder.image(clip.path, time: time))
    #expect(maximumDifference(image.pixels, try generatorPixels(clip, time: time)) <= 2, "frame \(frame)")
  }
  // Past the end the clip is transparent, as before.
  #expect(try decoder.image(clip.path, time: 3.5) == nil)
}

/// Run explicitly: MOTIONSWIFT_VIDEO_BENCHMARK=1 swift test --filter sequentialVideoBenchmark
@Test func sequentialVideoBenchmark() throws {
  guard ProcessInfo.processInfo.environment["MOTIONSWIFT_VIDEO_BENCHMARK"] == "1" else { return }
  let clip = try longGOPClip()
  defer { try? FileManager.default.removeItem(at: clip) }
  let decoder = MediaDecoder(stillImageCacheBytes: 1 << 20)
  let times = (0..<170).map { Double($0) / 60 }
  var start = ProcessInfo.processInfo.systemUptime
  for time in times { _ = try decoder.image(clip.path, time: time) }
  let sequential = (ProcessInfo.processInfo.systemUptime - start) * 1000 / Double(times.count)
  start = ProcessInfo.processInfo.systemUptime
  for time in times { _ = try generatorPixels(clip, time: time) }
  let seeking = (ProcessInfo.processInfo.systemUptime - start) * 1000 / Double(times.count)
  print(String(format: "sequential %.2f ms/frame, exact seek %.2f ms/frame", sequential, seeking))
}
