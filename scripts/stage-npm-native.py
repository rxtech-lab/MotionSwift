"""Stage the architecture-specific relocatable renderer and its release metadata."""
import json
import os
import platform
from pathlib import Path
import shutil
import subprocess
import sys

from media_tools import minimum_macos, relocate_media_tools


def stage(version, destination, products):
    root = Path(__file__).resolve().parents[1]
    linux = sys.platform == "linux"
    arch = {"aarch64": "arm64", "arm64": "arm64", "x86_64": "x64"}[platform.machine()]
    host = ("linux" if linux else "darwin") + "-" + arch
    template = root / "npm" / ("cli-" + host)
    payload = destination / "payload"
    notices = destination / "ThirdParty"
    payload.mkdir(parents=True)
    shutil.copytree(root / "npm/cli-darwin-arm64/ThirdParty", notices)
    renderer = payload / "motionswift"
    shutil.copy2(products / renderer.name, renderer)
    (payload / "VERSION").write_text(version + "\n")
    extension = "resources" if linux else "bundle"
    for module in ("MotionCompiler", "MotionPortable", "MotionRuntime"):
        name = f"MotionSwift_{module}.{extension}"
        shutil.copytree(products / name, payload / name)

    # SwiftPM's two build systems use different resource-bundle layouts.
    bundle = payload / f"MotionSwift_MotionCompiler.{extension}"
    [archives] = bundle.rglob("Toolchains")
    versions = json.loads((archives.parent / "versions.json").read_text())
    tools = archives / host
    for name, stem in (("typescript", "typescript-typescript"), ("esbuild", "esbuild")):
        directory = tools / name
        directory.mkdir(parents=True)
        archive = archives / f"{stem}-{host}-{versions[name]}.tgz"
        subprocess.run(["tar", "-xzf", archive, "--strip-components=1", "-C", directory], check=True)
    for archive in archives.glob("*.tgz"):
        archive.unlink()
    binaries = [tools / "typescript/lib/tsc", tools / "esbuild/bin/esbuild"]
    if linux:
        from linux_libraries import stage_linux
        requirements = stage_linux(renderer, binaries, payload, notices, arch)
    else:
        requirements = stage_macos(root, renderer, binaries, payload, notices)


    shutil.copy2(root / "LICENSE", destination)
    yoga = products / "Yoga-LICENSE"
    shutil.copy2(yoga if yoga.exists() else root / ".build/checkouts/yoga/LICENSE", notices / "Yoga-LICENSE")
    shutil.copy2(template / "README.md", destination)
    manifest = json.loads((template / "package.json").read_text())
    del manifest["private"]
    manifest["version"] = version
    manifest["motionswift"] = requirements
    (destination / "package.json").write_text(json.dumps(manifest, indent=2) + "\n")


def stage_macos(root, renderer, binaries, payload, notices):
    binaries = [*binaries, renderer]
    media = {}
    for name in ("ffmpeg", "ffprobe"):
        location = os.environ.get(name.upper() + "_PATH") or shutil.which(name)
        if not location:
            raise RuntimeError(f"Cannot find {name} on the build host")
        media[name] = Path(location)
    binaries += relocate_media_tools(media, payload / "helpers", payload / "lib", notices)

    identity = os.environ.get("SIGNING_CERTIFICATE_NAME") or "-"
    signing = ["codesign", "--force", "--sign", identity]
    if identity != "-":
        signing += ["--options", "runtime", "--timestamp"]
    for binary in binaries:
        subprocess.run(["lipo", "-verify_arch", "arm64", binary], check=True)
        entitlements = ["--entitlements", root / "Examples/Showcase.entitlements"] if binary == renderer else []
        subprocess.run([*signing, *entitlements, binary], check=True)
        subprocess.run(["codesign", "--verify", "--strict", binary], check=True)

    return {"minimumMacOS": minimum_macos(binaries, "14.0")}


if __name__ == "__main__":
    stage(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]))
