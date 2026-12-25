#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUTPUT_DIR="${1:-$ROOT_DIR/_site}"
WEB_BUILD_DIR="$ROOT_DIR/.web-build"

if ! command -v wasm-pack >/dev/null 2>&1; then
  printf '%s\n' "wasm-pack is required to build the DJ Party Pages artifact." >&2
  exit 2
fi

if [[ ! -x "$ROOT_DIR/node_modules/.bin/tsc" ]]; then
  printf '%s\n' "TypeScript dependencies are missing. Run npm install first." >&2
  exit 2
fi

rm -rf "$OUTPUT_DIR" "$WEB_BUILD_DIR"
mkdir -p "$OUTPUT_DIR/pkg"

npm --prefix "$ROOT_DIR" run build:web

wasm-pack build "$ROOT_DIR" \
  --target web \
  --release \
  --no-typescript \
  --out-dir "$OUTPUT_DIR/pkg" \
  --out-name dj_party

cp "$ROOT_DIR/web/index.html" "$OUTPUT_DIR/index.html"
cp "$WEB_BUILD_DIR"/*.js "$OUTPUT_DIR/"
cp "$ROOT_DIR/web/styles.css" "$OUTPUT_DIR/styles.css"
cp "$ROOT_DIR/web/multiplayer.css" "$OUTPUT_DIR/multiplayer.css"
cp "$ROOT_DIR/web/shared-assets.css" "$OUTPUT_DIR/shared-assets.css"
cp "$ROOT_DIR/web/library.css" "$OUTPUT_DIR/library.css"
cp "$ROOT_DIR/web/library-imports.css" "$OUTPUT_DIR/library-imports.css"
cp "$ROOT_DIR/web/analysis.css" "$OUTPUT_DIR/analysis.css"
cp "$ROOT_DIR/web/monitoring.css" "$OUTPUT_DIR/monitoring.css"
cp "$ROOT_DIR/web/effects.css" "$OUTPUT_DIR/effects.css"
cp "$ROOT_DIR/web/settings.css" "$OUTPUT_DIR/settings.css"
cp "$ROOT_DIR/web/favicon.svg" "$OUTPUT_DIR/favicon.svg"
cp "$ROOT_DIR/web/social-preview.png" "$OUTPUT_DIR/social-preview.png"
touch "$OUTPUT_DIR/.nojekyll"

for required in \
  "$OUTPUT_DIR/index.html" \
  "$OUTPUT_DIR/app.js" \
  "$OUTPUT_DIR/mixer-app.js" \
  "$OUTPUT_DIR/multiplayer.js" \
  "$OUTPUT_DIR/shared-session.js" \
  "$OUTPUT_DIR/shared-session-transport.js" \
  "$OUTPUT_DIR/shared-playback.js" \
  "$OUTPUT_DIR/media-transport.js" \
  "$OUTPUT_DIR/shared-assets.js" \
  "$OUTPUT_DIR/collaborative-assets.js" \
  "$OUTPUT_DIR/collaborative-mixer.js" \
  "$OUTPUT_DIR/collaborative-playback.js" \
  "$OUTPUT_DIR/track-identity.js" \
  "$OUTPUT_DIR/library.js" \
  "$OUTPUT_DIR/library-imports.js" \
  "$OUTPUT_DIR/archive-import.js" \
  "$OUTPUT_DIR/analysis-cache.js" \
  "$OUTPUT_DIR/analysis-worker.js" \
  "$OUTPUT_DIR/performance.js" \
  "$OUTPUT_DIR/output-routing.js" \
  "$OUTPUT_DIR/effects.js" \
  "$OUTPUT_DIR/settings.js" \
  "$OUTPUT_DIR/styles.css" \
  "$OUTPUT_DIR/multiplayer.css" \
  "$OUTPUT_DIR/shared-assets.css" \
  "$OUTPUT_DIR/library.css" \
  "$OUTPUT_DIR/library-imports.css" \
  "$OUTPUT_DIR/analysis.css" \
  "$OUTPUT_DIR/monitoring.css" \
  "$OUTPUT_DIR/effects.css" \
  "$OUTPUT_DIR/settings.css" \
  "$OUTPUT_DIR/favicon.svg" \
  "$OUTPUT_DIR/social-preview.png" \
  "$OUTPUT_DIR/pkg/dj_party.js" \
  "$OUTPUT_DIR/pkg/dj_party_bg.wasm"
do
  if [[ ! -s "$required" ]]; then
    printf 'Missing or empty Pages asset: %s\n' "$required" >&2
    exit 3
  fi
done

printf 'Built DJ Party Pages artifact at %s\n' "$OUTPUT_DIR"
