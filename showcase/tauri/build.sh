#!/bin/bash
# Syncs the shared web files into dist/, then bundles with the Tauri CLI.
# ./build.sh        release bundle (Jarvis.app on macOS, the installer on Windows, .AppImage/.deb/.rpm on Linux)
# ./build.sh dev    debug binary only, faster
set -euo pipefail
cd "$(dirname "$0")"
rm -rf dist && mkdir -p dist
cp ../desktop.html dist/
cp -R ../jarvis ../onboarding ../panel dist/
# The page is plain <script src> files, but the Fish call needs a real npm module (@fishaudio/agent-client): the SDK
# captures the microphone with WebRTC, so it can only run in the webview. One bundle, with the same esbuild lookup
# bundle.sh uses. A failure here stops the build rather than shipping a page whose call button does nothing.
ES="${ESBUILD:-}"
if [ -z "$ES" ]; then ES="$(command -v esbuild || true)"; fi
if [ -z "$ES" ] && [ -x sidecar/node_modules/.bin/esbuild ]; then ES=sidecar/node_modules/.bin/esbuild; fi
[ -x "$ES" ] || { echo "esbuild not found; set ESBUILD=/path/to/esbuild" >&2; exit 1; }
( cd sidecar && "../$ES" fishweb.js --bundle --platform=browser --format=iife --target=es2020 \
  --outfile=../dist/jarvis/fish-voice.bundle.js --log-level=warning ) \
  || { echo "fish-voice bundle failed" >&2; exit 1; }
../tauri/sidecar/bundle.sh
# Ship a Node.js runtime with the app, for the target being built (--target <triple>, else this machine).
TARGET=""; prev=""; for a in "$@"; do [ "$prev" = "--target" ] && TARGET="$a"; prev="$a"; done
../tauri/sidecar/fetch-node.sh ${TARGET:+"$TARGET"}
# Windows helpers: voice (Parakeet speech on the PC) and hands (windows, capture, UI Automation, OCR); macOS
# builds its Swift twins in build.rs. Linux has the voice helper only (the same Rust one as Windows).
# Always optimised: a debug voice build is far too slow at reading speech.
TRIPLE="${TARGET:-$(rustc -vV | sed -n 's/^host: //p')}"
case "$TRIPLE" in
  *-windows-*)
    mkdir -p src-tauri/binaries
    # ONNX Runtime in the voice helper needs the Visual C++ runtime, which a fresh Windows can lack (#121): it's
    # installed beside the helpers (app-local, as Microsoft allows), copied from this build machine.
    mkdir -p src-tauri/vcruntime
    sys32="$(cygpath -u "${SYSTEMROOT:-C:\\Windows}")/System32"
    for dll in msvcp140.dll msvcp140_1.dll vcruntime140.dll vcruntime140_1.dll; do cp "$sys32/$dll" src-tauri/vcruntime/; done
    for h in voice hands; do
      cargo build --release --locked --manifest-path "src-tauri/$h-win/Cargo.toml" --target "$TRIPLE"
      cp "src-tauri/$h-win/target/$TRIPLE/release/jarvis-$h.exe" "src-tauri/binaries/jarvis-$h-$TRIPLE.exe"
    done ;;
  *-linux-*)
    mkdir -p src-tauri/binaries
    cargo build --release --locked --manifest-path src-tauri/voice-win/Cargo.toml --target "$TRIPLE"
    cp "src-tauri/voice-win/target/$TRIPLE/release/jarvis-voice" "src-tauri/binaries/jarvis-voice-$TRIPLE" ;;
esac
cd src-tauri
# macOS signing: APPLE_SIGNING_IDENTITY if set, else the first Developer ID Application certificate in
# the keychain, else the "Jarvis Self-Signed" certificate (by its SHA-1, so a duplicate import isn't ambiguous), else
# ad-hoc. A stable identity keeps macOS permissions across rebuilds: the designated requirement names the certificate,
# not the build's cdhash. The self-signed one isn't trusted, so `find-identity -v` hides it; it's looked up without -v.
# Tauri signs the app and every externalBin helper with this identity, the hardened runtime and Jarvis.entitlements.
if [ "$(uname)" = "Darwin" ] && [ -z "${APPLE_SIGNING_IDENTITY:-}" ]; then
  APPLE_SIGNING_IDENTITY="$(security find-identity -v -p codesigning 2>/dev/null | sed -n 's/.*"\(Developer ID Application: [^"]*\)".*/\1/p' | head -1)"
  [ -n "$APPLE_SIGNING_IDENTITY" ] || APPLE_SIGNING_IDENTITY="$(security find-identity -p codesigning 2>/dev/null | sed -n 's/^ *[0-9]*) \([0-9A-F]\{40\}\) "Jarvis Self-Signed".*/\1/p' | head -1 || true)"
  export APPLE_SIGNING_IDENTITY="${APPLE_SIGNING_IDENTITY:--}"
fi
# ./build.sh release --target <triple> builds for one target (used by the release workflow).
MODE="${1:-}"; [ $# -gt 0 ] && shift
# Supertonic's voice models travel WITH the app (382 MB) instead of downloading on first run: a download adds that
# the server still serves that revision, and a 401 already cost us one voice. Release only: copying 382 MB into
# every dev build would make the loop unbearable. In dev the sidecar falls back to .stsrc/.
if [ "$MODE" != "dev" ] && [ -d ../tauri/sidecar/.stsrc ]; then
  mkdir -p dist/models/supertonic
  cp -R ../tauri/sidecar/.stsrc/onnx ../tauri/sidecar/.stsrc/voice_styles dist/models/supertonic/
  echo "supertonic models bundled: $(du -sh dist/models/supertonic | cut -f1)"
fi
# Phonon's checkpoint travels the same way (about 75 MB: q8 weights, tokenizer, config) plus the voice files. In dev
# the sidecar falls back to .phsrc/ and voces/, so nothing is copied.
if [ "$MODE" != "dev" ] && [ -d ../tauri/sidecar/.phsrc ]; then
  mkdir -p dist/models/phonon/voices
  cp ../tauri/sidecar/.phsrc/model.q8.gguf ../tauri/sidecar/.phsrc/tokenizer.json ../tauri/sidecar/.phsrc/config.json dist/models/phonon/
  if [ -d ../tauri/sidecar/.phsrc/voices ]; then cp ../tauri/sidecar/.phsrc/voices/*.safetensors dist/models/phonon/voices/ 2>/dev/null || true; fi
  echo "phonon model bundled: $(du -sh dist/models/phonon | cut -f1)"
fi
if [ "$MODE" = "dev" ]; then cargo build; else cargo tauri build ${TAURI_BUNDLES:+--bundles $TAURI_BUNDLES} "$@"; fi
