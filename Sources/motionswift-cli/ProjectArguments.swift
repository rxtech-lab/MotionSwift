import Foundation
import MotionCore

extension Arguments {
  // Remotion's conventional entry points, in its documented discovery order.
  private static let conventionalEntries = [
    "src/index.ts", "src/index.tsx", "src/index.js", "src/index.mjs",
    "remotion/index.tsx", "remotion/index.ts", "remotion/index.js", "remotion/index.mjs",
    "src/remotion/index.tsx", "src/remotion/index.ts", "src/remotion/index.js", "src/remotion/index.mjs",
  ]

  mutating func resolveEntry(for command: String, in project: URL) throws -> String {
    let rendering = command == "render" || command == "still"
    let hasPositionalEntry: Bool
    if rendering {
      guard positional.count <= 3 else { throw MotionError("Expected [entry] <composition> [output]") }
      let extensions = ["ts", "tsx", "js", "jsx", "mts", "cts", "mjs", "cjs"]
      let firstExtension = positional.first.map { ($0 as NSString).pathExtension } ?? ""
      hasPositionalEntry = positional.count == 3 || (options["entry"] == nil && extensions.contains(firstExtension))
    } else {
      guard positional.count <= 1 else { throw MotionError("Expected \(command) [entry]") }
      hasPositionalEntry = !positional.isEmpty
    }
    var entry = options["entry"]
    if hasPositionalEntry {
      guard entry == nil else { throw MotionError("Entry specified both positionally and with --entry") }
      entry = positional.removeFirst()
    }
    func isFile(_ url: URL) -> Bool {
      var directory: ObjCBool = false
      return FileManager.default.fileExists(atPath: url.path, isDirectory: &directory) && !directory.boolValue
    }
    if let entry {
      let url = URL(fileURLWithPath: entry, relativeTo: project).standardizedFileURL
      let prefix = project.path.hasSuffix("/") ? project.path : project.path + "/"
      guard url.path.hasPrefix(prefix) else {
        throw MotionError("Entry \(entry) must be inside project \(project.path). Set --project to its project root.")
      }
      guard isFile(url) else { throw MotionError("Entry file does not exist: \(url.path)") }
      return String(url.path.dropFirst(prefix.count))
    }
    guard let detected = Self.conventionalEntries.first(where: { isFile(project.appendingPathComponent($0)) }) else {
      throw MotionError("No Remotion entry found in \(project.path). Pass the file that calls registerRoot() using --entry <file>.")
    }
    return detected
  }

  // File paths are relative to the caller's working directory, as in the original CLI.
  func inputProps() throws -> String {
    guard let value = options["props"] else { return "{}" }
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
    let json: String
    if trimmed.hasPrefix("{") || trimmed.hasPrefix("[") {
      json = trimmed
    } else {
      do {
        json = try String(contentsOfFile: value, encoding: .utf8)
      } catch {
        throw MotionError("Cannot read --props file \(value): \(error.localizedDescription)")
      }
    }
    let parsed: Any
    do {
      parsed = try JSONSerialization.jsonObject(with: Data(json.utf8), options: [.fragmentsAllowed])
    } catch {
      throw MotionError("Invalid JSON in --props: \(error.localizedDescription)")
    }
    guard parsed is [String: Any] else { throw MotionError("--props must contain a JSON object") }
    return json
  }
}
