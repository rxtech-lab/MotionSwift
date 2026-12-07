import Foundation
import MotionCore

/// The CLI publishes a linked-bundle sample even if loading that bundle subsequently fails.
package func compileAndLoad<Loaded>(
  timingFile: URL?, now: () -> UInt64 = { DispatchTime.now().uptimeNanoseconds },
  compile: () throws -> String, load: (String) throws -> Loaded
) throws -> (bundle: String, runtime: Loaded) {
  let bundle: String
  if let timingFile {
    let start = now()
    do {
      bundle = try compile()
    } catch {
      throw MotionError("Compilation failed: \(error)")
    }
    let elapsed = now() - start
    let sample = ["compileMs": Double(elapsed) / 1_000_000]
    try JSONEncoder().encode(sample).write(to: timingFile, options: .atomic)
  } else {
    bundle = try compile()
  }
  return (bundle, try load(bundle))
}
