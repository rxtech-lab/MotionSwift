import Foundation
#if os(Linux)
import COpenSSL
#else
import CryptoKit
#endif

public enum ContentDigest {
  public static func sha256(_ data: Data) -> String {
    #if os(Linux)
    var digest = [UInt8](repeating: 0, count: Int(SHA256_DIGEST_LENGTH))
    data.withUnsafeBytes { bytes in
      _ = SHA256(bytes.bindMemory(to: UInt8.self).baseAddress, bytes.count, &digest)
    }
    #else
    let digest = SHA256.hash(data: data)
    #endif
    return digest.map { String(format: "%02x", $0) }.joined()
  }
}
