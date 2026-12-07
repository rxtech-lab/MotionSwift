import Foundation
import MotionCompiler
import Testing

@Test func timingFileMeasuresOnlyCompilation() throws {
  let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
  defer { try? FileManager.default.removeItem(at: file) }
  func sample(compileExtra: UInt64, runtimeExtra: UInt64) throws -> Double? {
    var clock: UInt64 = 0
    _ = try compileAndLoad(timingFile: file, now: { clock }, compile: {
      clock += (20 + compileExtra) * 1_000_000
      return "linked bundle"
    }, load: { _ in clock += runtimeExtra * 1_000_000 })
    return try JSONDecoder().decode([String: Double].self, from: Data(contentsOf: file))["compileMs"]
  }
  #expect(try sample(compileExtra: 0, runtimeExtra: 0) == 20)
  #expect(try sample(compileExtra: 100, runtimeExtra: 0) == 120)
  #expect(try sample(compileExtra: 0, runtimeExtra: 100) == 20)
}
