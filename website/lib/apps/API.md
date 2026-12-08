GET /api/apps → signed-in owner’s app list and latest private versions; GET /api/apps?app=<id> → owned draft, saved versions and active links.
POST /api/apps → create or append a validated immutable version. POST /api/apps/<version>/share → create a revocable link; DELETE with ?link= revokes it.
POST /api/apps/<version>/publication → submit that exact version; DELETE withdraws its public listing. GET /api/apps/examples → approved listings.
GET /api/apps/github?requestId=<id>&username=<login>[&year=<year>] → public profile or contribution calendar. Echo the request ID and canonical inputs.
GET /api/apps/<version>/soundtrack?share=<token> or &public=1 → read the version’s pinned soundtrack after the matching access check.
The Year Wrap alias `/apps/github-year-wrap` redirects to its latest approved immutable revision. Gallery links and public soundtrack URLs use that revision ID. Withdrawn public revisions and their public soundtrack return 404. The stored soundtrack includes its S3 bucket, key, VersionId, and timeline schedule. The alias is never accepted as a soundtrack ID.

The built-in example at `/examples/github-recap` uses a separate GitHub OAuth session.
The rxtech-lab OAuth app **MotionSwift GitHub Recap** uses two exact redirect URIs,
`http://localhost:3000/api/github-recap/callback` and
`https://www.motionswift.dev/api/github-recap/callback`. Set server-only
`GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in the local or Vercel Production
environment. The recap encrypts its session with the site's existing 32-byte base64
`EDITOR_SESSION_KEY`.

- GET /api/github-recap/sign-in?locale=en starts GitHub authorization with state and PKCE.
- GET /api/github-recap/callback exchanges the code, reads the GitHub login and redirects to the example.
- GET /api/github-recap/activity?year=2025 returns the session login, daily counts and GitHub intensity levels, contribution totals for commits, reviews, issues and pull requests, and up to three public repository spotlights. Repository cards include the primary language and current stars. Commit days count distinct contribution days in that repository. A signed-out visitor receives 401. Invalid years receive 400.
- POST /api/github-recap/sign-out clears the browser session. GitHub data and session responses use private, no-store caching.
