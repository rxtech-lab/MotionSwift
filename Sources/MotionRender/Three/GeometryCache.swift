import MotionCore
import Metal

/// One renderer shares geometry across all of its passes. A scene with many small meshes
/// should not discard the entire working set every time it animates a geometry argument.
struct GeometryCache {
  private struct Entry {
    let mesh: GPUMesh
    let bytes: Int
    var lastUse: UInt64
  }

  private var entries: [Scene3D.Geometry: Entry] = [:]
  private var clock: UInt64 = 0
  private var bytes = 0
  private let budget: Int

  init(budget: Int = 96 << 20) {
    self.budget = budget
  }

  mutating func lookup(_ geometry: Scene3D.Geometry) -> GPUMesh? {
    guard let index = entries.index(forKey: geometry) else { return nil }
    clock &+= 1
    entries.values[index].lastUse = clock
    return entries.values[index].mesh
  }

  mutating func insert(_ mesh: GPUMesh, for geometry: Scene3D.Geometry) {
    let cost = mesh.positions.allocatedSize + mesh.normals.allocatedSize
      + mesh.uvs.allocatedSize + (mesh.indices?.allocatedSize ?? 0)
    guard cost <= budget else { return }
    if let old = entries.removeValue(forKey: geometry) { bytes -= old.bytes }
    // Trim in batches so continuously changing geometry doesn't sort the cache on every miss.
    if bytes + cost > budget {
      let target = min(budget - cost, budget * 3 / 4)
      for (key, entry) in entries.sorted(by: { $0.value.lastUse < $1.value.lastUse }) {
        entries.removeValue(forKey: key)
        bytes -= entry.bytes
        if bytes <= target { break }
      }
    }
    clock &+= 1
    entries[geometry] = Entry(mesh: mesh, bytes: cost, lastUse: clock)
    bytes += cost
  }
}
