#!/usr/bin/env bash
set -euo pipefail
archives=$(cd "${1:?Usage: test-npm-cli.sh ARCHIVES VERSION FIXTURES}" && pwd)
version=${2:?Missing version}
fixtures=$(cd "${3:?Missing fixtures}" && pwd)
scripts=$(cd "$(dirname "$0")" && pwd)
node "$scripts/npm-archives.mjs" verify "$archives" "$version"
temp=$(mktemp -d)
node "$scripts/npm-test-registry.mjs" "$temp/registry" "$archives"/*.tgz &
registry_pid=$!
trap 'kill "$registry_pid" 2>/dev/null || true; wait "$registry_pid" 2>/dev/null || true; rm -rf "$temp"' EXIT
for ((attempt=0; attempt<300; attempt++)); do
  [[ -s "$temp/registry" ]] && break
  kill -0 "$registry_pid"
  sleep 0.1
done
test -s "$temp/registry"
mkdir -p "$temp/project" "$temp/bin"
for tool in node npm npx; do ln -s "$(command -v "$tool")" "$temp/bin/$tool"; done
export PATH="$temp/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export npm_config_cache="$temp/npm-cache" npm_config_audit=false npm_config_fund=false npm_config_yes=true
export npm_config_registry
npm_config_registry=$(cat "$temp/registry")
cd "$temp/project"
echo '{"name":"existing-motion-project","version":"1.0.0","private":true}' > package.json
if [[ $(uname -s) == Linux ]]; then
  for tool in swift swiftc rustc cargo ffmpeg ffprobe; do
    if command -v "$tool" >/dev/null; then echo "Unexpected system tool: $tool" >&2; exit 1; fi
  done
  [[ ! -e /dev/dri && ! -e /dev/nvidia0 && ! -e /tmp/.X11-unix && -z ${DISPLAY:-} && -z ${WAYLAND_DISPLAY:-} ]]
fi
npm install --include=optional --save-exact "@motionswift/cli@$version"
test "$(npx --offline @motionswift/cli --version)" = "$version"
node "$scripts/check-native-install.mjs" "$PWD" "$version"
native="node_modules/@motionswift/cli-$(node -p 'process.platform + "-" + process.arch')"
helpers="$PWD/$native/payload/helpers"
node "$scripts/test-headless.mjs" install npx "$fixtures" "$helpers/ffmpeg" "$helpers/ffprobe"
mv "$native" "$temp/removed-native"
if npx --offline @motionswift/cli list 2> "$temp/error"; then exit 1; fi
grep -F -- '--include=optional' "$temp/error"
