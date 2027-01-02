#!/bin/bash
set -euo pipefail
cd "$1"
: "${FLOWCY_EXTENSION_TOKEN:?Publisher key required}"
base=https://www.flowcy.dev/api/v1
api="$base/admin/extensions/releases"
digest=$(sha256sum MotionSwift.zip | cut -d' ' -f1)
test "$digest" = "$(jq -r .sha256 signature.json)"
test "$(jq -r .id signature.json)" = app.rxlab.extensions.motionswift
post() {
  curl -fsS --proto '=https' -H @- \
    -H 'Content-Type: application/json' -d "$2" "$api$1" <<< "Authorization: Bearer $FLOWCY_EXTENSION_TOKEN"
}
if [[ -n ${ACCEPTED_SHA256:-} ]]; then test "$ACCEPTED_SHA256" = "$digest"; fi
response=$(post "" "$(jq -s '.[0] * .[1]' metadata.json signature.json)")
if jq -e '.alreadyPublished' <<< "$response" >/dev/null; then
  id=$(jq -er .release.releaseId <<< "$response")
else
  id=$(jq -er .releaseId <<< "$response")
  curl -fsS --proto '=https' -H 'Content-Type: application/zip' --upload-file MotionSwift.zip "$(jq -er .uploadUrl <<< "$response")"
  response=$(post "/$id/confirm" '{}')
fi
test "$(jq -er .release.sha256 <<< "$response")" = "$digest"
# Only the separate acceptance workflow promotes pre-certificate candidates.
if [[ -n ${ACCEPTED_SHA256:-} ]]; then
  response=$(post "/$id/promote" "$(jq '{sha256}' signature.json)")
fi
if ! jq -e --arg digest "$digest" '.release.releaseStatus == "published" and .release.sha256 == $digest' <<< "$response" >/dev/null; then
  echo "Release $id is not published with the expected digest. Check Flowcy automatic publishing." >&2
  exit 1
fi
version=$(jq -er .version signature.json)
curl -fsSL --proto '=https' --retry 3 "$base/extensions/app.rxlab.extensions.motionswift/releases/$version/download?marketplace=1" -o public.zip
test "$digest" = "$(sha256sum public.zip | cut -d' ' -f1)"
echo "Verified published MotionSwift $version ($id) SHA-256 $digest"
