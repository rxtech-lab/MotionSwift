import CoreGraphics
import Foundation
import MotionCore
import MotionRender
import MotionRuntime

/// Milliseconds spent producing one preview frame, by stage.
public struct MotionFrameTimings: Sendable, Equatable {
  /// JavaScript evaluation, split into module reload, React render, settle, commit and bridging.
  /// Zero when the frame reused the previously evaluated tree (preview overrides).
  public var javascript = FrameTimings()
  /// Layout and paint into the renderer surface.
  public var paint = 0.0
  /// Pixel readback and display-image creation.
  public var readback = 0.0
  /// Whether the frame reused the previous picture because its tree did not change.
  public var reusedImage = false

  public init() {}
}

/// One rendered preview frame: a display image plus the CSS-pixel layout boxes that produced it.
public struct MotionFrame: @unchecked Sendable {
  /// Frame number within the composition.
  public let frame: Int
  /// Unpremultiplied sRGB image at `pixelWidth` × `pixelHeight`. CGImage is immutable.
  public let image: CGImage
  /// Layout boxes in composition (CSS) pixels, in paint order.
  public let layout: [LayoutBox]
  /// Evaluate + layout + paint + readback time in milliseconds.
  public let renderMs: Double
  /// `renderMs` split by stage.
  public let timings: MotionFrameTimings
  /// The reconciled render tree, before preview overrides. The editor reads styles from it.
  public let tree: RenderNode
  /// Whether preview overrides were applied (such frames are never cached).
  public let overridden: Bool
  /// Whether any map tiles were still loading asynchronously while painting this frame.
  let incomplete: Bool

  var byteCount: Int { image.bytesPerRow * image.height }
}

private struct LastRendered {
  let tree: RenderNode
  let layout: [LayoutBox]
  let image: CGImage
  let incomplete: Bool
}

/// Renders preview frames on one dedicated thread that owns a JavaScriptCore runtime and a Skia
/// surface, matching the confinement rules of `Runtime` and `Renderer`. Display requests coalesce:
/// while scrubbing or playing, only the newest pending display frame is rendered.
final class FrameRenderWorker: Sendable {
  typealias Completion = @Sendable (Result<MotionFrame, any Error>) -> Void

  private let queue = JobQueue()

  init(bundle: String, composition: Composition, props: String, scale: Double, backend: RenderBackend,
       publicDirectory: URL? = nil, retainsModules: Bool = false) {
    let queue = queue
    let thread = Thread {
      // Previews never wait long for a routing service; they redraw once the route resolves.
      MapServices.setInteractivePreviewThread()
      MediaSource.withPublicDirectory(publicDirectory) {
        Self.run(
          queue: queue, bundle: bundle, composition: composition, props: props, scale: scale,
          backend: backend, retainsModules: retainsModules)
      }
    }
    thread.name = "motionswift.preview"
    // React and the reconciler recurse deeply; match the render pipeline's worker stack.
    thread.stackSize = 8 << 20
    thread.qualityOfService = .userInteractive
    thread.start()
  }

  deinit { queue.stop() }

  /// Queues `frame`. With `coalesces`, any earlier coalescing request that has not started is
  /// dropped without calling its completion.
  func request(
    _ frame: Int, overrides: [String: [String: JSONValue]] = [:], coalesces: Bool,
    completion: @escaping Completion
  ) {
    queue.push(JobQueue.Job(frame: frame, overrides: overrides, coalesces: coalesces, completion: completion))
  }

  private static func run(
    queue: JobQueue, bundle: String, composition: Composition, props: String, scale: Double,
    backend: RenderBackend, retainsModules: Bool
  ) {
    let runtime: Runtime
    let renderer: Renderer
    do {
      runtime = try Runtime(bundle: bundle, retainsModules: retainsModules)
      // Six overlapping 4K RGBA layers can occupy 190 MiB during a transition.
      // The preview owns one renderer, while export budgets its cache per parallel worker.
      renderer = try Renderer(
        width: composition.width, height: composition.height, scale: scale, backend: backend,
        stillImageCacheBytes: 256 << 20)
    } catch {
      queue.fail(error)
      return
    }
    // Override frames reuse the last evaluated tree: gestures re-layout and re-paint only.
    var lastTree: (frame: Int, tree: RenderNode)?
    // Identical consecutive trees (for example holds/dwells) reuse the painted image and layout.
    var lastRendered: LastRendered?
    while let job = queue.next() {
      let result = autoreleasepool {
        Result { () throws -> MotionFrame in
          let begin = DispatchTime.now().uptimeNanoseconds
          var timings = MotionFrameTimings()
          let tree: RenderNode
          if let lastTree, lastTree.frame == job.frame {
            tree = lastTree.tree
          } else {
            tree = try runtime.frame(composition: composition, number: job.frame, props: props)
            timings.javascript = runtime.lastTimings
            lastTree = (job.frame, tree)
          }
          if job.overrides.isEmpty, let lastRendered, !lastRendered.incomplete,
            tree.activeMedia.isEmpty, tree == lastRendered.tree {
            let elapsed = Double(DispatchTime.now().uptimeNanoseconds - begin) / 1_000_000
            timings.reusedImage = true
            return MotionFrame(
              frame: job.frame, image: lastRendered.image, layout: lastRendered.layout,
              renderMs: elapsed, timings: timings, tree: tree, overridden: false, incomplete: false)
          }
          var drawn = tree
          // Maps re-render from props; CSS and 3D overrides patch the evaluated tree natively.
          let mapOverrides = tree.propOverrides(job.overrides)
          if !mapOverrides.isEmpty {
            drawn = try runtime.frame(composition: composition, number: job.frame, props: props, propOverrides: mapOverrides)
          }
          if !mapOverrides.isEmpty { timings.javascript = runtime.lastTimings }
          _ = MapServices.consumeThreadPendingTiles()
          let paintStart = DispatchTime.now().uptimeNanoseconds
          let layout = try renderer.draw(drawn.applying(job.overrides), composition: composition)
          let incomplete = MapServices.consumeThreadPendingTiles()
          let readbackStart = DispatchTime.now().uptimeNanoseconds
          timings.paint = Double(readbackStart - paintStart) / 1_000_000
          let image = try makeImage(
            try renderer.pixels(), width: renderer.pixelWidth, height: renderer.pixelHeight)
          timings.readback = Double(DispatchTime.now().uptimeNanoseconds - readbackStart) / 1_000_000
          if job.overrides.isEmpty {
            lastRendered = LastRendered(tree: drawn, layout: layout, image: image, incomplete: incomplete)
          }
          let elapsed = Double(DispatchTime.now().uptimeNanoseconds - begin) / 1_000_000
          return MotionFrame(
            frame: job.frame, image: image, layout: layout, renderMs: elapsed, timings: timings, tree: drawn,
            overridden: !job.overrides.isEmpty, incomplete: incomplete)
        }
      }
      job.completion(result)
    }
  }

  /// Wraps unpremultiplied RGBA8888 rows (the renderer's readback format) without copying.
  static func makeImage(_ pixels: Data, width: Int, height: Int) throws -> CGImage {
    guard pixels.count == width * height * 4, let provider = CGDataProvider(data: pixels as CFData),
      let space = CGColorSpace(name: CGColorSpace.sRGB),
      let image = CGImage(
        width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32,
        bytesPerRow: width * 4, space: space,
        bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue), provider: provider,
        decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    else { throw MotionError("Cannot create a preview image from rendered pixels") }
    return image
  }
}

/// Pending jobs shared between the owner and the render thread.
private final class JobQueue: @unchecked Sendable {
  struct Job {
    let frame: Int
    let overrides: [String: [String: JSONValue]]
    let coalesces: Bool
    let completion: FrameRenderWorker.Completion
  }

  private let condition = NSCondition()
  private var jobs: [Job] = []
  private var stopped = false
  private var failure: (any Error)?

  func push(_ job: Job) {
    condition.lock()
    if let failure {
      condition.unlock()
      job.completion(.failure(failure))
      return
    }
    if job.coalesces { jobs.removeAll(where: \.coalesces) }
    jobs.append(job)
    condition.signal()
    condition.unlock()
  }

  /// Next job, waiting until one arrives. Nil once stopped.
  func next() -> Job? {
    condition.lock()
    defer { condition.unlock() }
    while !stopped, jobs.isEmpty { condition.wait() }
    return stopped ? nil : jobs.removeFirst()
  }

  /// Fails queued and future jobs, for example when the runtime cannot start.
  func fail(_ error: any Error) {
    condition.lock()
    failure = error
    let pending = jobs
    jobs = []
    condition.unlock()
    pending.forEach { $0.completion(.failure(error)) }
  }

  func stop() {
    condition.lock()
    stopped = true
    let pending = jobs
    jobs = []
    condition.broadcast()
    condition.unlock()
    pending.filter { !$0.coalesces }.forEach {
      $0.completion(.failure(MotionError("Preview renderer was replaced or released")))
    }
  }
}
