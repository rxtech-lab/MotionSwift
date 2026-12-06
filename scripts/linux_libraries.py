"""Stage Swift's actual ELF dependency closure, preserving Ubuntu's media ABI and license records."""
import json
from pathlib import Path
import re
import shutil
import subprocess


def output(*args):
    return subprocess.check_output(args, text=True)


def inspect_elf(files, arch):
    machine = {"x64": "Advanced Micro Devices X86-64", "arm64": "AArch64"}[arch]
    versions = set()
    for binary in files:
        header = output("readelf", "-h", binary)
        if not re.search(r"Machine:\s+" + re.escape(machine) + r"\s*$", header, re.M):
            raise ValueError(f"Wrong machine in {binary}; expected {machine}")
        # Only imported symbol versions constrain the host. Static Go executables have none.
        needs = output("readelf", "-W", "-V", binary).partition("Version needs section")[2]
        versions.update(tuple(map(int, match.split("."))) for match in re.findall(r"Name: GLIBC_(\d+(?:\.\d+)+)", needs))
    return ".".join(map(str, max(versions)))


def stage_linux(renderer, tools, payload, notices, arch):
    helpers = payload / "helpers"
    libs = payload / "lib"
    helpers.mkdir()
    libs.mkdir()
    media = [helpers / name for name in ("ffmpeg", "ffprobe")]
    for binary in media:
        shutil.copy2(Path("/usr/bin") / binary.name, binary)
    configuration = output(media[0], "-version")
    if "--enable-nonfree" in configuration or not all(flag in configuration for flag in ("--enable-gpl", "--enable-libx264")):
        raise ValueError("Expected the Ubuntu GPL-enabled FFmpeg build with libx264")
    (notices / "ffmpeg-build.txt").write_text(configuration)
    shutil.copy2("/usr/share/doc/ffmpeg/copyright", notices / "ffmpeg-copyright")
    shutil.copy2("/usr/share/common-licenses/GPL-2", notices / "GPL-2")
    shutil.copytree("/usr/local/share/motionswift/ffmpeg-source", notices / "ffmpeg-source")
    (notices / "ubuntu-packages.txt").write_text(output("dpkg-query", "-W", "ffmpeg", "libx264-*", "libjavascriptcoregtk-4.1-0"))
    swift = json.loads(output("swift", "-print-target-info"))
    roots = [Path(p).resolve() for p in swift["paths"]["runtimeLibraryPaths"]]
    closure = output("ldd", renderer)
    if "not found" in closure:
        raise ValueError(closure)
    bundled = []
    for name, location in re.findall(r"^\s*(\S+) => (/\S+) \(", closure, re.M):
        library = Path(location).resolve()
        if any(library.is_relative_to(root) for root in roots):
            target = libs / name
            shutil.copy2(library, target)
            subprocess.run(["patchelf", "--set-rpath", "$ORIGIN", target], check=True)
            bundled.append(target)
    if not (libs / "libswiftCore.so").exists():
        raise ValueError("Swift runtime libraries were not staged")
    subprocess.run(["patchelf", "--set-rpath", "$ORIGIN/lib", renderer], check=True)
    # Toolchains ship their license beside their root share directory.
    share = Path(shutil.which("swift")).resolve().parents[1] / "share"
    shutil.copy2(share / "swift/LICENSE.txt", notices / "Swift-LICENSE.txt")
    (notices / "swift-build.txt").write_text(output("swift", "--version"))
    return {"minimumGlibc": inspect_elf([renderer, *tools, *media, *bundled], arch)}
