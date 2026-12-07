# MotionSwift benchmarks

Run `npm ci` in `website/` with Node 22.13 or a later 22.x release. Set `TURSO_DATABASE_URL=file:benchmarks.db` locally, run `npm run migrate`, then `npm run dev`. History starts empty. The build copies the repository's README animation into `public/`.

## Publisher contract

The trusted publisher posts a version 1 JSON report (up to 2 MiB) to `/api/reports` using `Authorization: Bearer <BENCHMARK_UPLOAD_TOKEN>`. The repository, GitHub run ID and attempt identify an immutable report. A new report returns 201 with its permanent URL. Identical replays return 200 and the same URL. Conflicting replays return 409. Invalid credentials return 401, invalid report data returns 400 and oversized bodies return 413. All five suites carry an outcome. Timing values use `ms` or `s`. Only a measured value can be zero.

Under its per-PR writer lock, the publisher posts the current GitHub head, title, number, repository and update time to `/api/pulls` with the same credential. The response identifies the winning stored attempt for that head, or `null` while pending. No database credential is used by GitHub Actions.

## Deploy and verify

Set the Vercel project's root directory to `website` and enable **Include source files outside of the Root Directory in the Build Step**. Give Production and Preview separate Turso databases using `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`. Local configuration also accepts `DATABASE_URL` and `TURSO_TOKEN`. Vercel applies the versioned migrations before each build.

Set `BENCHMARK_SITE_URL` to the public production origin and `BENCHMARK_UPLOAD_TOKEN` to a dedicated random secret in Vercel Production. Configure the matching GitHub Actions secret, then set the repository variable `BENCHMARK_SITE_URL` after the deployment is healthy. Preview uploads, if enabled, use their own secret. Stable PR pages read the current head from GitHub. An optional server-side `GITHUB_READ_TOKEN` raises the GitHub API rate limit.

The **Publish benchmarks** workflow runs from the default branch. Its manual dispatch accepts the original benchmark run ID and attempt for replay. The raw `bench-results` artifact lasts 30 days and the attempt-specific report lasts 90 days. Temporary failures retry, and each comment reconciliation reads the current GitHub head and stored winner inside its per-PR concurrency group.

Run `npm test` for the collector, publisher and transaction checks. Run `npm run build`, install Chromium with `npx playwright install chromium`, then run `npm run test:browser` for the production HTTP and browser checks. The browser suite uses its own temporary database and local GitHub responses. `BROWSER_CHANNEL=chrome` uses an installed Chrome. Screenshots are written to `test-results/`. A summary database query emits `benchmark.summary.query` in server logs.
