# Chartwise

Colorwork knitting tracker built for a family member (package `com.ev.chartwise`), inspired by Knotty: PDF/picture chart import with automatic grid and colour detection, row/colour-run/stitch check-off, projects with parts, classic and sticky-note counters, an in-app pattern PDF reader with pen, highlighter and clipping, knitting timer, finished page, yarn stash, and a floating counter over other apps. Oura-style "night sky through pines" look (an exception to the usual palette).

**Latest release: 1.4.0 (versionCode 8).** Complete source.

Layout: `src/` Android shell (WebView host and bridge, volume-key hook, `FloatService`, `Store`); `assets/web/js/` the app (`grid.js`, `symbols.js`, `symbols-ui.js`, `pdftext.js`, `model.js`, `app.js`, `knit.js`, `importer.js`, `pattern.js` and more); `test/`; `tools/`. pdf.js 6.5.438 is not included: `tools/toolchain.sh` fetches it into `assets/web/vendor`. Full notes: [`docs/chartwise-notes.md`](docs/chartwise-notes.md).

## Build

`tools/toolchain.sh`, restore the key to `/root/chartwise-keys/` (`chartwise.p12` and `pass.txt`), (or point `CHARTWISE_KEYS` at another folder), then `./build.sh` (version from `VERSION`/`CODE` at its top).

## Signing key

Not in this repository, on purpose. Every release must be signed with the same key to install over the previous one and keep data. The key and its password are kept in the Apps project files on claude.ai (knowledge/claude/: `chartwise-signing-key.md`). Build scripts read the password from a file or `KEY_PASS`; none is stored here.

## Building

Gradle-free, no Android SDK. Set up the toolchain described in [`docs/android-build-toolchain.md`](docs/android-build-toolchain.md) (dx, zipalign, android.jar, aapt2, apksig, all from GitHub/PyPI), restore the key, then run the build script as shown above. Conventions shared by all of Ev's apps (target device, versioning, look) are in [`docs/app-conventions.md`](docs/app-conventions.md); the default palette is in [`docs/noctilucent-zen-palette.md`](docs/noctilucent-zen-palette.md).

Target: Pixel 10 on GrapheneOS, sideloaded APK.

## Releasing (Obtainium)

Installs and updates come from this repo's GitHub Releases, which Obtainium watches (add the app in Obtainium with this repo's URL).

1. Bump `VERSION` and `CODE` at the top of `build.sh` (`CODE` must go up).
2. Build and sign with the same key as every earlier release (see Signing key). A different key can't install over the old app.
3. Commit the APK as `releases/Chartwise-<version>.apk`, with optional notes in `releases/notes-<version>.md`, along with the source changes. Move the previous APK to `archive/` or delete it.
4. Push to `main`. `.github/workflows/release.yml` creates release `v<version>` with the APK attached, and Obtainium offers the update.

### Releasing from GitHub (no key on your computer)

1. Raise `VERSION` and `CODE` at the top of `build.sh`, add `releases/notes-<version>.md`, push to `main`.
2. Run **Actions > Build and sign release > Run workflow** on `main`. It restores the key from the repository secrets `CHARTWISE_KEYSTORE_B64` and `CHARTWISE_KEYSTORE_PASSWORD`, runs `build.sh` (which refuses any key but the pinned one), commits the APK in place of the previous one and starts the publish workflow. `dry_run` builds and signs without publishing.

The secrets hold the same saved key as above. If they are missing the workflow stops; never replace them with a new key.
