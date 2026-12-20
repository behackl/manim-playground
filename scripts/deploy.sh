#!/bin/sh
# Builds the site and copies it to behackl.dev/manim/web/.
#
#   sh scripts/deploy.sh           a dry run: what would change on the server
#   sh scripts/deploy.sh --go      build and deploy
#
# The artifacts in app/public/ (pnpm build:artifacts) must be there. The server
# directory gets exactly dist/: files that aren't in it are deleted.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
target=${DEPLOY_TARGET:-www-data@benjamin:/var/www/behackl.dev/manim/web/}
cd "$root"

for file in app/public/manim-src.zip app/public/artifacts.json app/src/player/manim_bg.wasm; do
  if [ ! -e "$file" ]; then
    echo "error: $file is missing; run pnpm build:artifacts first." >&2
    exit 1
  fi
done

pnpm build
if [ "${1:-}" = "--go" ]; then
  rsync -rlvz --delete dist/ "$target"
  echo "deployed to $target"
else
  rsync -rlvz --delete --dry-run dist/ "$target"
  echo "dry run; deploy with: sh scripts/deploy.sh --go"
fi
