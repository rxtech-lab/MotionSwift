#!/usr/bin/env bash
# Stage both packages with the same release version, including the Apple Silicon binaries.
set -euo pipefail
version=${1:?Usage: package-npm.sh VERSION OUTPUT_DIR}
out=${2:?Usage: package-npm.sh VERSION OUTPUT_DIR}
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?$ ]] || { echo "Invalid version: $version" >&2; exit 1; }
[[ "$(uname -sm)" == "Darwin arm64" ]] || { echo "Build the npm payload on an Apple Silicon Mac." >&2; exit 1; }
mkdir -p "$out"
out=$(cd "$out" && pwd)
[[ ! -e "$out/cli" && ! -e "$out/cli-darwin-arm64" ]] || { echo "Packages already exist in $out" >&2; exit 1; }
cd "$(dirname "$0")/.."
export PKG_CONFIG_PATH="$PWD/native/pkgconfig:${PKG_CONFIG_PATH:-}"
export PATH="$HOME/.cargo/bin:$PATH"
swift build -c release --product motionswift
bin=$(swift build -c release --show-bin-path)
stage=$(mktemp -d "$out/.staging.XXXXXX")
trap 'rm -rf "$stage"' EXIT
node scripts/stage-npm-launcher.mjs "$version" "$stage/cli"
python3 -B scripts/stage-npm-native.py "$version" "$stage/cli-darwin-arm64" "$bin"
mv "$stage/cli-darwin-arm64" "$out/cli-darwin-arm64"
mv "$stage/cli" "$out/cli"
