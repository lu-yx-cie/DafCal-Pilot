#!/bin/bash
# Builds "DafCal.app" for Apple and Intel Macs and zips it into site/download. Needs only Apple's Command Line Tools.
set -euo pipefail
cd "$(dirname "$0")"; B="$PWD/build"; APP="$B/DafCal.app"; rm -rf "$B"; mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources/site"
P=(); for A in arm64 x86_64; do swiftc -O -swift-version 5 -target "$A-apple-macos13.0" main.swift SelfTest.swift -o "$B/$A" & P+=($!); done; for X in "${P[@]}"; do wait "$X"; done
lipo -create "$B/arm64" "$B/x86_64" -output "$APP/Contents/MacOS/DafCal"
cp Info.plist "$APP/Contents/"; cp ../site/{app.html,app.css,core.js,avatar.js,app.js,host.js} "$APP/Contents/Resources/site/"
if [ -f icon.png ]; then S="$B/AppIcon.iconset"; mkdir "$S"; for n in 16 32 128 256 512; do sips -z $n $n icon.png --out "$S/icon_${n}x$n.png" >/dev/null; sips -z $((n*2)) $((n*2)) icon.png --out "$S/icon_${n}x$n@2x.png" >/dev/null; done; iconutil -c icns "$S" -o "$APP/Contents/Resources/AppIcon.icns"; fi
codesign --force --sign - "$APP"; codesign --verify --strict "$APP"
mkdir -p ../site/download; rm -f ../site/download/DafCal-mac.zip; ditto -c -k --keepParent --norsrc "$APP" ../site/download/DafCal-mac.zip
lipo -archs "$APP/Contents/MacOS/DafCal"; ls -lh ../site/download
