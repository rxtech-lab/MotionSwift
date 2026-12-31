import Foundation
import Metal
import MotionCore

/// Uniform values are deliberately excluded from the program cache key.
struct ShaderSource: Hashable {
  let vertex: String
  let fragment: String

  let lit: Bool

  init(_ shader: Scene3D.Shader, lit: Bool) {
    self.lit = lit
    vertex = shader.vertexShader ?? """
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
      """
    fragment = shader.fragmentShader
  }
}

struct CompiledShader {
  let library: any MTLLibrary
  private let layout: ShaderLayout

  init(_ source: ShaderSource, device: any MTLDevice) throws {
    var layout = ShaderLayout()
    let vertex = source.lit ? "" : try ShaderParser(source.vertex, vertex: true).translate(&layout)
    let fragment = try ShaderParser(source.fragment, vertex: false, lit: source.lit).translate(&layout)
    let feeds = layout.textures.indices.map { ", texture2d<float> feed\($0) [[texture(\($0 + 3))]]" }.joined()
    self.layout = layout
    let options = MTLCompileOptions()
    options.preserveInvariance = true
    do {
      let metal = source.lit
        ? meshShader(arguments: ", constant float4 *params [[buffer(6)]]" + feeds, emissive: fragment)
        : scene3DShaderPrelude + """

        struct Output {
          float4 position [[position, invariant]];
          \(layout.fields.joined(separator: "\n"))
        };
        vertex Output scene3d_vertex(uint vid [[vertex_id]],
            const device packed_float3 *positions [[buffer(0)]],
            const device packed_float3 *normals [[buffer(1)]],
            constant ObjectUniforms &object [[buffer(2)]], constant FrameUniforms &frame [[buffer(3)]],
            const device packed_float2 *uvs [[buffer(4)]], constant float4 *params [[buffer(6)]]) {
          Output out = {};
          \(vertex)
          out.position.z = (out.position.z + out.position.w) * 0.5;
          out.position.y = -out.position.y;
          return out;
        }
        fragment float4 scene3d_fragment(Output in [[stage_in]],
            constant ObjectUniforms &object [[buffer(0)]], constant FrameUniforms &frame [[buffer(1)]],
            constant float4 *params [[buffer(6)]], sampler linearSampler [[sampler(0)]]
            \(feeds)) {
          float4 result = 0;
          \(fragment)
          return result;
        }
        """
      library = try device.makeLibrary(source: metal, options: options)
    } catch {
      throw MotionError("shaderMaterial compilation failed: \(error.localizedDescription)")
    }
  }

  func bind(_ values: [String: JSONValue], encoder: any MTLRenderCommandEncoder,
            texture: (String) -> (any MTLTexture)?) throws {
    var slots = [SIMD4<Float>](repeating: .zero, count: max(1, layout.parameters.count))
    for (index, parameter) in layout.parameters.enumerated() {
      let components: [Double]
      switch values[parameter.name] {
      case .number(let value): components = [value]
      case .array(let vector) where vector.allSatisfy({ $0.number != nil }): components = vector.compactMap(\.number)
      default: throw MotionError("Missing or invalid shader uniform \(parameter.name)")
      }
      guard components.count == parameter.size, components.allSatisfy({ Float($0).isFinite }) else {
        throw MotionError("Expected \(parameter.size) finite components for shader uniform \(parameter.name)")
      }
      for (channel, value) in components.enumerated() { slots[index][channel] = Float(value) }
    }
    slots.withUnsafeBytes { bytes in
      encoder.setVertexBytes(bytes.baseAddress!, length: bytes.count, index: 6)
      encoder.setFragmentBytes(bytes.baseAddress!, length: bytes.count, index: 6)
    }
    for (index, name) in layout.textures.enumerated() {
      guard let key = values[name]?.string, let resource = texture(key) else {
        throw MotionError("Expected a RenderTexture for sampler2D \(name)")
      }
      encoder.setFragmentTexture(resource, index: index + 3)
    }
  }
}

private struct ShaderLayout {
  var parameters: [(name: String, size: Int)] = []
  var textures: [String] = []
  var fields: [String] = []
  var varyings: [String: (type: String, index: Int)] = [:]

  mutating func uniform(_ name: String, size: Int) throws -> String {
    let index = parameters.firstIndex { $0.name == name } ?? parameters.count
    if index == parameters.count { parameters.append((name, size)) }
    guard index < 64, parameters[index].size == size, !textures.contains(name) else {
      throw MotionError("Too many uniforms or inconsistent declaration of \(name)")
    }
    return "params[\(index)]." + "xyzw".prefix(size)
  }
}

/// A straight-line GLSL ES subset. Only generated identifiers, numeric literals and
/// allow-listed operations reach Metal. Never splice arbitrary project source into MSL.
private final class ShaderParser {
  private static let sizes = ["float": 1, "vec2": 2, "vec3": 3, "vec4": 4]
  private static let functions: Set<String> = [
    "abs", "sin", "cos", "tan", "asin", "acos", "sqrt", "pow", "exp", "exp2", "log", "log2",
    "length", "distance", "dot", "cross", "normalize", "reflect", "refract", "min", "max", "mix",
    "clamp", "smoothstep", "step", "floor", "ceil", "fract", "sign"
  ]
  private static let tokenizer = try? NSRegularExpression(
    pattern: #"//[^\r\n]*|/\*[\s\S]*?\*/|[a-zA-Z_][a-zA-Z_0-9]*|(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?|\S"#)
  private let vertex: Bool
  private let tokens: [String]
  private var cursor = 0
  private var next: String { cursor < tokens.count ? tokens[cursor] : "" }
  private var variables: [String: String]
  private var targets: Set<String>
  private var samplers: [String: Int] = [:]
  private let output: String
  private let lit: Bool

  init(_ source: String, vertex: Bool, lit: Bool = false) throws {
    guard let tokenizer = Self.tokenizer else { throw MotionError("Invalid shader tokenizer") }
    self.lit = lit
    output = vertex ? "gl_Position" : (lit ? "totalEmissiveRadiance" : "gl_FragColor")
    self.vertex = vertex
    variables = vertex ? [
      "position": "float3(positions[vid])", "uv": "float2(uvs[vid])", "normal": "float3(normals[vid])",
      "projectionMatrix": "frame.projection", "modelViewMatrix": "object.modelView", "gl_Position": "out.position"
    ] : ["gl_FragColor": "result", "gl_FragCoord": "in.position"]
    if lit {
      variables = ["vAt": "in.uv", "vUv": "in.uv", "totalEmissiveRadiance": "totalEmissiveRadiance"]
    }
    targets = [output]
    let text = source as NSString
    tokens = tokenizer.matches(in: source, range: NSRange(location: 0, length: text.length)).compactMap {
      let token = text.substring(with: $0.range)
      return token.hasPrefix("//") || token.hasPrefix("/*") ? nil : token
    }
  }

  private func error(_ reason: String) -> MotionError {
    MotionError("shaderMaterial \(vertex ? "vertex" : "fragment") near '\(next)': \(reason)")
  }

  private func take() throws -> String {
    guard !next.isEmpty else { throw error("unexpected end of source") }
    defer { cursor += 1 }
    return next
  }

  private func accept(_ token: String) -> Bool {
    guard next == token else { return false }
    cursor += 1
    return true
  }

  private func expect(_ token: String) throws {
    guard accept(token) else { throw error("expected \(token)") }
  }

  private func identifier() throws -> String {
    guard let first = next.first, first.isLetter || first == "_", variables[next] == nil, samplers[next] == nil else {
      throw error("expected a new identifier")
    }
    return try take()
  }

  private func metalType(_ type: String) throws -> String {
    guard let size = Self.sizes[type] else { throw error("unsupported type \(type)") }
    return size == 1 ? "float" : "float\(size)"
  }

  private func declaration(_ layout: inout ShaderLayout) throws {
    let qualifier = try take()
    if ["highp", "mediump", "lowp"].contains(next) { cursor += 1 }
    let type = try take()
    if qualifier == "precision", type == "float" { return try expect(";") }
    let name = try identifier()
    try expect(";")
    if qualifier == "uniform" {
      if type == "sampler2D" {
        guard !vertex, layout.textures.count < 8, !layout.parameters.contains(where: { $0.name == name })
        else { throw error("expected at most eight fragment samplers") }
        samplers[name] = layout.textures.count
        layout.textures.append(name)
      } else {
        guard let size = Self.sizes[type] else { throw error("unsupported uniform type \(type)") }
        variables[name] = try layout.uniform(name, size: size)
      }
    } else if qualifier == "varying" || qualifier == (vertex ? "out" : "in") {
      if vertex {
        let index = layout.fields.count
        guard index < 16 else { throw error("too many varyings") }
        layout.fields.append(try "\(metalType(type)) field\(index);")
        layout.varyings[name] = (type, index)
        variables[name] = "out.field\(index)"
        targets.insert(name)
      } else {
        guard let field = layout.varyings[name], field.type == type else { throw error("unmatched varying \(name)") }
        variables[name] = "in.field\(field.index)"
      }
    } else {
      throw error("unsupported declaration \(qualifier)")
    }
  }

  func translate(_ layout: inout ShaderLayout) throws -> String {
    guard tokens.count <= 2048 else { throw error("shader token limit exceeded") }
    while !accept("void") { try declaration(&layout) }
    try expect("main")
    try expect("(")
    _ = accept("void")
    try expect(")")
    try expect("{")
    var body = [String]()
    var wroteOutput = false
    while !accept("}") {
      if !vertex, !lit, accept("#") {
        body.append(try chunk())
        continue
      }
      var prefix = ""
      let name: String
      if Self.sizes[next] != nil {
        prefix = try metalType(take()) + " "
        name = try identifier()
        variables[name] = "local\(body.count)"
        targets.insert(name)
      } else {
        name = try take()
      }
      guard targets.contains(name), let target = variables[name] else { throw error("invalid assignment to \(name)") }
      let suffix = prefix.isEmpty ? try swizzle() : ""
      try expect("=")
      body.append(try "\(prefix)\(target)\(suffix) = \(expression(0));")
      try expect(";")
      if name == output { wroteOutput = true }
    }
    guard next.isEmpty, wroteOutput else { throw error("expected one main function assigning \(output)") }
    return body.joined(separator: "\n")
  }

  private func chunk() throws -> String {
    try expect("include")
    try expect("<")
    let name = try take()
    try expect(">")
    switch name {
    case "colorspace_fragment": return "if (!frame.offscreen) result = sRGBTransferOETF(result);"
    case "tonemapping_fragment": return "if (frame.toneMapping && object.toneMapped) result.rgb = ACESFilmicToneMapping(result.rgb);"
    default: throw error("unsupported shader chunk \(name)")
    }
  }

  private func swizzle() throws -> String {
    guard accept(".") else { return "" }
    let mask = try take()
    guard mask.count <= 4, mask.allSatisfy({ "xyzw".contains($0) }) || mask.allSatisfy({ "rgba".contains($0) })
    else { throw error("invalid vector swizzle") }
    return "." + mask
  }

  private func expression(_ depth: Int) throws -> String {
    guard depth < 32 else { throw error("expression nesting limit exceeded") }
    var code = ""
    repeat {
      if !code.isEmpty { code += try " \(take()) " }
      if accept("-") { code += "-" }
      let token = try take()
      if token == "(" {
        code += try "(\(expression(depth + 1)))"
        try expect(")")
      } else if accept("(") {
        code += try call(token, depth + 1)
      } else if let variable = variables[token] {
        code += variable
      } else if let number = Float(token), number.isFinite {
        code += "\(number)f"
      } else {
        throw error("unsupported expression \(token)")
      }
      code += try swizzle()
    } while ["+", "-", "*", "/"].contains(next)
    return code
  }

  private func call(_ name: String, _ depth: Int) throws -> String {
    if name == "texture2D" || name == "texture" {
      guard let index = samplers[try take()] else { throw error("expected sampler2D") }
      try expect(",")
      let coords = try expression(depth)
      try expect(")")
      let sampler = lit ? "lutSampler" : "linearSampler"
      return "feed\(index).sample(\(sampler), \(coords))"
    }
    let function = Self.functions.contains(name) ? name : try metalType(name)
    var args: [String] = []
    repeat { args.append(try expression(depth)) } while accept(",")
    try expect(")")
    return "\(function)(\(args.joined(separator: ", ")))"
  }
}
