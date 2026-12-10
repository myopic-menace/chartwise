#!/usr/bin/env bash
# Re-creates /root/tc (dx, zipalign, android.jar 34+36, apksig + Sign, aapt2) and fetches pdf.js into assets/web/vendor.
set -e
APP="$(cd "$(dirname "$0")/.." && pwd)"
mkdir -p /root/tc && cd /root/tc
[ -d bt ] || { git clone -q --depth 1 --filter=blob:none --sparse https://github.com/GrapheneOS/platform_prebuilts_build-tools bt; (cd bt && git sparse-checkout set --no-cone '/common/framework/dx.jar' '/linux-x86/bin/zipalign' '/linux-x86/lib64/libc++.so'); }
chmod +x bt/linux-x86/bin/zipalign
[ -d aj ] || { git clone -q --depth 1 --filter=blob:none --no-checkout https://github.com/Reginer/aosp-android-jar aj; (cd aj && git sparse-checkout init --no-cone && git sparse-checkout set --no-cone '/android-36/android.jar' '/android-34/android.jar' && git checkout -q); }
[ -d apksig ] || git clone -q --depth 1 https://github.com/GrapheneOS/platform_tools_apksig apksig
if [ ! -d apksig-classes ]; then find apksig/src/main/java -name '*.java' | grep -vE 'kms/(gcp|aws)/' > /tmp/apksrc.txt; mkdir -p apksig-classes; javac -nowarn -d apksig-classes @/tmp/apksrc.txt 2>/dev/null; fi
mkdir -p sign; cp "$APP/tools/Sign.java" sign/; (cd sign && javac -nowarn -cp ../apksig-classes -d . Sign.java 2>/dev/null)
[ -f aapt2dl/aapt2/bin/Linux/aapt2 ] || { pip download -q aapt2 --no-deps -d aapt2dl; (cd aapt2dl && unzip -o -q *.whl); }
chmod +x aapt2dl/aapt2/bin/Linux/aapt2
if [ ! -f "$APP/assets/web/vendor/pdf.min.mjs" ]; then
  mkdir -p /root/tc/npm && cd /root/tc/npm && npm pack pdfjs-dist@6.5.438 >/dev/null 2>&1 && tar xzf pdfjs-dist-6.5.438.tgz
  mkdir -p "$APP/assets/web/vendor" && cp package/build/pdf.min.mjs package/build/pdf.worker.min.mjs "$APP/assets/web/vendor/" && cp package/LICENSE "$APP/assets/web/vendor/pdfjs-LICENSE.txt"
fi
echo toolchain ready
