#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${RXCODE_CLI:?Set RXCODE_CLI to the pinned rxcode-extension binary}"
[[ $(uname -m) == arm64 ]]
out=$1
version=$2
signer=${SIGNING_CERTIFICATE_NAME:--}
if [[ -n ${EXTENSION_PRIVATE_KEY:-} && "$signer" == - ]]; then
  echo "A release signing key requires a Developer ID identity." >&2
  exit 1
fi
mkdir -p "$out"
stage=$(mktemp -d "$out/stage.XXXXXX")
trap 'rm -rf "$stage"' EXIT
cp -R RxCodeExtension "$stage/source"
jq --arg v "$version" '.version=$v' RxCodeExtension/extension.json > "$stage/source/extension.json"
app="$stage/MotionSwift.app"
"$RXCODE_CLI" build "$stage/source" --output "$app"
service="$app/Contents/Extensions/Service.appex"
bin="$service/Contents/Resources/Renderer"
mkdir -p "$bin"
export PKG_CONFIG_PATH="$PWD/native/pkgconfig:${PKG_CONFIG_PATH:-}"
swift build -c release --product motionswift
products=$(swift build -c release --show-bin-path)
cp "$products/motionswift" "$bin/"
cp LICENSE "$bin/"
for module in MotionPortable MotionRuntime; do
  ditto "$products/MotionSwift_$module.bundle" "$bin/MotionSwift_$module.bundle"
done
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=scripts python3 - "$bin" <<'PY'
import shutil, sys
from pathlib import Path
from media_tools import relocate_media_tools
root = Path(sys.argv[1])
relocate_media_tools({tool: Path(shutil.which(tool)) for tool in ("ffmpeg","ffprobe")},
                     root, root/"lib", root/"notices")
PY
options=(--force --sign "$signer" --options runtime)
if [[ "$signer" == - ]]; then options+=(--timestamp=none); else options+=(--timestamp); fi
for file in "$bin"/lib/*.dylib "$bin"/{ffmpeg,ffprobe,motionswift}; do
  lipo "$file" -verify_arch arm64
  if [[ "$signer" == - ]]; then codesign -f -s - "$file"; else codesign "${options[@]}" "$file"; fi
done
codesign "${options[@]}" --preserve-metadata=entitlements "$service"
codesign "${options[@]}" "$app"
if [[ "$signer" != - ]]; then
  # Match RxCode's installation check before reserving an immutable candidate version.
  requirement='=anchor apple generic and certificate leaf[subject.OU] = "T7GYB573Y6" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists'
  for bundle in "$service" "$app"; do
    codesign --verify --all-architectures --strict --deep -R "$requirement" "$bundle"
  done
  ditto -c -k --norsrc --keepParent "$app" "$stage/notary.zip"
  xcrun notarytool submit "$stage/notary.zip" --apple-id "$APPLE_ID" --password "$APPLE_ID_PWD" --team-id "$APPLE_TEAM_ID" --wait
  xcrun stapler staple "$app"
  xcrun stapler validate "$app"
fi
"$RXCODE_CLI" package "$app" --output "$out/MotionSwift.zip" > "$out/metadata.json"
if [[ -z ${EXTENSION_PRIVATE_KEY:-} ]]; then
  [[ "$signer" == - ]]
  keys=$("$RXCODE_CLI" keygen)
  export EXTENSION_PRIVATE_KEY=$(jq -r .privateKey <<< "$keys")
  export EXTENSION_KEY_ID=fixture
  jq '{fixture:.publicKey}' <<< "$keys" > "$out/keys.json"
fi
"$RXCODE_CLI" sign --metadata "$out/metadata.json" --key-env EXTENSION_PRIVATE_KEY --key-id "$EXTENSION_KEY_ID" --output "$out/signature.json"
if [[ -f "$out/keys.json" ]]; then
  "$RXCODE_CLI" verify --archive "$out/MotionSwift.zip" --envelope "$out/signature.json" --keys "$out/keys.json"
fi
unzip -l "$out/MotionSwift.zip" | tail -1
wc -c "$out/MotionSwift.zip"
