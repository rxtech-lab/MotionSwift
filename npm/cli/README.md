# MotionSwift CLI

Render supported Remotion compositions on an Apple Silicon Mac. From your existing project, with its dependencies installed, change the package name in your render command:

```sh
npx @motionswift/cli render src/index.ts MyVideo out/video.mp4
```

The package ships the native renderer, TypeScript compiler, and media tools. Use arm64 Node.js. Each platform package records its minimum macOS version in `motionswift.minimumMacOS`.

```sh
npx @motionswift/cli list
npx @motionswift/cli check
npx @motionswift/cli render MyVideo out/video.mp4 --props=./props.json
npx @motionswift/cli render MyVideo out/video.mp4 --props='{"title":"Hello"}' --backend=gpu
```

Entry discovery covers standard Remotion entry files. For a custom entry point, supply its path explicitly. Paths are relative to the project root. MotionSwift uses its own compiler and supports a [subset of Remotion, HTML and CSS](https://github.com/rxtech-lab/MotionSwift/blob/main/docs/compatibility.md). The `check` command checks types and renders the first frame of each composition. A full export also exercises later frames.

For repeatable builds, install the CLI with `npm install --save-dev --save-exact @motionswift/cli` and use `motionswift render` in a package script.
