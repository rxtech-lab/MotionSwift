import CoreGraphics
import Foundation
import MotionSwiftUI

@main
struct LyricPreviewProbe {
  private struct Fingerprint: Encodable {
    let frame: Int
    let pixels: [UInt8]
  }

  private struct Run: Encodable {
    let samplesMs: [Double]
    let fingerprints: [Fingerprint]
  }

  private struct ProbeError: LocalizedError {
    let errorDescription: String?

    init(_ message: String) {
      errorDescription = message
    }
  }

  @MainActor
  static func main() async throws {
    let args = Array(CommandLine.arguments.dropFirst())
    guard args.count == 2 else {
      throw ProbeError("Usage: lyric-preview-probe <fixture-project> <composition>")
    }

    let project = URL(fileURLWithPath: args[0], isDirectory: true).standardizedFileURL
    let player = MotionPlayer(configuration: .init(scale: 1, backend: .gpu, cacheBytes: 0))
    await player.load(.project(repository: project, project: project, entry: "src/index.tsx"), compositionID: args[1])
    if case .failed(let message) = player.status {
      throw ProbeError("Could not load lyric fixture: \(message)")
    }
    guard let composition = player.composition, composition.id == args[1],
      composition.width == 1920, composition.height == 1080,
      composition.fps == 60, composition.durationInFrames == 240
    else {
      throw ProbeError("Expected \(args[1]) to contain 240 frames at 1920×1080 and 60 fps")
    }

    let sampleFrames: Set<Int> = [15, 58, 105, 145, 189, 230]
    var samplesMs: [Double] = []
    var fingerprints: [Fingerprint] = []
    for index in 0..<composition.durationInFrames {
      let frame = try await player.render(frame: index)
      guard frame.frame == index, frame.image.width == 1920, frame.image.height == 1080,
        frame.renderMs.isFinite, frame.renderMs > 0
      else {
        throw ProbeError("Unexpected preview result for frame \(index)")
      }
      samplesMs.append(frame.renderMs)
      if sampleFrames.contains(index) {
        fingerprints.append(Fingerprint(frame: index, pixels: try rgbSamples(frame.image)))
      }
      if (index + 1).isMultiple(of: 30) {
        let progress = "Rendered \(index + 1)/\(composition.durationInFrames) frames\n"
        FileHandle.standardError.write(Data(progress.utf8))
      }
    }

    let data = try JSONEncoder().encode(Run(samplesMs: samplesMs, fingerprints: fingerprints))
    FileHandle.standardOutput.write(data)
  }

  // MotionFrame is backed by tightly packed, unpremultiplied RGBA8888 rows.
  private static func rgbSamples(_ image: CGImage) throws -> [UInt8] {
    guard image.bitsPerPixel == 32, image.alphaInfo == .last,
      let data = image.dataProvider?.data, let bytes = CFDataGetBytePtr(data),
      CFDataGetLength(data) == image.bytesPerRow * image.height
    else {
      throw ProbeError("Expected an RGBA8888 preview image")
    }

    let columns = 32
    let rows = 18
    var pixels: [UInt8] = []
    pixels.reserveCapacity(columns * rows * 3)
    for row in 0..<rows {
      let y = (2 * row + 1) * image.height / (2 * rows)
      for column in 0..<columns {
        let x = (2 * column + 1) * image.width / (2 * columns)
        let offset = y * image.bytesPerRow + x * 4
        pixels.append(bytes[offset])
        pixels.append(bytes[offset + 1])
        pixels.append(bytes[offset + 2])
      }
    }
    return pixels
  }
}
