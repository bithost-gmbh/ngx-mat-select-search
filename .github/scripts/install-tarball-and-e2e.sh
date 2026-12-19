#!/usr/bin/env bash
# Installs dependencies + a candidate ngx-mat-select-search .tgz into an
# ngx-mat-select-search-example checkout, builds the production app, and runs
# its Playwright E2E suite locally against dist/browser.
#
# Environment variables:
#   EXAMPLE_DIR          - Path to ngx-mat-select-search-example checkout (default: $PWD)
#   TGZ_DIR              - Directory containing the candidate *.tgz tarball
#   SCRIPTS_DIR          - Optional path to .github/scripts (defaults to this script's directory)
#   EXPECTED_LIB_VERSION - Optional version asserted against the rendered .version-info banner
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

EXAMPLE_DIR="$(sanitize_path "${EXAMPLE_DIR:-$PWD}" "EXAMPLE_DIR")"
TGZ_DIR="$(sanitize_path "${TGZ_DIR:?TGZ_DIR must be set}" "TGZ_DIR")"
SCRIPTS_DIR_CLEAN="$(sanitize_path "${SCRIPTS_DIR:-$SCRIPT_DIR}" "SCRIPTS_DIR")"

EXPECTED_LIB_VERSION_CLEAN=""
if [ -n "${EXPECTED_LIB_VERSION:-}" ]; then
  EXPECTED_LIB_VERSION_CLEAN="$(sanitize_semver "$EXPECTED_LIB_VERSION" "EXPECTED_LIB_VERSION")"
fi

RAW_TGZ="$(find "$TGZ_DIR" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [ -z "$RAW_TGZ" ]; then
  echo "::error::No candidate .tgz found in ${TGZ_DIR}"
  exit 1
fi
TGZ="$(sanitize_tarball_name "$RAW_TGZ" "TGZ")"
if [ ! -f "$TGZ" ]; then
  echo "::error::Candidate .tgz not found: ${TGZ}"
  exit 1
fi

TGZ_PATH="$TGZ" EXPECTED_VERSION="$EXPECTED_LIB_VERSION_CLEAN" \
  node -- "${SCRIPTS_DIR_CLEAN}/verify-tarball-safe.mjs" >/dev/null

cd -- "$EXAMPLE_DIR"
npm ci
npm install --no-save --ignore-scripts --legacy-peer-deps -- "$TGZ"
npm run build
npx playwright install --with-deps chromium
if [ -n "$EXPECTED_LIB_VERSION_CLEAN" ]; then
  E2E_SERVE_DIST=1 EXPECTED_LIB_VERSION="$EXPECTED_LIB_VERSION_CLEAN" npm run e2e
else
  E2E_SERVE_DIST=1 npm run e2e
fi
