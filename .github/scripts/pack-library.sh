#!/usr/bin/env bash
# Builds the Angular library (ng-packagr -> dist-lib/) and packs it into a .tgz tarball.
#
# Environment variables:
#   OUTPUT_DIR   - Directory where the packed .tgz will be written (default: "$PWD/artifacts")
#   GITHUB_OUTPUT - Optional GitHub Actions output file; receives `version` and `tgz_path`
set -euo pipefail

OUTPUT_DIR="${OUTPUT_DIR:-$PWD/artifacts}"
mkdir -p "$OUTPUT_DIR"

npm run build-lib
(cd dist-lib && npm pack --pack-destination "$OUTPUT_DIR")

VERSION="$(node -p "require('./dist-lib/package.json').version")"
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "::error::Unexpected package version in dist-lib/package.json: '$VERSION'"
  exit 1
fi

TGZ_PATH="$(find "$OUTPUT_DIR" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [ -z "$TGZ_PATH" ] || [ ! -f "$TGZ_PATH" ]; then
  echo "::error::Expected packed .tgz tarball in $OUTPUT_DIR, found none."
  exit 1
fi

echo "Packed ngx-mat-select-search@${VERSION} -> ${TGZ_PATH}"
ls -la "$OUTPUT_DIR"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "version=${VERSION}"
    echo "tgz_path=${TGZ_PATH}"
  } >> "$GITHUB_OUTPUT"
fi
