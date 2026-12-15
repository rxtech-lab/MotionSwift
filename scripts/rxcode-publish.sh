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
  curl -fsS --proto '=https' -H "Authorization: Bearer $FLOWCY_EXTENSION_TOKEN" \
    -H 'Content-Type: application/json' -d "$2" "$api$1"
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
echo "Verified release $id SHA-256 $digest"
if [[ -n ${ACCEPTED_SHA256:-} ]]; then
  post "/$id/promote" "$(jq '{sha256}' signature.json)" | jq -e '.release.releaseStatus == "published"'
  version=$(jq -er .version signature.json)
  curl -fsSL --proto '=https' "$base/extensions/app.rxlab.extensions.motionswift/releases/$version/download?marketplace=1" -o public.zip
  echo "$digest  public.zip" | sha256sum --check
fi
