#!/bin/sh
# Builds manim's artifacts for the playground:
#   app/src/player/     the WASM player (manim's native crate, feature "web"),
#                   bundled by Vite
#   app/public/manim-src.zip   manim's Python source and browser helpers (app/py/)
#   app/public/manim_text-*.whl, app/public/fonts/   the manim-text wheel, Inter and
#                   JetBrains Mono (for Code)
#   app/public/wheels/  manim's pure-Python dependencies that Pyodide doesn't ship
#                   (pinned in scripts/wheels.txt), so the page needn't ask PyPI
#   app/public/artifacts.json  the wheels' file names, for the page
#
# MANIM_DIR and MANIM_TEXT_DIR default to the submodules under vendor/;
# point them at a working tree to work on both repositories at once.
# Build the manim-text wheel first, in that checkout (see its README).
# Needs: cargo with the wasm32-unknown-unknown target, the wasm-bindgen CLI
# at the version in native/Cargo.lock, zip, curl, python3 with pip.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
manim=$(cd "${MANIM_DIR:-$root/vendor/manim}" && pwd)
manim_text=$(cd "${MANIM_TEXT_DIR:-$root/vendor/manim-text}" && pwd)
fonts=${INTER_FONTS:-$HOME/Library/Fonts}
out=$root/app/public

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
rm -rf "$root/app/src/player"
wasm-bindgen --target web --out-dir "$root/app/src/player" --out-name manim \
    "$manim/native/target/wasm32-unknown-unknown/release/_native.wasm"

echo "python: $manim"
rm -f "$out/manim-src.zip"
(cd "$manim" && git ls-files manim | grep -v '\.so$' | zip -q "$out/manim-src.zip" -@)
# The worker imports these as top-level modules alongside the manim package.
(cd "$root/app/py" && zip -q "$out/manim-src.zip" \
    browser_shims.py completion.py manim_web.py physics.py quaternion.py)

echo "text: $wheel"
rm -f "$out"/manim_text-*.whl
cp "$wheel" "$out/"

echo "python wheels: scripts/wheels.txt"
rm -rf "$out/wheels"
mkdir -p "$out/wheels"
python3 -m pip download --quiet --only-binary=:all: --no-deps --python-version 3.14 --platform any \
    --dest "$out/wheels" -r "$root/scripts/wheels.txt"
deps=$(cd "$out/wheels" && ls *.whl | sed 's/.*/"&"/' | paste -sd, -)
revision=$(git -C "$manim" rev-parse --short=12 HEAD)
if ! git -C "$manim" diff --quiet HEAD; then revision="$revision-dirty"; fi
printf '{ "manimRevision": "%s", "wheel": "%s", "dependencies": [%s] }\n' \
    "$revision" "$(basename "$wheel")" "$deps" > "$out/artifacts.json"
cp "$fonts/Inter-VariableFont_opsz,wght.ttf" "$out/fonts/Inter.ttf"
cp "$fonts/Inter-Italic-VariableFont_opsz,wght.ttf" "$out/fonts/Inter-Italic.ttf"
curl -fsSL https://raw.githubusercontent.com/rsms/inter/master/LICENSE.txt > "$out/fonts/Inter-LICENSE.txt"
mono=https://raw.githubusercontent.com/JetBrains/JetBrainsMono/v2.304
curl -fsSL "$mono/fonts/ttf/JetBrainsMono-Regular.ttf" > "$out/fonts/JetBrainsMono.ttf"
curl -fsSL "$mono/OFL.txt" > "$out/fonts/JetBrainsMono-LICENSE.txt"
echo "done: $out"
