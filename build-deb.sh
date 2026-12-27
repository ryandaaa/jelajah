#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
version="$(node -p 'require("./scripts/electron-runtimes.json").version')"
runtime="electron-v${version}-linux-x64.zip"
checksum="$(node -p 'require("./scripts/electron-runtimes.json").sha256["linux-x64"]')"
deb_version="$(sed -n 's/^Version: //p' debian/DEBIAN/control)"
output="jelajah_${deb_version}_amd64.deb"
mkdir -p .build
if [[ ! -f ".build/$runtime" ]]; then
 curl --fail --location --retry 2 "https://github.com/electron/electron/releases/download/v${version}/$runtime" -o ".build/$runtime"
fi
printf '%s  %s\n' "$checksum" ".build/$runtime" | sha256sum -c -
stage="$(mktemp -d "$PWD/.build/deb.XXXXXX")"
trap 'rm -rf -- "$stage"' EXIT
cp -a debian/. "$stage/"
mkdir -p "$stage/opt/jelajah"
unzip -q ".build/$runtime" -d "$stage/opt/jelajah"
mkdir -p "$stage/opt/jelajah/resources/app"
cp -a app/. "$stage/opt/jelajah/resources/app/"
(cd "$stage/opt/jelajah/resources/app" && npm ci --omit=dev --ignore-scripts && while IFS= read -r -d '' f; do node --check "$f" || exit 1; done < <(find . -type d -name node_modules -prune -o -type f \( -name '*.js' -o -name '*.cjs' \) -print0))
chmod 4755 "$stage/opt/jelajah/chrome-sandbox"
chmod 755 "$stage/usr/bin/jelajah"
size="$(du -sk "$stage" | cut -f1)"
sed -i "s/^Installed-Size:.*/Installed-Size: $size/" "$stage/DEBIAN/control"
dpkg-deb -Zzstd -z9 --build --root-owner-group "$stage" "$output"
sha256sum "$output"
