import Foundation
import MotionCore

extension FontCollection {
  /// Optional aliases shared by layout and painting in every worker for this project.
  public func loadProjectFonts(in directory: URL?) throws {
    guard let directory else { return }
    let manifest = directory.appendingPathComponent("fonts.json")
    guard FileManager.default.fileExists(atPath: manifest.path) else { return }
    let aliases: [String: String]
    do { aliases = try JSONDecoder().decode([String: String].self, from: Data(contentsOf: manifest)) } catch {
      throw MotionError("Cannot read font aliases from \(manifest.path): \(error)")
    }
    for (family, path) in aliases.sorted(by: { $0.key < $1.key }) {
      guard !family.isEmpty, !path.isEmpty, !path.hasPrefix("/"), !path.split(separator: "/").contains("..") else {
        throw MotionError("Invalid project font entry for '\(family)' in \(manifest.path)")
      }
      let file = directory.appendingPathComponent(path)
      do { try register(Data(contentsOf: file), family: family) } catch {
        throw MotionError("Cannot load font '\(family)' from \(file.path): \(error)")
      }
    }
  }
}
