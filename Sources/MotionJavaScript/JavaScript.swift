// The GTK distribution exports JavaScriptCore's C API. Keep each VM and all its
// protected values on the compiler/render worker that created them.
import CJavaScriptCore
import Foundation

private func withJSString<T>(_ value: String, _ body: (JSStringRef) -> T) -> T {
  let units = Array(value.utf16)
  let string = JSStringCreateWithCharacters(units, units.count)!
  defer { JSStringRelease(string) }
  return body(string)
}

private func swiftString(_ string: JSStringRef?) -> String? {
  guard let string else { return nil }
  defer { JSStringRelease(string) }
  let units = UnsafeBufferPointer(start: JSStringGetCharactersPtr(string), count: JSStringGetLength(string))
  return String(decoding: units, as: UTF16.self)
}

private func nativeValue(_ context: JSContextRef, _ value: JSValueRef) -> Any? {
  guard let json = swiftString(JSValueCreateJSONString(context, value, 0, nil)) else { return nil }
  return try? JSONSerialization.jsonObject(with: Data(json.utf8), options: .fragmentsAllowed)
}

private func scriptValue(_ context: JSContextRef, _ value: Any) -> JSValueRef? {
  if let string = value as? String { return withJSString(string) { JSValueMakeString(context, $0) } }
  guard let data = try? JSONSerialization.data(withJSONObject: value, options: .fragmentsAllowed),
        let json = String(data: data, encoding: .utf8) else { return nil }
  return withJSString(json) { JSValueMakeFromJSONString(context, $0) }
}

private final class VirtualMachine {
  let raw: JSGlobalContextRef
  private(set) var error: JSValueRef?

  init?() {
    guard let raw = JSGlobalContextCreate(nil) else { return nil }
    self.raw = raw
  }

  func setError(_ value: JSValueRef?) {
    if let value { JSValueProtect(raw, value) }
    if let error { JSValueUnprotect(raw, error) }
    error = value
  }

  deinit {
    setError(nil)
    JSGlobalContextRelease(raw)
  }
}

private final class HostFunction {
  let call: ([Any]) -> Any
  init(_ call: @escaping ([Any]) -> Any) { self.call = call }
}

public final class JSContext {
  private let vm: VirtualMachine
  public init?() {
    guard let vm = VirtualMachine() else { return nil }
    self.vm = vm
  }

  public func limitExecution(to seconds: TimeInterval) {
    JSContextGroupSetExecutionTimeLimit(JSContextGetGroup(vm.raw), seconds, nil, nil)
  }

  public var exception: JSValue? {
    get { vm.error.map { JSValue(vm, $0) } }
    set { vm.setError(newValue?.raw) }
  }

  @discardableResult
  public func evaluateScript(_ source: String, withSourceURL url: URL? = nil) -> JSValue? {
    var error: JSValueRef?
    let result = withJSString(source) { script in
      withJSString(url?.absoluteString ?? "") { location in
        JSEvaluateScript(vm.raw, script, nil, location, 1, &error)
      }
    }
    if let error { vm.setError(error) }
    return result.map { JSValue(vm, $0) }
  }

  public func objectForKeyedSubscript(_ key: String) -> JSValue? {
    JSValue(vm, JSContextGetGlobalObject(vm.raw)).forProperty(key)
  }

  private func setGlobal(_ key: String, value: JSValueRef) {
    var error: JSValueRef?
    withJSString(key) { JSObjectSetProperty(vm.raw, JSContextGetGlobalObject(vm.raw), $0, value, 0, &error) }
    if let error { vm.setError(error) }
  }

  public func setObject(_ object: Any, forKeyedSubscript key: NSString) {
    if let value = scriptValue(vm.raw, object) { setGlobal(key as String, value: value) }
  }

  public func install(_ name: String, _ body: @escaping ([Any]) -> Any) {
    var definition = kJSClassDefinitionEmpty
    definition.finalize = { object in
      if let state = JSObjectGetPrivate(object) { Unmanaged<HostFunction>.fromOpaque(state).release() }
    }
    definition.callAsFunction = { context, function, _, count, arguments, _ in
      guard let context, let state = JSObjectGetPrivate(function) else { return nil }
      let values = UnsafeBufferPointer(start: arguments, count: count).map { value in
        value.flatMap { nativeValue(context, $0) } ?? NSNull()
      }
      let result = Unmanaged<HostFunction>.fromOpaque(state).takeUnretainedValue().call(values)
      return scriptValue(context, result) ?? JSValueMakeNull(context)
    }
    let type = JSClassCreate(&definition)
    defer { JSClassRelease(type) }
    let function = JSObjectMake(vm.raw, type, Unmanaged.passRetained(HostFunction(body)).toOpaque())!
    setGlobal(name, value: function)
  }
}

public final class JSValue: CustomStringConvertible {
  private let vm: VirtualMachine
  fileprivate let raw: JSValueRef

  fileprivate init(_ vm: VirtualMachine, _ raw: JSValueRef) {
    self.vm = vm
    self.raw = raw
    JSValueProtect(vm.raw, raw)
  }
  deinit { JSValueUnprotect(vm.raw, raw) }

  public var isUndefined: Bool { JSValueIsUndefined(vm.raw, raw) }
  public var isNull: Bool { JSValueIsNull(vm.raw, raw) }
  public var isBoolean: Bool { JSValueIsBoolean(vm.raw, raw) }
  public var isNumber: Bool { JSValueIsNumber(vm.raw, raw) }
  public var isString: Bool { JSValueIsString(vm.raw, raw) }
  public var isObject: Bool { JSValueIsObject(vm.raw, raw) }
  public var isArray: Bool { JSValueIsArray(vm.raw, raw) }
  public var description: String { toString() ?? "undefined" }
  public func toBool() -> Bool { JSValueToBoolean(vm.raw, raw) }
  public func toDouble() -> Double { JSValueToNumber(vm.raw, raw, nil) }
  public func toInt32() -> Int32 {
    let number = toDouble()
    guard number.isFinite else { return 0 }
    return Int32(truncatingIfNeeded: Int64(number.rounded(.towardZero).truncatingRemainder(dividingBy: 4_294_967_296)))
  }
  public func toString() -> String! { swiftString(JSValueToStringCopy(vm.raw, raw, nil)) }
  public func toArray() -> [Any]? { nativeValue(vm.raw, raw) as? [Any] }
  public func toDictionary() -> [AnyHashable: Any]? { nativeValue(vm.raw, raw) as? [AnyHashable: Any] }

  private func result(_ body: (UnsafeMutablePointer<JSValueRef?>) -> JSValueRef?) -> JSValue? {
    var error: JSValueRef?
    let value = body(&error)
    if let error { vm.setError(error) }
    return value.map { JSValue(vm, $0) }
  }

  public func forProperty(_ key: String) -> JSValue! {
    guard isObject else { return nil }
    return result { error in withJSString(key) { JSObjectGetProperty(vm.raw, raw, $0, error) } }
  }

  public func atIndex(_ index: Int) -> JSValue! {
    result { JSObjectGetPropertyAtIndex(vm.raw, raw, UInt32(index), $0) }
  }

  public func call(withArguments arguments: [Any]) -> JSValue? {
    // Argument conversion can allocate and collect, so root every argument until the call returns.
    let values = arguments.compactMap { scriptValue(vm.raw, $0).map { JSValue(vm, $0) } }
    guard values.count == arguments.count else { return nil }
    return withExtendedLifetime(values) {
      result { JSObjectCallAsFunction(vm.raw, raw, nil, values.count, values.map { $0.raw }, $0) }
    }
  }
}
