#!/bin/sh
# Builds manim's artifacts for the playground:
#   src/player/     the WASM player (manim's native crate, feature "web"),
#                   bundled by Vite
#   public/manim-src.zip   manim's Python source and the browser helpers (web/py/)
#   public/manim_text-*.whl, public/fonts/   the manim-text wheel and Inter
#   public/artifacts.json  the wheel's file name, for the page
#
# MANIM_DIR and MANIM_TEXT_DIR default to the submodules under vendor/;
# point them at a working tree to work on both repositories at once.
# Build the manim-text wheel first, in that checkout (see its README).
# Needs: cargo with the wasm32-unknown-unknown target, the wasm-bindgen CLI
# at the version in native/Cargo.lock, zip, curl.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
manim=$(cd "${MANIM_DIR:-$root/vendor/manim}" && pwd)
manim_text=$(cd "${MANIM_TEXT_DIR:-$root/vendor/manim-text}" && pwd)
fonts=${INTER_FONTS:-$HOME/Library/Fonts}
out=$root/public

wheel=$(ls "$manim_text"/dist-pyodide/manim_text-*-pyemscripten_*.whl 2>/dev/null | head -n 1 || true)
if [ -z "$wheel" ]; then
  echo "error: no manim-text wheel in $manim_text/dist-pyodide/." >&2
  echo "Build it there first (see $manim_text/README.md, 'Building')." >&2
  exit 1
fi

mkdir -p "$out/fonts"

echo "player: $manim/native"
(cd "$manim/native" && cargo build --release --lib --target wasm32-unknown-unknown \
    --no-default-features --features web)
rm -rf "$root/src/player"
wasm-bindgen --target web --out-dir "$root/src/player" --out-name manim \
    "$manim/native/target/wasm32-unknown-unknown/release/_native.wasm"

echo "python: $manim"
rm -f "$out/manim-src.zip"
(cd "$manim" && git ls-files manim | grep -v '\.so$' | zip -q "$out/manim-src.zip" -@)
(cd "$manim/web/py" && zip -q "$out/manim-src.zip" \
    browser_shims.py completion.py manim_web.py physics.py quaternion.py)

echo "text: $wheel"
rm -f "$out"/manim_text-*.whl
cp "$wheel" "$out/"
printf '{ "wheel": "%s" }\n' "$(basename "$wheel")" > "$out/artifacts.json"
cp "$fonts/Inter-VariableFont_opsz,wght.ttf" "$out/fonts/Inter.ttf"
cp "$fonts/Inter-Italic-VariableFont_opsz,wght.ttf" "$out/fonts/Inter-Italic.ttf"
curl -fsSL https://raw.githubusercontent.com/rsms/inter/master/LICENSE.txt > "$out/fonts/Inter-LICENSE.txt"
echo "done: $out"
