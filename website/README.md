# MotionSwift benchmarks

Use Node 22.13 or a later 22.x release. From the repository root, run `rustup target add wasm32-unknown-unknown`, `node scripts/build-browser.mjs`, and `npm ci --prefix website` in that order. Set `TURSO_DATABASE_URL=file:benchmarks.db` locally, then run `npm run migrate` and `npm run dev` in `website/`. History starts empty. The build copies the repository's README animation into `public/`.

## Publisher contract

The trusted publisher posts a version 1 JSON report (up to 2 MiB) to `/api/reports` using `Authorization: Bearer <BENCHMARK_UPLOAD_TOKEN>`. The repository, GitHub run ID and attempt identify an immutable report. A new report returns 201 with its permanent URL. Identical replays return 200 and the same URL. Conflicting replays return 409. Invalid credentials return 401, invalid report data returns 400 and oversized bodies return 413. All five suites carry an outcome. Timing values use `ms` or `s`. Only a measured value can be zero.

Under its per-PR writer lock, the publisher posts the current GitHub head, title, number, repository and update time to `/api/pulls` with the same credential. The response identifies the winning stored attempt for that head, or `null` while pending.

## Deploy and verify

The **Deploy MotionSwift website** workflow compiles WASM and builds with `vercel build` on a GitHub-hosted Ubuntu 24.04 runner, then uploads the build output with `vercel deploy --prebuilt`. Pushes to `main` deploy to Production and other branch pushes deploy to Preview. Set the `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID` Actions variables. Set `VERCEL_OIDC_POLICY_ID` on each GitHub deployment environment to its project-scoped Vercel OIDC policy, with the Production policy restricted to `main`. Set the Vercel project's root directory to `website` and its **Ignored Build Step** to **Don't build anything**.

Configure `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in Vercel Production for runtime access and as secrets in the GitHub `production` environment for migrations. Restrict that GitHub environment to `main`. The workflow applies versioned migrations after testing the build and before uploading it. To enable benchmark reports and Flowcy sessions in Preview, configure a separate database in Vercel Preview and the GitHub `preview` environment. Preview deployments without a database can serve the landing page and local Studio. Local configuration also accepts `DATABASE_URL` and `TURSO_TOKEN`.

Set `BENCHMARK_SITE_URL` to the public production origin and `BENCHMARK_UPLOAD_TOKEN` to a dedicated random secret in Vercel Production. Configure the matching GitHub Actions secret, then set the repository variable `BENCHMARK_SITE_URL` after the deployment is healthy. Preview uploads, if enabled, use their own secret. Stable PR pages read the current head from GitHub. An optional server-side `GITHUB_READ_TOKEN` raises the GitHub API rate limit.

The **Publish benchmarks** workflow runs from the default branch after benchmark and PR observation runs. The PR observation workflow signals opens, pushes, reopens, and edits without a checkout or repository permissions. To replay a benchmark, dispatch **Publish benchmarks** with the original run ID and attempt. The raw `bench-results` artifact lasts 30 days and the attempt-specific report lasts 90 days. Temporary failures retry, and each comment reconciliation reads the current GitHub head and stored winner inside its per-PR concurrency group.

Run `npm test` for the collector, publisher and transaction checks. Run `npm run build`, install Chromium with `npx playwright install chromium`, then run `npm run test:browser` for the production HTTP and browser checks. The browser suite uses its own temporary database and local GitHub responses. `BROWSER_CHANNEL=chrome` uses an installed Chrome. Screenshots are written to `test-results/`. A summary database query emits `benchmark.summary.query` in server logs.

## Google Analytics

Set `NEXT_PUBLIC_GA_MEASUREMENT_ID` in `website/.env.local` and the Vercel Production environment to enable GA4. Localhost sends events in debug mode. Keep Enhanced Measurement off for the web stream because the site sends its own page views and action events. The integration reports Studio and Recap opens, install guide selections, command copies, downloads, and completed video exports. Reported page URLs omit query strings and replace private project and share IDs with fixed route names.

## Landing animation

The MotionSwift WebAssembly renderer draws the landing animation into a canvas in the browser. Its scene lives in `compositions/hero-scene.js`, and its captions come from the marketing translations. The normal website build copies the WASM renderer into `public/motionswift/`.

## Browser editor

Open `/video-studio` to create a personal copy of Pulse or Title, start a blank project, or reopen a saved project. The editor at `/editor/<id>` saves project revisions on this device and imports videos into IndexedDB. Clearing site data removes local projects and their media.

Flowcy sign-in uses the existing MotionSwift Studio OAuth client and website database. Migration `002_editor_sessions.sql` adds the pending sign-in and encrypted session tables. Migration `003_editor_session_refresh.sql` adds encrypted refresh credentials so Studio can renew Flowcy access during a 30-day browser session. Old sessions require a fresh sign-in when their original access token expires. Set the server-only `FLOWCY_CLIENT_ID`, `FLOWCY_CLIENT_SECRET`, `EDITOR_SESSION_KEY` (32 random bytes in base64) and `EDITOR_SITE_URL` (the exact origin). Register `/api/flowcy/callback` on each origin. Local development uses `http://localhost:3000` and the canonical website uses `https://www.motionswift.dev`.

The build copies the installed WASM package into `public/motionswift/<version>/`. After building the site, run `npm run test:editor` to exercise the gallery, preview, local recovery, WebMCP tools and a simulated Flowcy account. From the repository root, run `EDITOR_BROWSERS=chromium,webkit node website/test/package-smoke.mjs <absolute-archive-path>` to compare a clean production application against native CPU frames. The release workflow repeats this check against the exact public npm version.

### Configurable inspector settings

Use the Settings gear in the Video Studio inspector to configure controls for the current scene. Select an editable property and choose **Add to JSON** to insert a binding. In the JSON, choose a `TextField`, a `Slider` with `min`, `max` and `step`, or a `Choice` with labeled options. The controls can target the scene background or an editable layer property, including text. **Apply settings** commits the selected values as one undoable edit. The control layout and its bindings are saved with the scene.

## Studio WebMCP for coding agents

Use Google Chrome 150 or later, Node.js 22.13 or a later 22.x release, and a Studio build that includes WebMCP. Chrome DevTools MCP launches Chrome with WebMCP enabled and lets the agent call tools in the open editor tab. Use `http://localhost:3000` for local development or the HTTPS origin of your deployment. [Chrome DevTools WebMCP guide](https://developer.chrome.com/docs/devtools/agents/webmcp-debugging)

### Claude Code

Run this from the workspace where you use Claude Code.

```sh
claude mcp add --transport stdio --scope local motionswift-studio -- \
  npx -y chrome-devtools-mcp@latest --categoryExperimentalWebmcp --chromeArg=--enable-features=WebMCP
claude mcp list
```

Start a new Claude Code session after adding the server. [Claude Code MCP setup](https://code.claude.com/docs/en/mcp)

### Codex

```sh
codex mcp add motionswift-studio -- \
  npx -y chrome-devtools-mcp@latest --categoryExperimentalWebmcp --chromeArg=--enable-features=WebMCP
codex mcp list
```

Start a new Codex session after adding the server. In other stdio MCP clients, set the command to `npx` and use the same arguments from `-y` onward. [Codex MCP setup](https://developers.openai.com/codex/mcp)

### Use Studio from the agent

For a first run, start the local website using the instructions above and give the agent this prompt.

> Use Chrome DevTools MCP to open `http://localhost:3000/editor/new?example=Title`. List the WebMCP tools, then read the Remotion files and tell me how the title is rendered.

Call Studio tools through `execute_webmcp_tool` with the editor's `pageId`, the Studio `toolName`, and the arguments as a JSON string in `input`. To work on an existing project, open it from `/examples` in Chrome launched by the bridge. Projects are stored in the Chrome profile and site origin where they were created.

| Studio tool | Arguments and behavior |
| --- | --- |
| `motionswift_get_project` | `{}` inspects the playhead's scene. Pass `sceneId` to inspect another scene. The result includes scene IDs, frame ranges, the project revision, and save status. |
| `motionswift_read_files` | Read the selected scene's Remotion source files, entry module and composition ID. Pass `sceneId` to choose a scene or `paths` to read specific files. |
| `motionswift_edit_files` | Pass the `projectId`, `expectedRevision`, and `files` containing `{path, source}` entries. Use complete source text to replace or add a file and `null` to delete it. Pass `entry`, `composition`, or `sceneId` when changing those defaults. Studio compiles the batch before saving it as one undo step. |
| `motionswift_seek` | Pass `frame` as a zero-based project frame to pause playback and move the preview. |
| `motionswift_undo` | Pass `projectId` and `expectedRevision` to undo the latest edit in the editor tab. |

Supply the IDs and latest revision from the tool results when editing or undoing. Read the files before editing a title, then submit the updated JSX and any changed imports together. The Remotion source files dialog in the inspector shows the current file map. Use `motionswift_get_project` to confirm `saveStatus` is `saved` after an edit.

If the tool list is empty, verify the page is an open `/editor/<id>` project, then list again after the editor has loaded. If the bridge lacks `list_webmcp_tools`, check the MCP server arguments. If `document.modelContext` is missing in the editor's DevTools console, check Chrome's version and launch flags. [Chrome DevTools MCP configuration](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/configuration.md)

## Interactive App Studio

Open `/app-studio` and sign in with the same Flowcy account as Video Studio. Flowcy app generation uses the existing tool and subscription flow. Migration `004_interactive_apps.sql` adds the private library, immutable versions, revocable friend links, publication decisions and GitHub lookup cache. The version, its friend links and its public listing have separate lifecycles.

Configure the following server-only settings on the deployment:

| Setting | Purpose |
| --- | --- |
| `APP_GITHUB_TOKEN` | GitHub GraphQL credential scoped to public data. Use a credential without private repository access or the `read:user` scope. The existing `GITHUB_READ_TOKEN` is the fallback. |
| `APP_REVIEW_MODEL` | Vercel AI Gateway model ID capable of structured decisions and image input. Versions with audio also require audio input. Gateway uses the deployment's Vercel OIDC credentials. |
| `APP_REVIEW_POLICY_ID`, `APP_REVIEW_POLICY` | Approved policy revision and the harmful-content rules applied to listings and visitor content. Review remains pending when configuration or evidence is incomplete. |
| `APP_SOUNDTRACK_BUCKET`, `APP_WRAP_SOUNDTRACK_KEY`, `APP_WRAP_SOUNDTRACK_VERSION`, `AWS_REGION` | Licensed Year Wrap soundtrack in a versioned S3 bucket. The object needs an audio content type. The deployment's AWS credentials need `s3:GetObjectVersion` for the configured track. The provision command stores this bucket, key, VersionId and playback schedule with the revision. |

After migration, run `npm run provision:year-wrap` with the licensed soundtrack and publication review settings. The command reports the immutable version ID and decision. Only approved revisions appear at `/apps/github-year-wrap` and in Examples. Re-run with a new licensed object version to publish an update. Existing run URLs keep their original audio. Use `npm run provision:year-wrap -- --withdraw <version-id>` to withdraw a specific Year Wrap revision.

With Chromium and FFmpeg installed, run `npm run test:apps` after building the website. The browser suite uses separate owner and visitor sessions and local Flowcy, GitHub and S3 fixtures.
