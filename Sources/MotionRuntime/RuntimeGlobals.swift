import Foundation
#if os(Linux)
import FoundationNetworking
import MotionJavaScript
#else
import JavaScriptCore
#endif
import MotionCore

/// Host operations return values on the owning JS thread; URLSession callbacks never touch JSC.
enum RuntimeGlobals {
  static func install(in context: JSContext, timeout: TimeInterval) {
    let url: (String, String) -> [String: String] = { input, base in
      guard let value = URL(string: input, relativeTo: URL(string: base))?.absoluteURL,
        let parts = URLComponents(url: value, resolvingAgainstBaseURL: true), parts.scheme != nil else {
        return ["error": "Invalid URL: \(input)"]
      }
      return ["href": value.absoluteString, "protocol": (parts.scheme ?? "") + ":",
        "hostname": parts.host ?? "", "host": (parts.host ?? "") + (parts.port.map { ":\($0)" } ?? ""),
        "pathname": parts.percentEncodedPath, "search": parts.percentEncodedQuery.map { "?" + $0 } ?? "",
        "hash": parts.percentEncodedFragment.map { "#" + $0 } ?? "",
        "origin": "\(parts.scheme ?? "")://\(parts.host ?? "")\(parts.port.map { ":\($0)" } ?? "")"]
    }
    let encode: (String) -> [UInt8] = { Array($0.utf8) }
    // TextDecoder intentionally replaces malformed UTF-8 rather than failing.
    // swiftlint:disable:next optional_data_string_conversion
    let decode: ([UInt8]) -> String = { String(decoding: $0, as: UTF8.self) }
    let base64: (String, Bool) -> String? = { value, decoding in
      if decoding { return Data(base64Encoded: value).flatMap { String(bytes: $0, encoding: .isoLatin1) } }
      return value.data(using: .isoLatin1)?.base64EncodedString()
    }
    let fetch: (String, String, [String: String], String) -> [String: Any] = { address, method, headers, body in
      guard ProcessInfo.processInfo.environment["RXCODE_RENDER_DIRECTORY"] == nil else {
        return ["error": "Network requests are disabled during isolated rendering."]
      }
      guard let url = URL(string: address), ["http", "https"].contains(url.scheme ?? "") else {
        return ["error": "fetch requires an absolute HTTP(S) URL: \(address)"]
      }
      var request = URLRequest(url: url, timeoutInterval: timeout)
      request.httpMethod = method
      request.allHTTPHeaderFields = headers
      if !body.isEmpty { request.httpBody = Data(body.utf8) }
      let result = FetchResult()
      let semaphore = DispatchSemaphore(value: 0)
      let task = URLSession.shared.dataTask(with: request) { data, response, error in
        result.lock.withLock {
          if let error {
            result.value = ["error": "fetch \(address): \(error.localizedDescription)"]
          } else if let response = response as? HTTPURLResponse {
            result.value = ["status": response.statusCode, "url": response.url?.absoluteString ?? address,
              "headers": response.allHeaderFields.reduce(into: [String: String]()) {
                $0[String(describing: $1.key)] = String(describing: $1.value)
              },
              "body": Array(data ?? Data())]
          }
        }
        semaphore.signal()
      }
      task.resume()
      if semaphore.wait(timeout: .now() + timeout) == .timedOut {
        task.cancel()
        return ["error": "fetch \(address) timed out after \(timeout)s"]
      }
      return result.lock.withLock { result.value }
    }
    // @motionswift/map: provider availability and cached road/rail route geometry.
    let mapCapabilities: () -> String = { MapServices.capabilitiesJSON() }
    let mapRoute: (String) -> String = { MapServices.route($0) }
    #if os(Linux)
    context.install("__ms_url") { args in
      guard args.count == 2 else { return NSNull() }
      return url(args[0] as? String ?? "", args[1] as? String ?? "")
    }
    context.install("__ms_encode") { args in
      guard args.count == 1 else { return NSNull() }
      return encode(args[0] as? String ?? "")
    }
    context.install("__ms_decode") { args in
      guard args.count == 1, let numbers = args[0] as? [NSNumber] else { return NSNull() }
      return decode(numbers.map(\.uint8Value))
    }
    context.install("__ms_base64") { args in
      guard args.count == 2 else { return NSNull() }
      return base64(args[0] as? String ?? "", args[1] as? Bool ?? false) ?? NSNull()
    }
    context.install("__ms_fetch") { args in
      guard args.count == 4 else { return NSNull() }
      return fetch(args[0] as? String ?? "", args[1] as? String ?? "GET", args[2] as? [String: String] ?? [:],
                   args[3] as? String ?? "")
    }
    context.install("__ms_mapCapabilities") { _ in mapCapabilities() }
    context.install("__ms_mapRoute") { args in
      guard args.count == 1 else { return NSNull() }
      return mapRoute(args[0] as? String ?? "")
    }
    #else
    context.setObject(url as @convention(block) (String, String) -> [String: String], forKeyedSubscript: "__ms_url" as NSString)
    context.setObject(encode as @convention(block) (String) -> [UInt8], forKeyedSubscript: "__ms_encode" as NSString)
    context.setObject(decode as @convention(block) ([UInt8]) -> String, forKeyedSubscript: "__ms_decode" as NSString)
    context.setObject(base64 as @convention(block) (String, Bool) -> String?, forKeyedSubscript: "__ms_base64" as NSString)
    context.setObject(fetch as @convention(block) (String, String, [String: String], String) -> [String: Any],
                      forKeyedSubscript: "__ms_fetch" as NSString)
    context.setObject(mapCapabilities as @convention(block) () -> String, forKeyedSubscript: "__ms_mapCapabilities" as NSString)
    context.setObject(mapRoute as @convention(block) (String) -> String, forKeyedSubscript: "__ms_mapRoute" as NSString)
    #endif
    if let url = Bundle.module.url(forResource: "globals", withExtension: "js", subdirectory: "JavaScript"),
      let script = try? String(contentsOf: url, encoding: .utf8) { context.evaluateScript(script) }
  }
}

private final class FetchResult: @unchecked Sendable {
  let lock = NSLock()
  var value: [String: Any] = ["error": "fetch returned no response"]
}
