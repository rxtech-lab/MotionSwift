import Foundation

// Private bridge format paired with sceneDelta in MotionRuntime/JavaScript/engine.js.
// The metadata includes the cameras, editor data and pass list, with empty object arrays.
// Paths are relative to the previous snapshot of each pass, starting with the main canvas.
private struct SceneDelta: Decodable {
  let metadata: Scene3D
  let edits: [[Edit]]

  struct Edit: Decodable {
    let path: [Int]
    let object: Scene3D.Object?
    let position: [Double]?
    let quaternion: [Double]?
    let scale: [Double]?
    let geometry: Scene3D.Geometry?
    let opacity: Double?

    func apply(to objects: inout [Scene3D.Object], at path: ArraySlice<Int>) throws {
      guard let index = path.first, objects.indices.contains(index) else {
        throw MotionError("Invalid ThreeCanvas object path")
      }
      if path.count > 1 {
        try apply(to: &objects[index].children, at: path.dropFirst())
      } else if let object {
        objects[index] = object
      } else {
        if let position { objects[index].position = position }
        if let quaternion { objects[index].quaternion = quaternion }
        if let scale { objects[index].scale = scale }
        if let geometry { objects[index].geometry = geometry }
        if let opacity { objects[index].material?.opacity = opacity }
      }
    }
  }
}

extension Scene3D {
  /// Copy on write keeps previously delivered frames immutable, including across seeks.
  package func applyingSceneDelta(_ json: String) throws -> Scene3D {
    let delta = try JSONDecoder().decode(SceneDelta.self, from: Data(json.utf8))
    var next = delta.metadata
    guard delta.edits.count == 1 + (textures?.count ?? 0),
          textures?.map(\.name) == next.textures?.map(\.name) else {
      throw MotionError("Mismatched ThreeCanvas passes")
    }
    func updated(_ previous: Scene3D, _ pass: Int) throws -> [Object] {
      var objects = previous.objects
      for edit in delta.edits[pass] {
        try edit.apply(to: &objects, at: edit.path[...])
      }
      return objects
    }
    next.objects = try updated(self, 0)
    if let textures, let headers = next.textures {
      next.textures = try headers.enumerated().map { index, header in
        var scene = header.scene
        scene.objects = try updated(textures[index].scene, index + 1)
        return RenderTexture(name: header.name, scene: scene)
      }
    }
    try next.validate()
    return next
  }
}
