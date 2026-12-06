#if os(Linux)
import Foundation
import MotionCore

/// FFmpeg emits PAM, whose header describes the post-rotation raster dimensions.
final class RasterImage {
  let width: Int
  let height: Int
  let pixels: Data

  init(pam data: Data) throws {
    guard let end = data.prefix(1024).range(of: Data("ENDHDR\n".utf8)),
          let header = String(data: data[..<end.lowerBound], encoding: .ascii), header.hasPrefix("P7\n") else {
      throw MotionError("Invalid FFmpeg image header")
    }
    let fields = header.split(separator: "\n").map { $0.split(separator: " ", maxSplits: 1) }
    func number(_ key: Substring) -> Int? { fields.first { $0.count == 2 && $0[0] == key }.flatMap { Int($0[1]) } }
    guard let width = number("WIDTH"), let height = number("HEIGHT"), (1...16384).contains(width),
          (1...16384).contains(height), number("DEPTH") == 4, number("MAXVAL") == 255,
          data.count - end.upperBound == width * height * 4 else { throw MotionError("Invalid media dimensions or pixel format") }
    self.width = width
    self.height = height
    var pixels = data.subdata(in: end.upperBound..<data.endIndex)
    pixels.withUnsafeMutableBytes { (bytes: UnsafeMutableRawBufferPointer) in
      for index in stride(from: 0, to: bytes.count, by: 4) where bytes[index + 3] < 255 {
        for channel in index..<index + 3 { bytes[channel] = UInt8((Int(bytes[channel]) * Int(bytes[index + 3]) + 127) / 255) }
      }
    }
    self.pixels = pixels
  }
}

final class MediaDecoder {
  private let images = NSCache<NSString, RasterImage>()
  private var timelines: [String: Timeline] = [:]

  init(stillImageCacheBytes: Int) { images.totalCostLimit = max(1, stillImageCacheBytes) }

  func processed(_ source: String, time: Double?, request: MediaProcessRequest) throws -> RasterImage? {
    throw MotionError("Media element requests host processing \"\(request.key)\" without an Apple image processor")
  }

  func image(_ source: String, time: Double?) throws -> RasterImage? {
    if time == nil, let cached = images.object(forKey: source as NSString) { return cached }
    var temporary: URL?
    defer { if let temporary { try? FileManager.default.removeItem(at: temporary) } }
    let url: URL
    if source.hasPrefix("data:") || source.hasPrefix("motionmap:") {
      let data = source.hasPrefix("data:") ? try MediaSource.data(source) : try MapServices.tileDataForRendering(source)
      guard let data else { return nil }
      url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
      temporary = url
      try data.write(to: url)
    } else { url = try MediaSource.url(source) }
    let path = url.isFileURL ? url.path : url.absoluteString
    var seek: [String] = []
    if let time {
      guard time.isFinite, time >= 0 else { throw MotionError("Invalid video time") }
      if timelines[source] == nil {
        if timelines.count >= 16 { timelines.removeAll() }
        timelines[source] = try Timeline(path: path)
      }
      guard let seconds = timelines[source]?.seek(to: time) else { return nil }
      seek = ["-ss", String(seconds)]
    }
    let bytes = try Subprocess.run("ffmpeg", ["-nostdin", "-v", "error"] + seek + ["-i", path,
      "-map", "0:v:0", "-vf", "scale=flags=bicubic+full_chroma_int+accurate_rnd", "-frames:v", "1",
      "-threads", "1", "-c:v", "pam", "-pix_fmt", "rgba", "-f", "image2pipe", "pipe:1"])
    let image = try RasterImage(pam: bytes)
    if time == nil { images.setObject(image, forKey: source as NSString, cost: image.pixels.count) }
    return image
  }

  /// Seek to the sample displayed at t, including variable-rate sources and backwards seeks.
  /// Input-side accurate seeking drops samples before the requested timestamp. A midpoint
  /// avoids rounding past the wanted frame when translating FFprobe timestamps to FFmpeg.
  private struct Timeline {
    let timestamps: [Double]
    let end: Double

    init(path: String) throws {
      let data = try Subprocess.run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries",
        "frame=best_effort_timestamp_time:stream=duration,start_time:format=duration,start_time", "-of", "json", path])
      let decoder = JSONDecoder()
      decoder.keyDecodingStrategy = .convertFromSnakeCase
      let probe = try decoder.decode(VideoProbe.self, from: data)
      let times = probe.frames.compactMap { $0.bestEffortTimestampTime.flatMap(Double.init) }
      guard let first = times.first, let last = times.last else { throw MotionError("Video has no timestamped frames: \(path)") }
      let origin = probe.format.startTime.flatMap(Double.init) ?? first
      let start = probe.streams.first?.startTime.flatMap(Double.init) ?? first
      timestamps = times.map { $0 - origin }
      end = probe.streams.first?.duration.flatMap(Double.init).map { start - origin + $0 }
        ?? probe.format.duration.flatMap(Double.init) ?? last - origin + (times.count > 1 ? last - times[times.count - 2] : 1)
    }

    func seek(to seconds: Double) -> Double? {
      guard seconds >= timestamps[0] - 0.0000005, seconds < end else { return nil }
      var lower = 0
      var upper = timestamps.count
      while lower + 1 < upper {
        let middle = (lower + upper) / 2
        if timestamps[middle] <= seconds + 0.0000005 { lower = middle } else { upper = middle }
      }
      return lower == 0 ? 0 : (timestamps[lower - 1] + timestamps[lower]) / 2
    }
  }
}
private struct VideoProbe: Decodable {
  struct Frame: Decodable { let bestEffortTimestampTime: String? }
  struct Stream: Decodable {
    let duration: String?
    let startTime: String?
  }
  let frames: [Frame]
  let streams: [Stream]
  let format: Stream
}
#endif
