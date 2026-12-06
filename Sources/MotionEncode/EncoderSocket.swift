#if os(Linux)
import Foundation
import Glibc
import MotionCore

/// MSG_NOSIGNAL is per-write and keeps a broken encoder pipe from changing the host's signal handling.
final class EncoderSocket {
  let reader: FileHandle
  let fileHandleForWriting: FileHandle

  init() throws {
    var descriptors: [Int32] = [-1, -1]
    let flags = Int32(SOCK_STREAM.rawValue | SOCK_CLOEXEC.rawValue)
    guard socketpair(AF_UNIX, flags, 0, &descriptors) == 0 else { throw POSIXError(.init(rawValue: errno) ?? .EIO) }
    reader = FileHandle(fileDescriptor: descriptors[0], closeOnDealloc: true)
    fileHandleForWriting = FileHandle(fileDescriptor: descriptors[1], closeOnDealloc: true)
  }

  func write(_ data: Data) throws {
    try data.withUnsafeBytes { buffer in
      var offset = 0
      while offset < buffer.count {
        let count = send(fileHandleForWriting.fileDescriptor, buffer.baseAddress! + offset,
                         buffer.count - offset, Int32(MSG_NOSIGNAL))
        if count < 0 && errno == EINTR { continue }
        guard count > 0 else { throw POSIXError(.init(rawValue: errno) ?? .EPIPE) }
        offset += count
      }
    }
  }
}
#endif
