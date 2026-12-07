#!/usr/bin/env bash
# Resolve the launcher's optional native dependency from exactly these local tarballs.
set -euo pipefail
archives=$(cd "${1:?Missing archive directory}" && pwd)
version=${2:?Missing version}
project=${3:?Missing clean installation directory}
scripts=$(cd "$(dirname "$0")" && pwd)
scratch=$(mktemp -d)
node "$scripts/npm-test-registry.mjs" "$scratch/registry" "$archives"/*.tgz &
registry_pid=$!
trap 'kill "$registry_pid" 2>/dev/null || true; wait "$registry_pid" 2>/dev/null || true; rm -rf "$scratch"' EXIT
for ((attempt=0; attempt<300; attempt++)); do
  [[ -s "$scratch/registry" ]] && break
  kill -0 "$registry_pid"
  sleep 0.1
done
test -s "$scratch/registry"
mkdir "$project"
cd "$project"
echo '{"name":"existing-motion-project","version":"1.0.0","private":true}' > package.json
export npm_config_cache="$scratch/npm-cache" npm_config_audit=false npm_config_fund=false
export npm_config_registry
npm_config_registry=$(cat "$scratch/registry")
npm install --include=optional --save-exact "@motionswift/cli@$version"
test "$(node_modules/.bin/motionswift --version)" = "$version"
node "$scripts/check-native-install.mjs" "$PWD" "$version"
