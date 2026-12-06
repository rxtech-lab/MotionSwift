import Foundation

public struct MotionError: Error, CustomStringConvertible, Sendable {
  public let description: String
  public init(_ message: String) { description = message }
}

public struct Composition: Codable, Sendable {
  public let id: String
  public let width: Int
  public let height: Int
  public let fps: Double
  public let durationInFrames: Int

  public func validate() throws {
    guard !id.isEmpty, width > 0, height > 0, width <= 16384, height <= 16384,
      fps.isFinite, fps > 0, durationInFrames > 0
    else {
      throw MotionError("Invalid composition dimensions, fps, or duration: \(id)")
    }
  }
}

public enum JSONValue: Codable, Equatable, Sendable {
  case number(Double)
  case string(String)
  case bool(Bool)
  case null
  case array([JSONValue])
  case object([String: JSONValue])

  public init(from decoder: any Decoder) throws {
    let container = try decoder.singleValueContainer()
    if container.decodeNil() {
      self = .null
    } else if let value = try? container.decode(Bool.self) {
      self = .bool(value)
    } else if let value = try? container.decode(Double.self) {
      self = .number(value)
    } else if let value = try? container.decode(String.self) {
      self = .string(value)
    } else if let value = try? container.decode([JSONValue].self) {
      self = .array(value)
    } else {
      self = .object(try container.decode([String: JSONValue].self))
    }
  }

  public func encode(to encoder: any Encoder) throws {
    var container = encoder.singleValueContainer()
    switch self {
    case .number(let value): try container.encode(value)
    case .string(let value): try container.encode(value)
    case .bool(let value): try container.encode(value)
    case .null: try container.encodeNil()
    case .array(let value): try container.encode(value)
    case .object(let value): try container.encode(value)
    }
  }

  public var number: Double? {
    if case .number(let value) = self { return value }
    return nil
  }
  public var string: String? {
    if case .string(let value) = self { return value }
    return nil
  }
}

/// Evaluated media position in source seconds, after clip offsets, trimming and rate.
public struct MediaSample: Codable, Sendable, Equatable {
  public let time: Double
  public let playbackRate: Double
  public let volume: Double
  /// Host processing key from a media element's `process` prop (a MotionSwift extension).
  /// When set and a `MediaProcessing` processor is registered, decoded pixels pass through it.
  public let process: String?

  public init(time: Double, playbackRate: Double = 1, volume: Double = 1, process: String? = nil) {
    self.time = time
    self.playbackRate = playbackRate
    self.volume = volume
    self.process = process
  }
}

public struct RenderNode: Codable, Equatable, Sendable {
  public let type: String
  public let style: [String: JSONValue]
  public let text: String?
  /// The `src` prop of `img` elements.
  public let src: String?
  public let media: MediaSample?
  /// Editor source stamp (`file:line:column`) from the portable compiler, if stamped.
  public let source: String?
  /// The committed scene of a `ms-three` (`<ThreeCanvas>`) node.
  public let scene: Scene3D?
  /// Evaluated editor properties of a prop-domain component (for example `<MapView>`), whose
  /// editor keys are component props rather than CSS styles.
  public let editor: Scene3D.EditorElement?
  public let children: [RenderNode]

  public init(
    type: String, style: [String: JSONValue], text: String? = nil, src: String? = nil, source: String? = nil,
    media: MediaSample? = nil, scene: Scene3D? = nil, editor: Scene3D.EditorElement? = nil, children: [RenderNode] = []
  ) {
    self.type = type
    self.style = style
    self.text = text
    self.src = src
    self.media = media
    self.source = source
    self.scene = scene
    self.editor = editor
    self.children = children
  }

  /// Merges preview style patches into every node whose stamp has one. The editor uses this
  /// for live gesture feedback without rewriting or recompiling source.
  public func applying(_ overrides: [String: [String: JSONValue]]) -> RenderNode {
    if overrides.isEmpty { return self }
    var style = self.style
    // Prop-domain components re-evaluate with their overrides (see `propOverrides`); their
    // editor keys are never CSS.
    if let source, let patch = overrides[source], editor == nil {
      // A canvas's camera keys patch its 3D scene, never its CSS style.
      for (key, value) in patch where scene == nil || !key.hasPrefix("camera") {
        style[key] = value == .null ? nil : value
      }
    }
    return RenderNode(
      type: type, style: style, text: text, src: src, source: source, media: media,
      scene: scene?.applying(overrides, canvas: source), editor: editor,
      children: children.map { $0.applying(overrides) })
  }

  /// Evaluated prop-domain components (maps) in paint order.
  public var editorElements: [Scene3D.EditorElement] {
    (editor.map { [$0] } ?? []) + children.flatMap(\.editorElements)
  }

  /// The subset of `overrides` addressed to prop-domain components in this tree. These need the
  /// frame to be evaluated again with overridden props, not a native style patch.
  public func propOverrides(_ overrides: [String: [String: JSONValue]]) -> [String: [String: JSONValue]] {
    if overrides.isEmpty { return [:] }
    let sources = Set(editorElements.map(\.source))
    return overrides.filter { sources.contains($0.key) }
  }

  /// The node at a layout-box path such as `0.1.2` (the root is `0`).
  public func node(at path: String) -> RenderNode? {
    var node = self
    for index in path.split(separator: ".").dropFirst() {
      guard let index = Int(index), node.children.indices.contains(index) else { return nil }
      node = node.children[index]
    }
    return node
  }
}

#if os(macOS) || os(Linux)
/// Runs a tool on a desktop or server host.
public enum Subprocess {
  private static let lock = NSLock()
  private struct Child {
    let process: Process
    let completed: DispatchGroup
  }
  nonisolated(unsafe) private static var children: [ObjectIdentifier: Child] = [:]
  nonisolated(unsafe) private static var cancelled = false
  package static var isCancelled: Bool { lock.withLock { cancelled } }

  package static func start(_ process: Process) throws {
    try lock.withLock {
      guard !cancelled else { throw MotionError("Render cancelled") }
      let completed = DispatchGroup()
      completed.enter()
      process.terminationHandler = { _ in completed.leave() }
      do { try process.run() } catch {
        completed.leave()
        throw error
      }
      children[ObjectIdentifier(process)] = Child(process: process, completed: completed)
    }
  }

  /// Join the registered child even if it exited before the caller finished draining its pipe.
  /// This also works on Linux threads that do not run a Foundation run loop.
  package static func wait(_ process: Process) {
    let completed = lock.withLock { children[ObjectIdentifier(process)]?.completed }
    completed?.wait()
    lock.withLock { children[ObjectIdentifier(process)] = nil }
  }

  /// Called on a dispatch queue, outside the POSIX signal handler. Killing the child also
  /// releases writers blocked in the encoder pipe and readers waiting for decoder output.
  package static func cancelAll() {
    lock.withLock {
      cancelled = true
      for child in children.values where child.process.isRunning { kill(child.process.processIdentifier, SIGKILL) }
    }
  }

  @discardableResult
  public static func run(_ executable: String, _ arguments: [String], directory: URL? = nil) throws
    -> Data {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/env")
    process.arguments = [executable] + arguments
    process.currentDirectoryURL = directory
    let output = Pipe()
    process.standardOutput = output
    // Inherit stderr so compiler/encoder errors remain visible and cannot fill a pipe.
    try start(process)
    let data = output.fileHandleForReading.readDataToEndOfFile()
    wait(process)
    guard process.terminationStatus == 0 else {
      throw MotionError("\(executable) exited with status \(process.terminationStatus)")
    }
    return data
  }
}

#endif

public struct Diagnostic: Codable, Sendable {
  public let rule: String
  public let file: String
  public let line: Int
  public let col: Int
  public let message: String
}
