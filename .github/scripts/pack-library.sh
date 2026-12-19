#!/usr/bin/env bash
# Builds the Angular library (ng-packagr -> dist-lib/) and packs it into a .tgz tarball.
#
# Environment variables:
#   OUTPUT_DIR    - Directory where the packed .tgz will be written (default: "$PWD/artifacts")
#   GITHUB_OUTPUT - Optional GitHub Actions output file; receives `version` and `tgz_path`
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

OUTPUT_DIR="$(sanitize_path "${OUTPUT_DIR:-$PWD/artifacts}" "OUTPUT_DIR")"
OUTPUT_FILE=""
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  OUTPUT_FILE="$(sanitize_path "$GITHUB_OUTPUT" "GITHUB_OUTPUT")"
fi

mkdir -p -- "$OUTPUT_DIR"

npm run build-lib
(cd -- dist-lib && npm pack --pack-destination "$OUTPUT_DIR")

RAW_VERSION="$(node -p "require('./dist-lib/package.json').version")"
VERSION="$(sanitize_semver "$RAW_VERSION" "dist-lib/package.json version")"

RAW_TGZ_PATH="$(find "$OUTPUT_DIR" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [ -z "$RAW_TGZ_PATH" ]; then
  echo "::error::Expected packed .tgz tarball in ${OUTPUT_DIR}, found none."
  exit 1
fi
TGZ_PATH="$(sanitize_tarball_name "$RAW_TGZ_PATH" "TGZ_PATH")"
if [ ! -f "$TGZ_PATH" ]; then
  echo "::error::Expected packed .tgz tarball not found: ${TGZ_PATH}"
  exit 1
fi

echo "Packed ngx-mat-select-search@${VERSION} -> ${TGZ_PATH}"
ls -la -- "$OUTPUT_DIR"

if [ -n "$OUTPUT_FILE" ]; then
  {
    echo "version=${VERSION}"
    echo "tgz_path=${TGZ_PATH}"
  } >> "$OUTPUT_FILE"
fi
