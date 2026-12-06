import AVFoundation
import CoreGraphics
import Foundation
import ImageIO
import MotionCore
import VideoToolbox

/// Worker-confined decoders. Raster images have a bounded cache; videos retain only decoders.
final class MediaDecoder {
  private let images = NSCache<NSString, RasterImage>()
  private var videos: [String: AVAssetImageGenerator] = [:]
  private var readers: [String: SequentialVideoReader] = [:]

  init(stillImageCacheBytes: Int) {
    images.totalCostLimit = max(1, stillImageCacheBytes)
    stills.totalCostLimit = 64 << 20
  }

  /// Processed host stills by source, so a still with a time-independent key is decoded once.
  private let stills = NSCache<NSString, CGImageBox>()

  func image(_ source: String, time: Double? = nil) throws -> RasterImage? {
    if time == nil, let image = images.object(forKey: source as NSString) { return image }
    guard let decoded = try cgImage(source, time: time) else { return nil }
    let result = try RasterImage(decoded)
    if time == nil { images.setObject(result, forKey: source as NSString, cost: result.pixels.count) }
    return result
  }

  /// Decodes the source, then hands it to the host `MediaProcessing` processor.
  func processed(_ source: String, time: Double?, request: MediaProcessRequest) throws -> RasterImage? {
    guard let processor = MediaProcessing.processor else {
      throw MotionError("Media element requests host processing \"\(request.key)\" but no MediaProcessing processor is registered")
    }
    let input: CGImage
    if time == nil, let cached = stills.object(forKey: source as NSString) {
      input = cached.image
    } else {
      guard let decoded = try cgImage(source, time: time) else { return nil }
      if time == nil { stills.setObject(CGImageBox(decoded), forKey: source as NSString, cost: decoded.width * decoded.height * 4) }
      input = decoded
    }
    guard let output = try processor(input, request) else { return nil }
    return try RasterImage(output)
  }

  private func cgImage(_ source: String, time: Double?) throws -> CGImage? {
    if let time {
      guard time.isFinite, time >= 0 else { throw MotionError("Invalid video time") }
      // Playback and export request nearby, mostly ascending times. Decoding forward avoids a
      // keyframe seek per frame, which costs a whole GOP of decodes on long-GOP clips.
      if let image = try sequentialImage(source, time: time) { return image }
      let generator: AVAssetImageGenerator
      if let existing = videos[source] { generator = existing } else {
        // Keep decoder resources bounded when a composition uses many different clips.
        if videos.count >= 16 { videos.removeAll() }
        generator = AVAssetImageGenerator(asset: AVURLAsset(url: try MediaSource.url(source)))
        generator.appliesPreferredTrackTransform = true
        generator.requestedTimeToleranceBefore = .zero
        generator.requestedTimeToleranceAfter = .zero
        videos[source] = generator
      }
      do {
        return try generator.copyCGImage(at: CMTime(seconds: time, preferredTimescale: 60000), actualTime: nil)
      } catch {
        // Past the source duration the clip is silent/transparent. Decode failures within it fail.
        let duration = generator.asset.duration.seconds
        if duration.isFinite, time >= duration { return nil }
        throw MotionError("Cannot decode video \(source) at \(time)s: \(error)")
      }
    }
    let data: Data
    if source.hasPrefix("data:") { data = try MediaSource.data(source) } else if source.hasPrefix("motionmap:") {
      // @motionswift/map tiles: disk cached provider rasters or MapKit snapshots.
      guard let tile = try MapServices.tileDataForRendering(source) else { return nil }
      data = tile
    } else {
      let url = try MediaSource.url(source)
      guard url.isFileURL else { throw MotionError("Stage remote images locally before rendering") }
      data = try Data(contentsOf: url)
    }
    guard let decoder = CGImageSourceCreateWithData(data as CFData, nil),
      let image = CGImageSourceCreateImageAtIndex(decoder, 0, nil)
    else { throw MotionError("Cannot decode image: \(source.prefix(160))") }
    return image
  }
}

extension MediaDecoder {
  /// The sequential reader's frame at `time`, or nil to fall back to the exact-seek generator.
  private func sequentialImage(_ source: String, time: Double) throws -> CGImage? {
    let reader: SequentialVideoReader
    if let existing = readers[source] { reader = existing } else {
      // Each reader holds a decode session; a frame rarely shows more than a few clips at once.
      if readers.count >= 6 { readers.removeAll() }
      guard let created = SequentialVideoReader(url: try MediaSource.url(source)) else { return nil }
      reader = created
      readers[source] = created
    }
    switch reader.image(at: CMTime(seconds: time, preferredTimescale: 60000)) {
    case .image(let image): return image
    case .unsupported:
      readers[source] = nil
      return nil
    case .unavailable: return nil
    }
  }
}

/// Decodes one video track forward with AVAssetReader and answers "the frame shown at time t"
/// like a zero-tolerance AVAssetImageGenerator: the last sample whose presentation time is at or
/// before t. Requests that move backwards or jump far ahead restart the reader near t.
final class SequentialVideoReader {
  enum Result {
    case image(CGImage)
    /// This request is outside what the reader can answer exactly (fall back once).
    case unavailable
    /// The track cannot be read sequentially (fall back permanently).
    case unsupported
  }

  private let asset: AVURLAsset
  private let track: AVAssetTrack
  private let duration: CMTime
  /// Forward gaps up to this long decode through instead of restarting at a keyframe.
  private let forwardWindow = CMTime(seconds: 2, preferredTimescale: 600)
  private var reader: AVAssetReader?
  private var output: AVAssetReaderTrackOutput?
  private var current: (time: CMTime, buffer: CVPixelBuffer)?
  private var currentImage: CGImage?
  private var lookahead: (time: CMTime, buffer: CVPixelBuffer)?
  private var finished = false

  init?(url: URL) {
    let asset = AVURLAsset(url: url)
    // Synchronous loading matches AVAssetImageGenerator's use on the render worker.
    guard let track = asset.tracks(withMediaType: .video).first,
      track.preferredTransform.isIdentity
    else { return nil }
    self.asset = asset
    self.track = track
    duration = asset.duration
  }

  func image(at requested: CMTime) -> Result {
    guard requested.isValid, duration.isValid, CMTimeCompare(requested, duration) < 0 else { return .unavailable }
    if let current, CMTimeCompare(current.time, requested) <= 0 {
      // Within the window, keep reading forward from the current position.
      if CMTimeCompare(requested, CMTimeAdd(current.time, forwardWindow)) > 0 { restart(at: requested) }
    } else {
      restart(at: requested)
    }
    guard reader != nil else { return .unsupported }
    while !finished {
      if lookahead == nil { lookahead = readSample() }
      guard let next = lookahead else { break }
      if CMTimeCompare(next.time, requested) > 0 { break }
      current = next
      currentImage = nil
      lookahead = nil
    }
    if reader?.status == .failed { return .unsupported }
    // A restart can begin just after t (edit lists, B-frame reordering); the generator answers those.
    guard let current, CMTimeCompare(current.time, requested) <= 0 else { return .unavailable }
    if let currentImage { return .image(currentImage) }
    var image: CGImage?
    guard VTCreateCGImageFromCVPixelBuffer(current.buffer, options: nil, imageOut: &image) == noErr,
      let image
    else { return .unsupported }
    currentImage = image
    return .image(image)
  }

  private func restart(at time: CMTime) {
    reader?.cancelReading()
    reader = nil
    output = nil
    current = nil
    currentImage = nil
    lookahead = nil
    finished = false
    guard let reader = try? AVAssetReader(asset: asset) else { return }
    let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    ])
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { return }
    reader.add(output)
    // Start a little early so the sample displayed at `time` is delivered too.
    let start = CMTimeMaximum(.zero, CMTimeSubtract(time, CMTime(seconds: 0.5, preferredTimescale: 600)))
    reader.timeRange = CMTimeRange(start: start, end: .positiveInfinity)
    guard reader.startReading() else { return }
    self.reader = reader
    self.output = output
  }

  private func readSample() -> (time: CMTime, buffer: CVPixelBuffer)? {
    while let output, let sample = output.copyNextSampleBuffer() {
      if let buffer = CMSampleBufferGetImageBuffer(sample) {
        return (CMSampleBufferGetPresentationTimeStamp(sample), buffer)
      }
    }
    finished = true
    return nil
  }
}

final class CGImageBox {
  let image: CGImage
  init(_ image: CGImage) { self.image = image }
}

final class RasterImage {
  let width: Int
  let height: Int
  let pixels: Data

  init(_ image: CGImage) throws {
    let width = image.width
    let height = image.height
    self.width = width
    self.height = height
    guard width > 0, height > 0, width <= 16384, height <= 16384 else {
      throw MotionError("Invalid media dimensions")
    }
    var data = Data(count: width * height * 4)
    let rendered = data.withUnsafeMutableBytes { bytes -> Bool in
      guard let context = CGContext(data: bytes.baseAddress, width: width, height: height,
        bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
      context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
      return true
    }
    guard rendered else { throw MotionError("Cannot convert media pixels") }
    pixels = data
  }
}
