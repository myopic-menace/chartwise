#!/usr/bin/env bash
# Chartwise build: Gradle-free. Tests must pass before the APK is packaged.
set -euo pipefail
VERSION="${VERSION:-1.4.0}"
CODE="${CODE:-8}"
TC="${TC:-/root/tc}"
KEYS="${CHARTWISE_KEYS:-/root/chartwise-keys}"
AJ=$TC/aj/android-36/android.jar
AJRES=$TC/aj/android-34/android.jar  # this aapt2 cannot read the API 35+ resource table
AAPT2=$TC/aapt2dl/aapt2/bin/Linux/aapt2
DX=$TC/bt/common/framework/dx.jar
ZIPALIGN=$TC/bt/linux-x86/bin/zipalign
KS="$KEYS/chartwise.p12"
PW=$(cat "$KEYS/pass.txt" 2>/dev/null || true)   # checked just before signing, so the tests and the package can be tried without the key
cd "$(dirname "$0")"
B=build; rm -rf $B; mkdir -p $B/gen/com/ev/chartwise $B/classes $B/res $B/test-classes dist

echo "▸ BuildConfig $VERSION ($CODE)"
cat > $B/gen/com/ev/chartwise/BuildConfig.java <<EOT
package com.ev.chartwise;
public final class BuildConfig { public static final String VERSION = "$VERSION"; public static final int CODE = $CODE; }
EOT
sed -i "s/var App = root.App = { version: '[^']*' }/var App = root.App = { version: '$VERSION' }/" assets/web/js/app.js

echo "▸ JS tests"
node test/model.test.js
node test/grid.test.js
node test/symbols.test.js
node test/pdftext.test.js

echo "▸ Resources"
$AAPT2 compile --dir res -o $B/res/compiled.zip
# test fixtures and tools stay out of the APK: only assets/web is packaged
$AAPT2 link -I $AJRES --manifest AndroidManifest.xml -A assets $B/res/compiled.zip \
  --min-sdk-version 31 --target-sdk-version 36 --version-code $CODE --version-name $VERSION \
  --java $B/gen --auto-add-overlay -o $B/base.apk

echo "▸ Java"
javac -nowarn -source 8 -target 8 -bootclasspath $AJ -d $B/classes $(find src $B/gen -name '*.java') 2>&1 | grep -vE 'JAVA_TOOL|bootstrap|source value 8|target value 8|To suppress|^warning|^[0-9]+ warning' || true
test -f $B/classes/com/ev/chartwise/MainActivity.class

echo "▸ JVM tests"
javac -nowarn -d $B/test-classes src/com/ev/chartwise/Store.java test/jvm/StoreTest.java 2>&1 | grep -v JAVA_TOOL || true
java -cp $B/test-classes StoreTest 2>&1 | grep -v JAVA_TOOL
javac -nowarn -encoding UTF-8 -d $B/test-classes src/com/ev/chartwise/Tally.java test/jvm/TallyTest.java 2>&1 | grep -v JAVA_TOOL || true
node test/pull-vectors.js > $B/pull-vectors.tsv
java -cp $B/test-classes TallyTest $B/pull-vectors.tsv 2>&1 | grep -v JAVA_TOOL

echo "▸ Dex + package"
java -jar $DX --dex --min-sdk-version=26 --output=$B/classes.dex $B/classes 2>&1 | grep -v JAVA_TOOL || true
cp $B/base.apk $B/unaligned.apk
(cd $B && zip -q -j unaligned.apk classes.dex)
LD_LIBRARY_PATH=$TC/bt/linux-x86/lib64 $ZIPALIGN -p -f 4 $B/unaligned.apk $B/aligned.apk
[ -n "$PW" ] || { echo "✗ No signing key in $KEYS: the unsigned package is $B/aligned.apk" >&2; exit 1; }
java -cp $TC/apksig-classes:$TC/sign Sign $KS "$PW" chartwise $B/aligned.apk dist/Chartwise-$VERSION.apk 2>&1 | grep -v JAVA_TOOL
# Signing key guard: the APK must be signed by the key pinned in signing-cert.sha256, or it
# will not install as an update. Never make a new key to get past this; restore the existing one.
python3 -I tools/apk-cert.py "dist/Chartwise-$VERSION.apk" --expect "$(tr -d ' \n' < signing-cert.sha256)" >/dev/null || { rm -f "dist/Chartwise-$VERSION.apk"; echo "✗ Wrong signing key: restore the original key, do not create a new one." >&2; exit 1; }
echo "▸ Signer matches signing-cert.sha256"
ls -la dist/Chartwise-$VERSION.apk
