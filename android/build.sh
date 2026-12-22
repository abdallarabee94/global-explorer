#!/bin/sh
# Builds a signed APK with the Ubuntu packages aapt, apksigner, zipalign, dalvik-exchange and libandroid-23-java.
# Usage: android/build.sh <folder with key.p12 and key.pass> <output.apk>. Run "npm run build" first.
set -e
cd "$(dirname "$0")/.."
KEY="$1"; OUT="$2"; J=/usr/lib/android-sdk/platforms/android-23/android.jar; B=$(mktemp -d)
mkdir -p "$B/assets" "$B/classes" "$B/gen"
cp -r dist/web "$B/assets/web"
rm -f "$B/assets/web/sw.js" "$B/assets/web/assets/"*.woff
aapt package -f -m -J "$B/gen" -M android/AndroidManifest.xml -S android/res -A "$B/assets" -I "$J" -0 bin -0 wasm -0 woff2 -F "$B/a.apk"
unset JAVA_TOOL_OPTIONS
javac -nowarn -Xlint:-options -source 8 -target 8 -encoding UTF-8 -bootclasspath "$J" -d "$B/classes" $(find android/src "$B/gen" -name '*.java')
(cd "$B" && dalvik-exchange --dex --min-sdk-version=24 --output=classes.dex classes && aapt add a.apk classes.dex >/dev/null)
zipalign -f 4 "$B/a.apk" "$B/b.apk"
apksigner sign --ks "$KEY/key.p12" --ks-pass "file:$KEY/key.pass" --min-sdk-version 24 --out "$OUT" "$B/b.apk"
rm -f "$OUT.idsig"
apksigner verify --min-sdk-version 24 --print-certs "$OUT" | head -2
aapt dump badging "$OUT" | grep -E "^package|sdkVersion|application-label:|permission"
