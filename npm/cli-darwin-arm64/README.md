# MotionSwift for Apple Silicon

This version-matched runtime for Apple Silicon Macs ships as an optional dependency of `@motionswift/cli`. The `motionswift.minimumMacOS` field in the packaged manifest records the minimum system version of the included executables and libraries.

Install the launcher with `npm install @motionswift/cli`, `bun add @motionswift/cli`, or `pnpm add @motionswift/cli`. For command examples, see the [CLI README](https://www.npmjs.com/package/@motionswift/cli).

The payload includes the MotionSwift executable, compiler and renderer resources, FFmpeg and FFprobe. MotionSwift's original code uses the MIT license. See `ThirdParty/` and the bundled compiler resources for dependency licenses, build recipes and source references.
