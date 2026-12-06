#!/usr/bin/env bash
# Exercise the packed artifacts outside the checkout, with system tools and Node on PATH.
set -euo pipefail
if [[ $# != 2 ]]; then echo "Usage: $0 LAUNCHER.tgz PLATFORM.tgz" >&2; exit 2; fi
launcher=$(realpath "$1")
platform=$(realpath "$2")
temp=$(mktemp -d)
node "$(dirname "$0")/npm-test-registry.mjs" "$temp/registry" "$launcher" "$platform" &
registry_pid=$!
trap 'kill "$registry_pid" 2>/dev/null || true; wait "$registry_pid" 2>/dev/null || true; rm -rf "$temp"' EXIT
for ((attempt=0; attempt<300; attempt++)); do
  [[ -s "$temp/registry" ]] && break
  kill -0 "$registry_pid"
  sleep 0.1
done
test -s "$temp/registry"
mkdir -p "$temp/project/src" "$temp/bin"
ln -s "$(command -v node)" "$temp/bin/node"
ln -s "$(command -v npm)" "$temp/bin/npm"
ln -s "$(command -v npx)" "$temp/bin/npx"
export PATH="$temp/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export npm_config_cache="$temp/npm-cache"
export npm_config_registry
npm_config_registry=$(cat "$temp/registry")
export npm_config_audit=false npm_config_fund=false npm_config_yes=true
cd "$temp/project"
echo '{"name":"existing-remotion-project","version":"1.0.0","private":true}' > package.json
cat > src/index.tsx <<'TSX'
import {AbsoluteFill, Composition, registerRoot} from 'remotion';
const Clip = ({color}: {color: string}) => <AbsoluteFill style={{backgroundColor: color}} />;
const Root = () => <Composition id="Clip" component={Clip} width={64} height={48}
  durationInFrames={3} fps={24} defaultProps={{color: 'red'}} />;
registerRoot(Root);
TSX
npx @motionswift/cli render src/index.tsx Clip out/clip.mp4 --props='{"color":"lime"}'
npm install --save-exact @motionswift/cli
version=$(node -p "require('@motionswift/cli-darwin-arm64/package.json').version")
test "$(npx @motionswift/cli --version)" = "$version"
npx @motionswift/cli check
helpers="$PWD/node_modules/@motionswift/cli-darwin-arm64/payload/helpers"
test "$("$helpers/../motionswift" --version)" = "motionswift $version"
"$helpers/ffprobe" -v error -show_streams -of json out/clip.mp4 > streams.json
node <<'JS'
const assert = require('node:assert/strict');
const [video] = require('./streams.json').streams;
assert.equal(video.codec_name, 'h264');
assert.equal(video.width, 64);
assert.equal(video.height, 48);
assert.equal(video.nb_frames, '3');
assert.equal(video.r_frame_rate, '24/1');
JS
"$helpers/ffmpeg" -v error -i out/clip.mp4 -frames:v 1 -f rawvideo -pix_fmt rgb24 frame.rgb
node <<'JS'
const [r, g, b] = require('node:fs').readFileSync('frame.rgb');
require('node:assert/strict').ok(g > 230 && r < 20 && b < 20, `Expected lime from input props, got ${r}, ${g}, ${b}`);
JS
echo "Packed CLI $version rendered the expected H.264 video."
