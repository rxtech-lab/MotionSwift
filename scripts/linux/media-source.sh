#!/usr/bin/env bash
# Include the source and packaging for the exact Ubuntu ffmpeg/ffprobe binaries distributed.
set -euo pipefail
directory=/usr/local/share/motionswift/ffmpeg-source
mkdir -p "$directory"
cd "$directory"
apt-get update -qq
version=$(dpkg-query -W -f='${source:Version}' ffmpeg)
apt-get source --download-only "ffmpeg=$version"
test -s "$(find . -name '*.dsc' -print -quit)"
