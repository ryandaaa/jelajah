#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
version=45.8.2
runtime="electron-v${version}-linux-x64.zip"
checksum=fac4e412c83c71d4fe78c098aba46486db84e76e7511bce28dfe914ee2c737a3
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
(cd "$stage/opt/jelajah/resources/app" && npm ci --omit=dev --ignore-scripts && for f in *.js *.cjs; do node --check "$f"; done)
chmod 4755 "$stage/opt/jelajah/chrome-sandbox"
chmod 755 "$stage/usr/bin/jelajah"
size="$(du -sk "$stage" | cut -f1)"
sed -i "s/^Installed-Size:.*/Installed-Size: $size/" "$stage/DEBIAN/control"
dpkg-deb -Zzstd -z9 --build --root-owner-group "$stage" 'jelajah_0.1.0~beta27_amd64.deb'
sha256sum 'jelajah_0.1.0~beta27_amd64.deb'
