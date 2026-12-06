import Foundation
import MotionCompiler
import MotionRuntime
import SkiaKit
import Testing

private let fixtures = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
  .appendingPathComponent("headless")

@Test func runtimeDecodesTextAndResponseBodiesAndValidatesBase64() throws {
  let bundle = try Compiler().compile(project: fixtures.appendingPathComponent("web-globals"), entry: "src/index.tsx")
  let runtime = try Runtime(bundle: bundle)
  let composition = try #require(runtime.compositions().first)
  let frame = try runtime.frame(composition: composition, number: 0)
  let text = try #require(frame.children.first?.children.first?.text)
  let results = try JSONDecoder().decode([String: String].self, from: Data(text.utf8))
  #expect(results == [
    "encoded": "65,195,169,240,159,140,141", "decoded": "Aé🌍", "malformed": "�",
    "responseText": "Aé🌍", "responseJSON": "雪",
    "base64": "AID/", "binary": "0,128,255",
    "invalidAtob": "Invalid base64", "invalidBtoa": "btoa requires Latin-1 input",
  ])
}

@Test func drawsShapeAndSuppliedGlyphInMemory() throws {
  let canvas = try Canvas(width: 64, height: 32)
  canvas.clear()
  canvas.rectangle(x: 2, y: 4, width: 8, height: 8, radius: 0, color: 0xFFFF_0000)
  let fonts = FontCollection()
  try fonts.loadProjectFonts(in: fixtures.appendingPathComponent("media/public"))
  let glyph = fonts.paragraph(runs: [TextRun("X", family: "Fixture Sans", size: 12, color: 0xFFFF_FFFF)])
  glyph.layout(width: 24)
  canvas.paragraph(glyph, x: 32, y: 4)
  let pixels = try canvas.rgba()
  func color(_ x: Int, _ y: Int) -> [UInt8] {
    let offset = (y * 64 + x) * 4
    return Array(pixels[offset..<offset + 4])
  }
  #expect(color(4, 6) == [255, 0, 0, 255])
  #expect(color(12, 6) == [0, 0, 0, 0])
  #expect(color(37, 10) == [255, 255, 255, 255])
  #expect(color(47, 10) == [0, 0, 0, 0])
}

@Test func fixedFramesMatchReferenceDrawingInstructions() throws {
  let bundle = try Compiler().compile(project: fixtures.appendingPathComponent("frames"), entry: "src/index.tsx")
  let runtime = try Runtime(bundle: bundle)
  let composition = try #require(runtime.compositions().first)
  #expect(composition.id == "MovingSquare")
  for frame in [2, 0, 1] {
    let tree = try runtime.frame(composition: composition, number: frame, props: #"{"color":"lime"}"#)
    let background = try #require(tree.children.first)
    let square = try #require(background.children.first)
    #expect(background.style["backgroundColor"] == .string("black"))
    #expect(square.type == "div" && square.children.isEmpty)
    #expect(square.style == ["position": .string("absolute"), "top": .number(8), "left": .number(Double(8 + 32 * frame)),
                             "width": .number(16), "height": .number(16), "backgroundColor": .string("lime")])
  }
}

#if os(Linux)
@Test func interruptsSynchronousJavaScript() throws {
  #expect(throws: (any Error).self) { _ = try Runtime(bundle: "while (true) {}", timeoutInMilliseconds: 150) }
}
#endif
