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

## Migrate a Remotion project

MotionSwift reads the same entry file, composition IDs and props as Remotion, so migrating is a one-word change in `package.json`.

1. Install the CLI as an exact dev dependency so every machine and CI job renders with the same build:

   ```sh
   npm install --save-dev --save-exact @motionswift/cli@1.2.2
   ```

2. Replace `remotion` with `motionswift` in the scripts that export media. Keep `remotion studio` for interactive previews.

   ```diff
    {
      "scripts": {
        "dev": "remotion studio",
   -    "render": "remotion render src/index.ts MyVideo out/video.mp4",
   -    "still": "remotion still src/index.ts MyVideo out/poster.png"
   +    "render": "motionswift render src/index.ts MyVideo out/video.mp4",
   +    "still": "motionswift still src/index.ts MyVideo out/poster.png --frame=0",
   +    "check": "motionswift check"
      },
      "devDependencies": {
        "remotion": "4.x",
   +    "@motionswift/cli": "1.2.2"
      }
    }
   ```

3. Run `npm run check` to type-check and render the first frame of every composition, then `npm run render`.

| Remotion | MotionSwift |
| --- | --- |
| `remotion render <entry> <id> <out>` | `motionswift render <entry> <id> <out>` |
| `remotion still <entry> <id> <out> --frame=N` | `motionswift still <entry> <id> <out> --frame=N` |
| `remotion compositions <entry>` | `motionswift list <entry>` |
| `--props`, `--frames`, `--codec`, `--scale`, `--concurrency` | same flags |

`--codec` accepts `h264`, `hevc`, `prores` and `prores4444`. Run `npx @motionswift/cli --help` for the complete option list. To compare both engines during the switch, keep the old script under another name, such as `"render:remotion": "remotion render src/index.ts MyVideo out/video.mp4"`.
