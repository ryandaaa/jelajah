#!/usr/bin/env python3
"""Create unsigned platform-specific Jelajah bundles from the verified Electron runtime."""
import argparse
import hashlib
import json
import os
import pathlib
import platform
import plistlib
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from build_linux_extras import build_extras

ROOT = pathlib.Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / "scripts/electron-runtimes.json").read_text())
APP = json.loads((ROOT / "app/package.json").read_text())
VERSION = APP["version"]
TARGETS = tuple(CONFIG["sha256"])

def run(*argv, cwd=None, env=None, timeout=None, capture=False):
    return subprocess.run([str(x) for x in argv], cwd=cwd, env=env, timeout=timeout,
                          check=True, text=True, capture_output=capture)

def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()

def host_target():
    system = {"Linux": "linux", "Windows": "win32", "Darwin": "darwin"}[platform.system()]
    machine = platform.machine().lower()
    arch = {"x86_64": "x64", "amd64": "x64", "arm64": "arm64", "aarch64": "arm64"}.get(machine)
    return f"{system}-{arch}"

def runtime(target):
    version = CONFIG["version"]
    name = f"electron-v{version}-{target}.zip"
    cache = ROOT / ".build"
    cache.mkdir(exist_ok=True)
    file = cache / name
    expected = CONFIG["sha256"][target]
    if file.exists() and sha256(file) == expected:
        print(f"Verified cached runtime: {name}", flush=True)
        return file
    url = f"https://github.com/electron/electron/releases/download/v{version}/{name}"
    for attempt in range(3):
        tmp = file.with_suffix(".zip.partial")
        try:
            print(f"Downloading pinned runtime: {name}", flush=True)
            req = urllib.request.Request(url, headers={"User-Agent": "Jelajah-build/1"})
            with urllib.request.urlopen(req, timeout=120) as response, tmp.open("wb") as out:
                shutil.copyfileobj(response, out, 1024 * 1024)
            if sha256(tmp) != expected:
                raise ValueError("Electron SHA-256 mismatch")
            tmp.replace(file)
            return file
        except Exception:
            tmp.unlink(missing_ok=True)
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)

def check_source():
    # Native JS tests and syntax validation are independent of desktop hardware.
    tests = sorted(str(p) for p in (ROOT / "tests/unit").glob("*.test.cjs"))
    if not tests:
        raise RuntimeError("Unit tests missing")
    run("node", "--test", *tests, cwd=ROOT, timeout=90)
    for path in sorted((ROOT / "app").rglob("*")):
        if path.is_file() and "node_modules" not in path.parts and path.suffix in {".js", ".cjs"}:
            run("node", "--check", path, cwd=ROOT)

def install_app(destination):
    shutil.copytree(ROOT / "app", destination, ignore=shutil.ignore_patterns("node_modules", "__pycache__"))
    npm = ["cmd.exe", "/d", "/c", "npm"] if os.name == "nt" else ["npm"]
    run(*npm, "ci", "--omit=dev", "--ignore-scripts", "--no-audit", "--no-fund",
        cwd=destination, timeout=360)
    shutil.copy2(ROOT / "debian/usr/share/doc/jelajah/THIRD_PARTY_NOTICES", destination / "THIRD_PARTY_NOTICES")

def smoke(binary, app_dir, target):
    # The real packaged Electron executable runs a harmless Node-mode check.
    # This verifies the exact runtime architecture and its bundled dependencies,
    # not GUI compatibility or OS keyring/playback behavior.
    env = dict(os.environ, ELECTRON_RUN_AS_NODE="1")
    script = ("const p=require(process.argv[1]+'/package.json');"
              "for(const n of ['@ghostery/adblocker','yauzl'])"
              "require(require.resolve(n,{paths:[process.argv[1]]}));"
              "process.stdout.write(JSON.stringify({electron:process.versions.electron,"
              "app:p.version,platform:process.platform,arch:process.arch}));")
    result = run(binary, "-e", script, app_dir, env=env, timeout=45, capture=True)
    values = json.loads(result.stdout.strip())
    actual = f"{values['platform']}-{values['arch']}"
    if values["electron"] != CONFIG["version"] or values["app"] != VERSION or actual != target:
        raise RuntimeError(f"Unexpected binary smoke result: {values}")
    print("Runtime verified:", values, flush=True)

def linux(out):
    run("bash", ROOT / "build-deb.sh", cwd=ROOT, timeout=900)
    deb_version = next(x.split(":", 1)[1].strip() for x in
                       (ROOT / "debian/DEBIAN/control").read_text().splitlines() if x.startswith("Version:"))
    package = ROOT / f"jelajah_{deb_version}_amd64.deb"
    if not package.is_file():
        raise FileNotFoundError(package)
    with tempfile.TemporaryDirectory(prefix="jelajah-smoke-") as tmp:
        run("dpkg-deb", "-x", package, tmp)
        native = pathlib.Path(tmp) / "opt/jelajah"
        smoke(native / "electron", native / "resources/app", "linux-x64")
    dest = out / package.name
    shutil.copy2(package, dest)
    return [dest, *build_extras(dest, out, VERSION)]

def windows(archive, out):
    with tempfile.TemporaryDirectory(prefix="jelajah-win-") as tmp:
        root = pathlib.Path(tmp) / "Jelajah"
        root.mkdir()
        with zipfile.ZipFile(archive) as z:
            z.extractall(root)
        (root / "electron.exe").rename(root / "Jelajah.exe")
        app_dir = root / "resources/app"
        install_app(app_dir)
        smoke(root / "Jelajah.exe", app_dir, "win32-x64")
        target = out / f"jelajah_{VERSION}_windows_x64_portable.zip"
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
            for path in root.rglob("*"):
                if path.is_file():
                    z.write(path, path.relative_to(root.parent))
        return target

def mac(archive, out, target):
    with tempfile.TemporaryDirectory(prefix="jelajah-mac-") as tmp:
        temp = pathlib.Path(tmp)
        # ditto preserves symlinked frameworks, executable permissions and metadata.
        run("ditto", "-x", "-k", archive, temp)
        electron = temp / "Electron.app"
        app = temp / "Jelajah.app"
        electron.rename(app)
        info = app / "Contents/Info.plist"
        data = plistlib.loads(info.read_bytes())
        data["CFBundleName"] = "Jelajah"
        data["CFBundleDisplayName"] = "Jelajah"
        data["CFBundleIdentifier"] = "id.ryandaaa.jelajah"
        data["CFBundleShortVersionString"] = VERSION.split("-", 1)[0]
        info.write_bytes(plistlib.dumps(data))
        app_dir = app / "Contents/Resources/app"
        install_app(app_dir)
        licenses = app / "Contents/Resources/ThirdParty"
        licenses.mkdir(exist_ok=True)
        for name in ("LICENSE", "LICENSES.chromium.html"):
            source = temp / name
            if source.is_file():
                shutil.copy2(source, licenses / name)
        # Local ad-hoc signing only; this is not Developer ID signing or notarization.
        run("codesign", "--force", "--deep", "--sign", "-", app, timeout=120)
        run("codesign", "--verify", "--deep", "--strict", app, timeout=60)
        smoke(app / "Contents/MacOS" / data["CFBundleExecutable"], app_dir, target)
        dest = out / f"jelajah_{VERSION}_macos_{target.split('-')[-1]}_adhoc.zip"
        run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, dest, timeout=180)
        return dest

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--target", choices=TARGETS, default=host_target())
    p.add_argument("--out", type=pathlib.Path, default=ROOT / "dist")
    p.add_argument("--check-only", action="store_true")
    args = p.parse_args()
    if host_target() != args.target:
        raise SystemExit(f"Run on native {args.target} host; detected {host_target()}")
    check_source()
    if args.check_only:
        return
    out = args.out.resolve()
    out.mkdir(exist_ok=True, parents=True)
    archive = runtime(args.target)
    if args.target == "linux-x64":
        packages = linux(out)
    elif args.target == "win32-x64":
        packages = [windows(archive, out)]
    else:
        packages = [mac(archive, out, args.target)]
    checksums = out / "SHA256SUMS.txt"
    checksums.write_text("".join(f"{sha256(p)}  {p.name}\n" for p in packages), encoding="utf-8")
    for package in packages:
        print(f"Artifact: {package.name} ({package.stat().st_size} bytes)", flush=True)

if __name__ == "__main__":
    main()
