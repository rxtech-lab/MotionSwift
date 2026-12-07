# MotionSwift CLI

Render a supported composition from your project root on Apple Silicon or an Ubuntu 24.04 amd64 or arm64 worker. The launcher requires Node.js.

| Package manager | One-off render |
| --- | --- |
| npm | `npx @motionswift/cli render src/index.ts MyVideo out/video.mp4` |
| Bun | `bunx --package @motionswift/cli motionswift render src/index.ts MyVideo out/video.mp4` |
| pnpm | `pnpm --package=@motionswift/cli dlx motionswift render src/index.ts MyVideo out/video.mp4` |

The platform package includes the renderer, compiler and media tools. Linux uses Skia CPU rendering and software encoding with glibc. Install the [Ubuntu runtime packages and project fonts](https://github.com/rxtech-lab/MotionSwift/blob/main/docs/npm-release.md#linux-build-jobs) before rendering. The packaged manifest records the measured minimum glibc or macOS version.

Use the same package-manager prefix above to run `list`, `check` and other commands.

```sh
npx @motionswift/cli list
npx @motionswift/cli check
npx @motionswift/cli render MyVideo out/video.mp4 --props=./props.json
npx @motionswift/cli render MyVideo out/video.mp4 --props='{"title":"Hello"}'
```

Entry discovery covers standard Remotion entry files. For a custom entry point, supply its path explicitly. Paths are relative to the project root. MotionSwift uses its own compiler and supports a [subset of Remotion, HTML and CSS](https://github.com/rxtech-lab/MotionSwift/blob/main/docs/compatibility.md). The `check` command checks types and renders the first frame of each composition. A full export also exercises later frames.

## Migrate a Remotion project

MotionSwift reads the same entry file, composition IDs and props as Remotion, so migrating is a one-word change in `package.json`.

1. Install the CLI as an exact dev dependency so every machine and CI job renders with the same build.

   | Package manager | Install |
   | --- | --- |
   | npm | `npm install --save-dev --save-exact @motionswift/cli@1.3.0` |
   | Bun | `bun add --dev --exact @motionswift/cli@1.3.0` |
   | pnpm | `pnpm add --save-dev --save-exact @motionswift/cli@1.3.0` |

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
   +    "@motionswift/cli": "1.3.0"
      }
    }
   ```

3. Run `check` to type-check and render the first frame of every composition, then run `render`.

   | Package manager | Check | Render |
   | --- | --- | --- |
   | npm | `npm run check` | `npm run render` |
   | Bun | `bun run check` | `bun run render` |
   | pnpm | `pnpm run check` | `pnpm run render` |

| Remotion | MotionSwift |
| --- | --- |
| `remotion render <entry> <id> <out>` | `motionswift render <entry> <id> <out>` |
| `remotion still <entry> <id> <out> --frame=N` | `motionswift still <entry> <id> <out> --frame=N` |
| `remotion compositions <entry>` | `motionswift list <entry>` |
| `--props`, `--frames`, `--codec`, `--scale`, `--concurrency` | same flags |

`--codec` accepts `h264`, `hevc`, `prores` and `prores4444`. Run the launcher with `--help` for the complete option list. To compare both engines during the switch, keep the old script under another name, such as `"render:remotion": "remotion render src/index.ts MyVideo out/video.mp4"`.
