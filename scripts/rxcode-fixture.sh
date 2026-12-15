#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=$1
stage=$(mktemp -d "$out/check.XXXXXX")
trap 'rm -rf "$stage"' EXIT
unzip -q "$out/MotionSwift.zip" -d "$stage"
bin="$stage/MotionSwift.app/Contents/Extensions/Service.appex/Contents/Resources/Renderer"
cp -R RxCodeExtension/Fixture "$stage/project"
mkdir "$stage/project/public"
export PATH="$bin:/usr/bin:/bin"
ffmpeg -loglevel error -f lavfi -i color=yellow:s=64x64 -frames:v 1 "$stage/project/public/badge.png"
ffmpeg -loglevel error -f lavfi -i sine=frequency=440:duration=1 "$stage/project/public/tone.wav"
RXCODE_PROGRESS=1 "$bin/motionswift" render --project "$stage/project" --entry index.tsx --compiler=portable Sample "$out/sample.mp4"
ffprobe -v error -show_streams -of json "$out/sample.mp4" | jq -e '
  any(.streams[]; .codec_type=="video" and .width==320 and .height==180 and (.duration|tonumber)==1)
  and any(.streams[]; .codec_type=="audio")'
ffmpeg -v error -i "$out/sample.mp4" -vf 'select=eq(n\,0)+eq(n\,20)' -fps_mode passthrough "$out/frame-%d.png"
test -s "$out/frame-2.png" && ! cmp -s "$out/frame-1.png" "$out/frame-2.png"
