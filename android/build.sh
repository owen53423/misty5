#!/usr/bin/env bash
# Builds the Misty 5 Android app into android/build/Misty5.apk.
# The app is one full-screen window that plays the game from the website, so game
# updates never need a new app. GitHub builds it (see .github/workflows/android.yml);
# it needs Java and the Android SDK, which GitHub's Linux machines already have.
#
# Signing: with the secrets ANDROID_KEYSTORE (the keystore file in base64) and
# ANDROID_KEYSTORE_PASSWORD, every build uses the same key, so a new version installs
# over the old one. Without them, each build makes a new key: to update, people
# uninstall the old app first.
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[ -d "$SDK" ] || { echo "Can't find the Android SDK (set ANDROID_HOME)." >&2; exit 1; }
BT=$(ls -d "$SDK"/build-tools/*/ | sort -V | tail -1)
PLATFORM=$(ls -d "$SDK"/platforms/android-*/ | sort -V | tail -1)
JAR="${PLATFORM}android.jar"
echo "Build tools: $BT"
echo "Platform:    $PLATFORM"

VERSION_CODE="${VERSION_CODE:-1}"
VERSION_NAME="${VERSION_NAME:-1.$VERSION_CODE}"
GAME_URL="${GAME_URL:-https://owen53423.github.io/misty5/play/}"
OUT=build
rm -rf "$OUT"
mkdir -p "$OUT/res" "$OUT/gen" "$OUT/classes" "$OUT/dex" "$OUT/src-res"

# the game address goes into the app's strings
cp -r res/. "$OUT/src-res/"
sed -i "s#<string name=\"game_url\" translatable=\"false\">[^<]*</string>#<string name=\"game_url\" translatable=\"false\">$GAME_URL</string>#" "$OUT/src-res/values/strings.xml"
grep -q "$GAME_URL" "$OUT/src-res/values/strings.xml"

# 1. resources and manifest
"${BT}aapt2" compile --dir "$OUT/src-res" -o "$OUT/res.zip"
"${BT}aapt2" link -I "$JAR" --manifest AndroidManifest.xml -o "$OUT/base.apk" --java "$OUT/gen" \
  --min-sdk-version 24 --target-sdk-version 34 --version-code "$VERSION_CODE" --version-name "$VERSION_NAME" "$OUT/res.zip"

# 2. code
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d "$OUT/classes" $(find java "$OUT/gen" -name '*.java')
"${BT}d8" --release --min-api 24 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')

# 3. put it together, line it up, sign it
cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex" && zip -q -j ../unsigned.apk classes.dex)
"${BT}zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

KS="$OUT/key.jks"
if [ -n "${ANDROID_KEYSTORE:-}" ]; then
  echo "Signing with the saved key"
  printf '%s' "$ANDROID_KEYSTORE" | base64 -d > "$KS"
  export KS_PASS="${ANDROID_KEYSTORE_PASSWORD:?Add the ANDROID_KEYSTORE_PASSWORD secret too}"
else
  echo "No saved key: making a new one for this build"
  export KS_PASS="$(head -c 24 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"
  keytool -genkeypair -keystore "$KS" -storepass "$KS_PASS" -keypass "$KS_PASS" -alias "${ANDROID_KEY_ALIAS:-misty5}" \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Misty 5, O=owen53423" >/dev/null 2>&1
fi
"${BT}apksigner" sign --ks "$KS" --ks-pass env:KS_PASS --key-pass env:KS_PASS --ks-key-alias "${ANDROID_KEY_ALIAS:-misty5}" \
  --out "$OUT/Misty5.apk" "$OUT/aligned.apk"
rm -f "$KS"

# 4. check it
"${BT}apksigner" verify --verbose "$OUT/Misty5.apk" > "$OUT/verify.txt"
head -5 "$OUT/verify.txt"
"${BT}aapt2" dump badging "$OUT/Misty5.apk" | grep -E "^(package|sdkVersion|targetSdkVersion|application-label|launchable-activity)"
ls -l "$OUT/Misty5.apk"
