#!/usr/bin/env bash
set -euo pipefail
version=${1:?Usage: package-npm.sh VERSION OUTPUT_DIR [cli|native|both] [PRODUCTS]}
out=${2:?Missing output directory}
selection=${3:-both}
[[ "$version" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?$ ]] || { echo "Invalid version: $version" >&2; exit 1; }
case "$selection" in cli|native|both) ;; *) exit 2;; esac
mkdir -p "$out"
out=$(cd "$out" && pwd)
cd "$(dirname "$0")/.."
stage=$(mktemp -d "$out/.staging.XXXXXX")
trap 'rm -rf "$stage"' EXIT
if [[ $selection != native ]]; then
  test ! -e "$out/cli"
  node scripts/stage-npm-launcher.mjs "$version" "$stage/cli"
fi
if [[ $selection != cli ]]; then
  platform=$(node -p 'process.platform + "-" + process.arch')
  case "$platform" in darwin-arm64|linux-x64|linux-arm64) ;; *) echo "Unsupported build host: $platform" >&2; exit 1;; esac
  test ! -e "$out/cli-$platform"
  products=${4:-}
  if [[ -z $products ]]; then
    swift build -c release --product motionswift
    products=$(swift build -c release --show-bin-path)
  fi
  python3 -B scripts/stage-npm-native.py "$version" "$stage/cli-$platform" "$products"
  mv "$stage/cli-$platform" "$out/"
fi
if [[ $selection != native ]]; then mv "$stage/cli" "$out/"; fi
