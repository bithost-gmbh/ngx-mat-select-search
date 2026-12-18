#!/usr/bin/env bash
# Installs dependencies + a candidate ngx-mat-select-search .tgz into an
# ngx-mat-select-search-example checkout, builds the production app, and runs
# its Playwright E2E suite locally against dist/browser.
#
# Environment variables:
#   EXAMPLE_DIR          - Path to ngx-mat-select-search-example checkout (default: $PWD)
#   TGZ_DIR              - Directory containing the candidate *.tgz tarball
#   EXPECTED_LIB_VERSION - Optional version asserted against the rendered .version-info banner
set -euo pipefail

EXAMPLE_DIR="${EXAMPLE_DIR:-$PWD}"
TGZ_DIR="${TGZ_DIR:?TGZ_DIR must be set}"

TGZ="$(find "$TGZ_DIR" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [ -z "$TGZ" ] || [ ! -f "$TGZ" ]; then
  echo "::error::No candidate .tgz found in $TGZ_DIR"
  exit 1
fi

if [ -n "${SCRIPTS_DIR:-}" ] && [ -f "${SCRIPTS_DIR}/verify-tarball-safe.mjs" ]; then
  TGZ_PATH="$TGZ" EXPECTED_VERSION="${EXPECTED_LIB_VERSION:-}" node "${SCRIPTS_DIR}/verify-tarball-safe.mjs" >/dev/null
fi

cd "$EXAMPLE_DIR"
npm ci
npm install --no-save --ignore-scripts "$TGZ"
npm run build
npx playwright install --with-deps chromium
E2E_SERVE_DIST=1 npm run e2e
