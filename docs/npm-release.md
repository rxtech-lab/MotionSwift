# Releasing the npm CLI

The npm launcher pins three optional native packages at its own exact version. npm selects `cli-darwin-arm64`, `cli-linux-x64` (amd64), or `cli-linux-arm64`. The Linux baseline is Ubuntu 24.04 with glibc.

## Linux build jobs

Install Node.js 22 or 24 and the following Ubuntu runtime packages. The distribution supplies the Swift libraries, FFmpeg and FFprobe executables, and native TypeScript and esbuild tools. Ubuntu supplies JavaScriptCoreGTK, Fontconfig, the FFmpeg shared libraries and codecs (including x264), libcurl and libxml2.

```sh
apt-get update
apt-get install -y --no-install-recommends \
  ca-certificates libjavascriptcoregtk-4.1-0 libfontconfig1 libavdevice60 libcurl4t64 libxml2
```

Both Ubuntu 24.04 candidates import `libjavascriptcoregtk-4.1.so.0` from the system and resolve Swift libraries from `$ORIGIN/lib`. The amd64 and arm64 package inspections found the same runtime libraries.

| Component | Bundled shared libraries |
| --- | --- |
| Swift | `libswiftCore`, `libswiftGlibc`, `libswiftSynchronization`, `libswift_Builtin_float`, `libswift_Concurrency`, `libswift_RegexParser`, `libswift_StringProcessing` |
| Foundation | `libFoundation`, `libFoundationEssentials`, `libFoundationInternationalization`, `libFoundationNetworking`, `lib_FoundationICU` |
| Dispatch | `libswiftDispatch`, `libdispatch`, `libBlocksRuntime` |

All entries above use the `.so` suffix. The first two Linux candidates both required glibc 2.38. Staging measures this again for each release.

Pin the released CLI with `npm install --save-dev --save-exact @motionswift/cli@VERSION` and commit the package lock. An Ubuntu build job with those runtime packages can then run the following from the project root.

```sh
npm ci --include=optional
npx --offline @motionswift/cli list src/index.tsx
npx --offline @motionswift/cli check src/index.tsx
npx --offline @motionswift/cli render src/index.tsx MyVideo out/video.mp4
```

Linux renders on a Skia raster surface and uses FFmpeg software encoding. Metal ThreeCanvas, VideoToolbox and Apple device commands require an Apple host. For reproducible video colors, tag the source's color matrix, primaries and transfer function. Untagged footage can look different between AVFoundation and FFmpeg.

To use a project font, include the file under `public/` and put an alias-to-path mapping in `public/fonts.json`, for example `{"Titles":"fonts/Title-Regular.ttf"}`. Use `fontFamily: 'Titles'` in the composition. Every renderer registers the same bytes before layout. A missing or unreadable declared file fails `check` and `render` with the family and path. Other family names use Skia's system fallback. Install suitable fonts or supply the project fonts on a minimal server.

## Candidate checks and artifacts

[Linux CLI](../.github/workflows/linux-cli.yml) runs on pull requests and is called by the [npm workflow](../.github/workflows/npm-publish.yml) on pushes and releases. Both jobs use GitHub-hosted Ubuntu 24.04 runners, verify the host and container architecture, run the shared Swift tests and invoke the release executable. A three-frame H.264 fixture checks presentation order. The media fixture compares stills to Apple CPU references at the project's 0.3% changed-pixel limit, checks the trimmed video and alpha samples, checks the supplied glyph and measures the audio cue. Cancellation and late FFmpeg failure must preserve an existing export. Keep both `Linux CLI (amd64)` and `Linux CLI (arm64)` in the required checks for main.

| Event | Version | Registry operation |
| --- | --- | --- |
| Branch or tag push | Latest stable GitHub Release, with leading `v` removed | Verify and dry-run all four archives |
| GitHub Release `released` | Event release tag | Sign the macOS payload, verify all archives, publish natives and then launcher |

The Linux build jobs pass their tested executable and SwiftPM resources to the two packaging jobs. Each pack job records an immutable artifact ID and a SHA-512 digest of the actual npm archive. Three downstream installs verify all four digests and the launcher's exact pins, then install from an isolated registry. Fresh Linux runtime containers mount only the archives and standalone test harness. They inspect the binaries, resolve their shared libraries and decode the entire test movie with the installed tools. The maximum imported glibc symbol version across the ELF payload is recorded in each package's `motionswift.minimumGlibc` field.

The GitHub-hosted publishing job repeats the digest and pin checks. An HTTP 404 permits publication and an existing version must have the same `dist.integrity`. After publishing the native packages it polls npm for all three verified versions before publishing the launcher, then confirms the launcher fingerprint. Each verification phase allows 15 minutes for npm to serve the version. Prereleases use `next`. If npm has accepted an upload and is still processing it, wait for that version to appear before using **Re-run failed jobs**. The repository's Actions retention setting controls when the original artifacts expire.

## Registry and signing setup

Both publish jobs use npm trusted publishing. In the npm settings for `@motionswift/cli`, `@motionswift/cli-darwin-arm64`, `@motionswift/cli-linux-x64`, `@motionswift/cli-linux-arm64`, and `@motionswift/wasm`, allow `npm publish` from GitHub Actions with organization `rxtech-lab`, repository `MotionSwift`, and workflow `npm-publish.yml`. Complete the first publish within two days of creating each trusted publisher configuration. [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)

For a new package name, sign in to npm as a maintainer and use `npm stage publish` with a separate prerelease version. npm creates a `0.0.0-stage` placeholder so you can configure its trusted publisher. The workflow can then publish the tested release version. [npm staged publishing](https://docs.npmjs.com/staged-publishing/)

The release creator uses `RELEASE_TOKEN` to generate downstream release events. The macOS release packaging job uses `BUILD_CERTIFICATE_BASE64`, `P12_PASSWORD`, and `SIGNING_CERTIFICATE_NAME` to sign the payload before packing.

Linux packages contain Ubuntu's unmodified FFmpeg and FFprobe executables built with GPL and libx264 support. Staging checks the build configuration, rejects a nonfree build, and includes the exact Ubuntu FFmpeg source archives, packaging patches, copyright file, GPL text and configuration in `ThirdParty/`. The shared codec libraries are installed from Ubuntu. Recheck source and license provenance if the tool provider changes. [FFmpeg licensing](https://ffmpeg.org/legal.html)

## Run the same checks locally

On native Ubuntu 24.04 with Docker, run the following from a clean candidate checkout. Use `arm64` on Arm and `amd64` on Intel or AMD. The build tools are confined to the build container.

```sh
docker build --target build -t motionswift-build -f scripts/linux/Dockerfile scripts/linux
docker run --rm -v "$PWD:/work" motionswift-build bash scripts/linux/check-build.sh "$(dpkg --print-architecture)"
```

On Apple Silicon, run `make compiler native`, `swift build -c release --product motionswift`, and `node scripts/test-headless.mjs native "$(swift build -c release --show-bin-path)/motionswift" tests/headless`. To pack the launcher and host payload in a fresh directory, use `bash scripts/package-npm.sh VERSION DIRECTORY` followed by `npm pack` for each staged directory. On Linux first run `bash scripts/linux/media-source.sh` inside the build image to collect the matching FFmpeg source.
