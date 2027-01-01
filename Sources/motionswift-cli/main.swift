import Foundation
import MotionCompiler
import MotionPortable
import MotionCore
import MotionEncode
import MotionRender
import MotionRuntime

struct Arguments {
  var options: [String: String] = [:]
  var positional: [String] = []

  init(_ input: [String]) throws {
    let allowed: Set<String> = [
      "project", "entry", "frame", "frames", "props", "report-json", "dump-layout", "codec",
      "concurrency", "backend", "scale", "encoder", "compiler", "stamp", "port", "host",
      "quality", "pixel-format", "frame-step", "segments", "modules", "compile-timing-json",
    ]
    var index = 0
    while index < input.count {
      let token = input[index]
      if token.hasPrefix("--") {
        let pieces = token.dropFirst(2).split(separator: "=", maxSplits: 1, omittingEmptySubsequences: false).map(String.init)
        guard let key = pieces.first, allowed.contains(key), options[key] == nil else {
          throw MotionError("Unknown or repeated option: \(token)")
        }
        if pieces.count == 2 {
          guard !pieces[1].isEmpty else { throw MotionError("Missing value: --\(key)") }
          options[key] = pieces[1]
        } else {
          index += 1
          guard index < input.count, !input[index].hasPrefix("--") else {
            throw MotionError("Missing value: \(token)")
          }
          options[key] = input[index]
        }
      } else {
        positional.append(token)
      }
      index += 1
    }
    if let value = options["backend"], RenderBackend(rawValue: value) == nil {
      throw MotionError("--backend must be cpu or gpu")
    }
    if let value = options["codec"], VideoCodec(rawValue: value) == nil {
      throw MotionError("--codec must be h264, hevc, prores, or prores4444")
    }
    if let value = options["encoder"], VideoEncoder(rawValue: value) == nil {
      throw MotionError("--encoder must be software, videotoolbox, or videotoolbox-shared")
    }
    #if os(Linux)
    guard backend == .cpu else { throw MotionError("Linux rendering requires --backend=cpu") }
    guard encoder == .software else { throw MotionError("Linux encoding requires --encoder=software") }
    #endif
    if options["encoder"] == "videotoolbox-shared", backend != .gpu {
      throw MotionError("--encoder=videotoolbox-shared requires --backend=gpu")
    }
    if let value = options["modules"], !["reset", "retain", "compare"].contains(value) {
      throw MotionError("--modules must be reset, retain or compare")
    }
    if let value = options["quality"], Double(value) == nil { throw MotionError("Invalid --quality") }
    if let value = options["pixel-format"], VideoPixelFormat(rawValue: value) == nil { throw MotionError("Invalid --pixel-format") }
    if let value = options["frame-step"], (Int(value) ?? 0) < 1 { throw MotionError("--frame-step must be a positive integer") }
    if options["frames"] != nil && options["segments"] != nil { throw MotionError("Use --frames or --segments") }
    _ = try encodingOptions
    if let value = options["concurrency"], value != "auto", (Int(value) ?? 0) < 1 {
      throw MotionError("--concurrency must be a positive integer or auto")
    }
    if let value = options["scale"], !((Double(value) ?? 0) > 0) {
      throw MotionError("--scale must be a positive number")
    }
  }

  var encodingOptions: EncodingOptions {
    get throws {
      try EncodingOptions(codec: options["codec"].flatMap(VideoCodec.init) ?? .h264, encoder: encoder,
                          pixelFormat: options["pixel-format"].flatMap(VideoPixelFormat.init),
                          quality: options["quality"].flatMap(Double.init))
    }
  }
  var backend: RenderBackend { options["backend"].flatMap(RenderBackend.init) ?? .cpu }
  var encoder: VideoEncoder {
    options["encoder"].flatMap(VideoEncoder.init) ?? .software
  }
  var step: Int { Int(options["frame-step"] ?? "1")! }
  func segments(_ composition: Composition) throws -> [[Int]] {
    try FrameSelection.segments(options["segments"] ?? options["frames"], duration: composition.durationInFrames, step: step)
  }
  var scale: Double { options["scale"].flatMap(Double.init) ?? 1 }
  /// Render workers. `auto` (the default) uses half the cores, leaving the rest for
  /// ffmpeg/x264, which encodes concurrently.
  var concurrency: Int {
    options["concurrency"].flatMap(Int.init)
      ?? max(1, ProcessInfo.processInfo.activeProcessorCount / 2)
  }
}

func writeJSON<T: Encodable>(_ value: T, to path: String) throws {
  let encoder = JSONEncoder()
  encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
  try encoder.encode(value).write(to: URL(fileURLWithPath: path), options: .atomic)
}

func run() throws {
  let input = Array(CommandLine.arguments.dropFirst())
  if input == ["--version"] {
    let version = Bundle.main.executableURL.flatMap { executable in
      let file = executable.deletingLastPathComponent().appendingPathComponent("VERSION")
      return try? String(contentsOf: file, encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
    }
    print("motionswift \(version ?? "0.2.0-phase0")")
    return
  }
  if input.isEmpty || input == ["--help"] {
    print(
      """
      motionswift check|list [entry]
      motionswift list [entry] --compile-timing-json=file
      motionswift still [entry] <composition> [out.png] --frame=0
      motionswift render [entry] <composition> [out.mp4] --codec=h264|hevc|prores|prores4444
      The project defaults to the current directory. Use --project <dir> or --entry <file> to override discovery.
      Output defaults to out/<composition>.<extension>.
      Options: --frames=a-b --props=<JSON object or file> --report-json=file --dump-layout=file
               --backend=cpu|gpu (Skia raster or Skia Metal) --concurrency=N|auto --scale=N
               --encoder=software|videotoolbox|videotoolbox-shared (default: software)
               --quality=N --pixel-format=yuv420p|yuv422p10le|yuva444p10le
               --frame-step=N (output fps = source fps / N) --segments=a-b,c-d (ordered inclusive ranges)
      """)
    #if os(macOS)
    print("""
      motionswift graph --project <dir> --entry <file> <out.msgraph> [--compiler=tsgo|portable --stamp=true]
      motionswift serve-graph --project <dir> --entry <file> [--port=4317 --host=127.0.0.1]
      motionswift budget --project <dir> --entry <file> <composition>
        [--frames=a-b --scale=N --compiler=portable|tsgo --modules=reset|retain|compare]
      """)
    #endif
    return
  }
  let command = input[0]
  var arguments = try Arguments(Array(input.dropFirst()))
  let timingFile = arguments.options["compile-timing-json"].map { URL(fileURLWithPath: $0) }
  if timingFile != nil && command != "list" { throw MotionError("--compile-timing-json requires list") }
  #if os(macOS)
  if DeviceCommands.names.contains(command) {
    try DeviceCommands.run(command, arguments)
    return
  }
  #endif
  guard ["check", "list", "still", "render"].contains(command) else { throw MotionError("Unknown command: \(command)") }
  let cancellationSignals = (command == "render" ? [SIGINT, SIGTERM, SIGHUP] : []).map { number in
    signal(number, SIG_IGN)
    let source = DispatchSource.makeSignalSource(signal: number, queue: .global())
    source.setEventHandler { Subprocess.cancelAll() }
    source.resume()
    return source
  }
  defer { cancellationSignals.forEach { $0.cancel() } }
  let project = URL(fileURLWithPath: arguments.options["project"] ?? ".", isDirectory: true).standardizedFileURL
  let entry = try arguments.resolveEntry(for: command, in: project)
  let props = try arguments.inputProps()
  MediaSource.publicDirectory = project.appendingPathComponent("public")
  let startup = Date()
  if command == "check" {
    let diagnostics = try Compiler(cacheEnabled: false).checkTypes(
      project: project, entry: entry)
    if !diagnostics.isEmpty {
      print(String(bytes: try JSONEncoder().encode(diagnostics), encoding: .utf8) ?? "[]")
      throw MotionError("Type checking failed")
    }
  }
  let (bundle, runtime) = try compileAndLoad(timingFile: timingFile) {
    if command == "render" || command == "still", arguments.options["compiler"] == "portable" {
      return try GraphLinker.link(PortableCompiler().compile(project: project, entry: entry))
    }
    return try Compiler(cacheEnabled: false).compile(project: project, entry: entry)
  } load: { try Runtime(bundle: $0) }
  let catalog = try runtime.compositions()
  if command == "list" {
    let data = try JSONEncoder().encode(catalog)
    print(String(bytes: data, encoding: .utf8) ?? "[]")
    return
  }
  if command == "check" {
    // Validate the dynamically produced styles as well as the compiler's static diagnostics.
    let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: directory) }
    for composition in catalog {
      let tree = try runtime.frame(composition: composition, number: 0, props: props)
      _ = try Renderer(width: composition.width, height: composition.height)
        .render(tree, composition: composition, to: directory.appendingPathComponent("check.png"))
    }
    print("[]")
    return
  }
  try render(
    arguments: arguments, bundle: bundle, runtime: runtime, catalog: catalog, props: props,
    startup: startup)
}

func render(
  arguments: Arguments, bundle: String, runtime: Runtime, catalog: [Composition], props: String,
  startup: Date
) throws {
  let command = CommandLine.arguments[1]
  let ids = catalog.map(\.id).joined(separator: ", ")
  guard let id = arguments.positional.first else {
    throw MotionError("Specify a composition ID. Available: \(ids)")
  }
  guard let composition = catalog.first(where: { $0.id == id }) else {
    throw MotionError("Unknown composition: \(id). Available: \(ids)")
  }
  let outputPath: String
  if arguments.positional.count == 2 {
    outputPath = arguments.positional[1]
  } else {
    guard !id.contains("/") else { throw MotionError("Pass an output path for composition \(id)") }
    let ext = command == "still" ? "png" : try arguments.encodingOptions.fileExtension
    outputPath = "out/\(id).\(ext)"
  }
  let output = URL(fileURLWithPath: outputPath)
  try FileManager.default.createDirectory(
    at: output.deletingLastPathComponent(), withIntermediateDirectories: true)
  let startupMs = Date().timeIntervalSince(startup) * 1000
  let options = PipelineOptions(
    workers: arguments.concurrency, backend: arguments.backend, scale: arguments.scale,
    sharedVideoFrames: arguments.encoder == .sharedSurface)
  let renderStart = Date()
  var timings: [Double] = []
  var stages: [String: JSONValue] = [:]
  if command == "still" {
    let begin = Date()
    if arguments.options["segments"] != nil || arguments.options["frames"] != nil { _ = try arguments.segments(composition) }
    guard let frame = Int(arguments.options["frame"] ?? "0"), (0..<composition.durationInFrames).contains(frame) else {
      throw MotionError("Invalid --frame")
    }
    let node = try runtime.frame(composition: composition, number: frame, props: props)
    let layout = try Renderer(
      width: composition.width, height: composition.height, scale: options.scale,
      backend: options.backend
    ).render(node, composition: composition, to: output)
    if let path = arguments.options["dump-layout"] { try writeJSON(layout, to: path) }
    timings.append(Date().timeIntervalSince(begin) * 1000)
  } else {
    (timings, stages) = try exportVideo(arguments, composition, bundle, props, options, output)
  }

  if let path = arguments.options["report-json"] {
    try writeReport(
      to: path, timings: timings, startupMs: startupMs, totalMs: Date().timeIntervalSince(renderStart) * 1000,
      options: options, encoder: command == "render" ? try arguments.encodingOptions.label : "png", extraStages: stages)
  }
}

private func exportVideo(
  _ arguments: Arguments, _ composition: Composition, _ bundle: String, _ props: String, _ options: PipelineOptions, _ output: URL
) throws -> ([Double], [String: JSONValue]) {
  var timings: [Double] = []
  var stages: [String: JSONValue] = [:]
  let size = try Renderer.pixelSize(width: composition.width, height: composition.height, scale: options.scale)
  let step = arguments.step
  let segments = try arguments.segments(composition)
  let settings = try arguments.encodingOptions
  let fps = composition.fps / Double(step)
  try settings.validate(width: size.width, height: size.height, fps: fps, output: output)
  let preflight = Date()
  let transaction = try SegmentOutput(output: output)
  #if canImport(VideoToolbox)
  if arguments.encoder == .sharedSurface {
    try SharedVideoStream.checkAvailability(output: transaction.directory.appendingPathComponent("probe." + settings.fileExtension),
                                     width: size.width, height: size.height, fps: fps, options: settings)
  }
  #endif
  if arguments.encoder != .sharedSurface {
    try VideoStream.checkAvailability(options: settings, width: size.width, height: size.height, fps: fps)
  }
  stages["availabilityMs"] = .number(Date().timeIntervalSince(preflight) * 1000)
  var writeMs = 0.0
  var finishMs = 0.0
  let audioDirectory = transaction.directory.appendingPathComponent("audio")
  try FileManager.default.createDirectory(at: audioDirectory, withIntermediateDirectories: true)
  let audio = AudioMix(directory: audioDirectory, fps: fps)
  for (index, segment) in segments.enumerated() {
    guard !Subprocess.isCancelled else { throw MotionError("Render cancelled") }
    let target = transaction.segment(index)
    #if canImport(VideoToolbox)
    let shared = arguments.encoder == .sharedSurface
      ? try SharedVideoStream(output: target, width: size.width, height: size.height, fps: fps, options: settings) : nil
    #endif
    let stream = arguments.encoder == .sharedSurface ? nil : try VideoStream(
      output: target, width: size.width, height: size.height, fps: fps, options: settings)
    do {
      try FramePipeline.run(bundle: bundle, composition: composition, frames: segment, props: props, options: options) { frame in
        guard !Subprocess.isCancelled else { throw MotionError("Render cancelled") }
        let begin = Date()
        #if canImport(VideoToolbox)
        if let shared {
          guard let videoFrame = frame.videoFrame else { throw MotionError("Missing shared video frame") }
          try shared.write(videoFrame.pixelBuffer)
        }
        #endif
        try stream?.write(frame.pixels)
        try audio.append(frame.media)
        writeMs += Date().timeIntervalSince(begin) * 1000
        if let path = arguments.options["dump-layout"] { try writeJSON(frame.layout, to: path) }
        timings.append(frame.renderMs)
        if ProcessInfo.processInfo.environment["RXCODE_PROGRESS"] == "1" {
          let percent = 99 * timings.count / max(1, segments.reduce(0) { $0 + $1.count })
          FileHandle.standardError.write(Data("rxcode-progress \(percent)\n".utf8))
        }
      }
      let begin = Date()
      try stream?.finish()
      #if canImport(VideoToolbox)
      try shared?.finish()
      #endif
      finishMs += Date().timeIntervalSince(begin) * 1000
    } catch {
      stream?.cancel()
      #if canImport(VideoToolbox)
      shared?.cancel()
      #endif
      throw error
    }
  }
  let concat = Date()
  try transaction.publish(count: segments.count, beforePublish: { try audio.mux(video: $0) }, cancelled: { Subprocess.isCancelled })
  stages["concatAndPublishMs"] = .number(Date().timeIntervalSince(concat) * 1000)
  stages["encodeWriteMs"] = .number(writeMs)
  stages["encodeFinishMs"] = .number(finishMs)
  stages["segments"] = .number(Double(segments.count))
  stages["outputFps"] = .number(fps)
  stages["codec"] = .string(settings.codec.rawValue)
  stages["pixelFormat"] = .string(settings.pixelFormat.rawValue)
  stages["quality"] = .number(settings.quality)
  stages["frameStep"] = .number(Double(step))
  return (timings, stages)
}

func writeReport(
  to path: String, timings: [Double], startupMs: Double, totalMs: Double, options: PipelineOptions,
  encoder: String, extraStages: [String: JSONValue] = [:]
) throws {
  let sorted = timings.sorted()
  let report: [String: JSONValue] = [
    "startupMs": .number(startupMs), "frames": .number(Double(timings.count)),
    "backend": .string(options.backend.label), "workers": .number(Double(options.workers)),
    "scale": .number(options.scale),
    "encoder": .string(encoder),
    "stages": .object([
      "frameMs": .object([
        "p50": .number(sorted[sorted.count / 2]),
        "p95": .number(sorted[min(sorted.count - 1, Int(Double(sorted.count) * 0.95))]),
      ]),
      // Rendering and encoding overlap: this is wall time from first frame to finished file.
      "renderAndEncodeMs": .number(totalMs),
    ].merging(extraStages) { _, new in new }),
  ]
  try writeJSON(report, to: path)
}

// A dead ffmpeg must surface as a write error, not kill the process with SIGPIPE.
signal(SIGPIPE, SIG_IGN)
do { try run() } catch {
  let message = Subprocess.isCancelled ? "Render cancelled" : String(describing: error)
  FileHandle.standardError.write(Data((message + "\n").utf8))
  exit(1)
}
