#!/usr/bin/env python3
"""Repackage the verified Linux x64 DEB payload as RPM and AppImage."""
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import urllib.request

TOOLS = (
    ("https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage",
     "ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0"),
    ("https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64",
     "2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d"),
)

# Explicit Fedora/RHEL-family library capabilities, rather than running automated
# dependency detection on the bundled Electron and JavaScript resources.
RPM_SPEC = """%global __os_install_post %{nil}
%global debug_package %{nil}
%global _build_id_links none
Name: jelajah
Version: %{jelajah_version}
Release: %{jelajah_release}
Summary: Experimental Chromium-based desktop browser
License: Project license not declared; see third-party notices
URL: https://github.com/ryandaaa/jelajah
BuildArch: x86_64
AutoReqProv: no
Requires: glibc >= 2.34, libstdc++, glib2, nss, nspr
Requires: libatk-1.0.so.0()(64bit), libatk-bridge-2.0.so.0()(64bit), libatspi.so.0()(64bit)
Requires: cups-libs, dbus-libs, cairo, gtk3, pango
Requires: libX11, libXcomposite, libXdamage, libXext, libXfixes, libXrandr
Requires: libgbm.so.1()(64bit), expat, libxcb, libxkbcommon, systemd-libs, alsa-lib, ca-certificates
Requires: /bin/sh
%description
A quiet, local-first experimental Chromium desktop browser.
%install
mkdir -p "%{buildroot}"
cp -a "%{jelajah_payload}/." "%{buildroot}/"
chmod 4755 "%{buildroot}/opt/jelajah/chrome-sandbox"
%files
%defattr(-,root,root,-)
/opt/jelajah
/usr/bin/jelajah
/usr/share/applications/jelajah.desktop
/usr/share/icons/hicolor/scalable/apps/jelajah.svg
/usr/share/doc/jelajah
"""

def run(*args, **kwargs):
    return subprocess.run([str(x) for x in args], check=True, **kwargs)

def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def fetch(url, expected, path):
    req = urllib.request.Request(url, headers={"User-Agent": "Jelajah-build/1"})
    with urllib.request.urlopen(req, timeout=120) as response, path.open("wb") as out:
        shutil.copyfileobj(response, out)
    if digest(path) != expected:
        raise RuntimeError(f"Tool checksum mismatch: {url}")

def verify_payload(original, packed):
    def contents(root):
        return {str(p.relative_to(root)): digest(p) for p in root.rglob("*") if p.is_file()}
    if contents(original) != contents(packed):
        raise RuntimeError("Packaged Electron payload differs from the verified DEB")

def rpm(payload, out, tmp, version):
    top = tmp / "rpmbuild"
    for name in ("BUILD", "BUILDROOT", "RPMS", "SOURCES", "SPECS", "SRPMS"):
        (top / name).mkdir(parents=True)
    base, sep, prerelease = version.partition("-")
    release = ("0.1." + prerelease) if sep else "1"
    spec = top / "SPECS/jelajah.spec"
    spec.write_text(RPM_SPEC, encoding="utf-8")
    run("rpmbuild", "-bb", "--target", "x86_64",
        "--define", f"_topdir {top}",
        "--define", f"jelajah_version {base}",
        "--define", f"jelajah_release {release}",
        "--define", f"jelajah_payload {payload}", spec)
    built = list((top / "RPMS").rglob("*.rpm"))
    if len(built) != 1:
        raise RuntimeError(f"Expected one RPM, got {built}")
    dest = out / built[0].name
    shutil.move(built[0], dest)
    metadata = run("rpm", "-qp", "--qf", "%{NAME} %{VERSION} %{RELEASE} %{ARCH}\n",
                   dest, capture_output=True, text=True).stdout.strip()
    if metadata != f"jelajah {base} {release} x86_64":
        raise RuntimeError(f"Unexpected RPM metadata: {metadata}")
    rows = run("rpm", "-qp", "--dump", dest, capture_output=True, text=True).stdout.splitlines()
    sandbox = next(row.split() for row in rows if row.startswith("/opt/jelajah/chrome-sandbox "))
    if int(sandbox[4], 8) & 0o7777 != 0o4755 or sandbox[5:7] != ["root", "root"]:
        raise RuntimeError(f"Incorrect RPM sandbox metadata: {sandbox}")
    extracted = tmp / "rpm-extracted"
    extracted.mkdir()
    with subprocess.Popen(["rpm2cpio", str(dest)], stdout=subprocess.PIPE) as proc:
        try:
            run("cpio", "-idm", "--quiet", cwd=extracted, stdin=proc.stdout)
        finally:
            proc.stdout.close()
        if proc.wait() != 0:
            raise RuntimeError("RPM extraction failed")
    verify_payload(payload / "opt/jelajah", extracted / "opt/jelajah")
    return dest

def appimage(payload, out, tmp, version):
    appdir = tmp / "Jelajah.AppDir"
    shutil.copytree(payload, appdir)
    # A FUSE mount cannot provide a usable setuid sandbox. Chromium must use
    # its unprivileged namespace sandbox instead. Never add --no-sandbox.
    (appdir / "opt/jelajah/chrome-sandbox").chmod(0o755)
    portable_launcher = appdir / "usr/bin/jelajah"
    portable_launcher.write_text('#!/bin/sh\nexec "$(dirname -- "$0")/../../AppRun" "$@"\n', encoding="utf-8")
    portable_launcher.chmod(0o755)
    launcher = appdir / "AppRun"
    launcher.write_text(
        '#!/bin/sh\nHERE="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"\n'
        'if [ "${ELECTRON_RUN_AS_NODE:-}" = 1 ]; then\n'
        '    exec "$HERE/opt/jelajah/electron" "$@"\nfi\n'
        'exec "$HERE/opt/jelajah/electron" --disable-setuid-sandbox "$@"\n',
        encoding="utf-8")
    launcher.chmod(0o755)
    shutil.copy2(payload / "usr/share/applications/jelajah.desktop", appdir / "jelajah.desktop")
    shutil.copy2(payload / "usr/share/icons/hicolor/scalable/apps/jelajah.svg", appdir / "jelajah.svg")
    (appdir / ".DirIcon").symlink_to("jelajah.svg")
    tool, runtime = tmp / "appimagetool.AppImage", tmp / "runtime-x86_64"
    for (url, checksum), path in zip(TOOLS, (tool, runtime)):
        fetch(url, checksum, path)
    tool.chmod(0o755)
    dest = out / f"Jelajah-{version}-x86_64.AppImage"
    env = dict(os.environ, APPIMAGE_EXTRACT_AND_RUN="1", ARCH="x86_64", VERSION=version)
    run(tool, "--runtime-file", runtime, appdir, dest, env=env, cwd=tmp, timeout=600)
    dest.chmod(0o755)
    extracted = tmp / "appimage-extracted"
    extracted.mkdir()
    run(dest, "--appimage-extract", cwd=extracted, stdout=subprocess.DEVNULL, timeout=180)
    verify_payload(payload / "opt/jelajah", extracted / "squashfs-root/opt/jelajah")
    # Exercise the real portable runtime and AppRun path without FUSE.
    env = dict(os.environ, APPIMAGE_EXTRACT_AND_RUN="1", ELECTRON_RUN_AS_NODE="1")
    result = run(dest, "-e", "process.stdout.write(process.versions.electron)", env=env,
                 cwd=tmp, capture_output=True, text=True, timeout=60)
    if not result.stdout.strip():
        raise RuntimeError("AppImage runtime smoke check failed")
    print("AppImage runtime:", result.stdout.strip(), flush=True)
    return dest

def build_extras(deb, out, version):
    with tempfile.TemporaryDirectory(prefix="jelajah-extra-") as directory:
        tmp = Path(directory)
        payload = tmp / "payload"
        run("dpkg-deb", "-x", deb, payload)
        return [rpm(payload, out, tmp, version), appimage(payload, out, tmp, version)]
