#!/usr/bin/env python3
"""Relocate the showcase app's FFmpeg helper and update its deployment target."""
from pathlib import Path
import plistlib
import sys

from media_tools import minimum_macos, relocate_media_tools


def bundle(app, executable):
    contents = app / "Contents"
    binaries = relocate_media_tools({"ffmpeg": executable}, contents / "Helpers", contents / "Frameworks",
                                    contents / "Resources" / "ThirdParty")
    plist = contents / "Info.plist"
    info = plistlib.loads(plist.read_bytes())
    info["LSMinimumSystemVersion"] = minimum_macos([contents / "MacOS/motionswift-showcase", *binaries],
                                                   info["LSMinimumSystemVersion"])
    plist.write_bytes(plistlib.dumps(info))
    print(f"Bundled FFmpeg and {len(binaries) - 1} libraries")


if __name__ == "__main__":
    bundle(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve())
