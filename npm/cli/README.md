# MotionSwift CLI

Render a supported composition on Apple Silicon or on an Ubuntu 24.04 amd64 or arm64 worker.

```sh
npx @motionswift/cli render src/index.ts MyVideo out/video.mp4
```

The platform package includes the renderer, compiler and media tools. Linux uses Skia CPU rendering and software encoding with glibc. Install the [Ubuntu runtime packages and project fonts](https://github.com/rxtech-lab/MotionSwift/blob/main/docs/npm-release.md#linux-build-jobs) before rendering. The packaged manifest records the measured minimum glibc or macOS version.

```sh
npx @motionswift/cli list
npx @motionswift/cli check
npx @motionswift/cli render MyVideo out/video.mp4 --props=./props.json
npx @motionswift/cli render MyVideo out/video.mp4 --props='{"title":"Hello"}'
```

Entry discovery covers standard Remotion entry files. For a custom entry point, supply its path explicitly. Paths are relative to the project root. MotionSwift uses its own compiler and supports a [subset of Remotion, HTML and CSS](https://github.com/rxtech-lab/MotionSwift/blob/main/docs/compatibility.md). The `check` command checks types and renders the first frame of each composition. A full export also exercises later frames.

For repeatable builds, install the CLI with `npm install --save-dev --save-exact @motionswift/cli` and use `motionswift render` in a package script.
