#!/usr/bin/env bash
set -euo pipefail
case ${1:?Expected amd64 or arm64} in
  amd64) machine=x86_64; elf='Advanced Micro Devices X86-64';;
  arm64) machine=aarch64; elf=AArch64;;
  *) exit 2;;
esac
uname -m
dpkg --print-architecture
[[ $(uname -m) == "$machine" && $(dpkg --print-architecture) == "$1" ]]
[[ -z ${DISPLAY:-} && -z ${WAYLAND_DISPLAY:-} && ! -e /tmp/.X11-unix && ! -e /dev/dri && ! -e /dev/nvidia0 ]]
make native
# This check exercises Skia and the supplied font before executing any composition.
swift test -c release --no-parallel --filter drawsShapeAndSuppliedGlyphInMemory
make compiler
swift build -c release --product motionswift
bin=$(swift build -c release --show-bin-path)
readelf -h "$bin/motionswift" | grep -F "$elf"
swift test -c release --no-parallel
node scripts/test-headless.mjs native "$bin/motionswift" tests/headless
# Preserve the same release executable and SwiftPM resources for the native packaging job.
mkdir -p .build/linux-products
cp .build/checkouts/yoga/LICENSE .build/linux-products/Yoga-LICENSE
tar -C "$bin" -cf .build/linux-products/products.tar motionswift MotionSwift_{MotionCompiler,MotionPortable,MotionRuntime}.resources \
  -C "$PWD/.build/linux-products" Yoga-LICENSE
