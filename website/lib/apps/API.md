GET /api/apps → signed-in owner’s app list and latest private versions; GET /api/apps?app=<id> → owned draft, saved versions and active links.
POST /api/apps → create or append a validated immutable version. POST /api/apps/<version>/share → create a revocable link; DELETE with ?link= revokes it.
POST /api/apps/<version>/publication → submit that exact version; DELETE withdraws its public listing. GET /api/apps/examples → approved listings.
GET /api/apps/github?requestId=<id>&username=<login>[&year=<year>] → public profile or contribution calendar. Echo the request ID and canonical inputs.
GET /api/apps/<version>/soundtrack?share=<token> or &public=1 → read the version’s pinned soundtrack after the matching access check.
The Year Wrap alias `/apps/github-year-wrap` redirects to its latest approved immutable revision. Gallery links and public soundtrack URLs use that revision ID. Withdrawn public revisions and their public soundtrack return 404. The stored soundtrack includes its S3 bucket, key, VersionId, and timeline schedule. The alias is never accepted as a soundtrack ID.
