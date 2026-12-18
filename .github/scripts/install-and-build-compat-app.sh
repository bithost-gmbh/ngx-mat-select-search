#!/usr/bin/env bash
# Installs a candidate ngx-mat-select-search .tgz into an Angular consumer snapshot
# (dropping its historical lockfile so npm resolves the local tarball cleanly) and
# runs its production build.
#
# Environment variables:
#   APP_DIR      - Path to the checked-out Angular consumer app snapshot
#   TGZ_DIR      - Directory containing the candidate *.tgz tarball
#   SCRIPTS_DIR  - Path to .github/scripts containing set-tarball-dep.mjs
set -euo pipefail

APP_DIR="${APP_DIR:?APP_DIR must be set}"
TGZ_DIR="${TGZ_DIR:?TGZ_DIR must be set}"
SCRIPTS_DIR="${SCRIPTS_DIR:?SCRIPTS_DIR must be set}"

TGZ="$(find "$TGZ_DIR" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [ -z "$TGZ" ] || [ ! -f "$TGZ" ]; then
  echo "::error::No candidate .tgz found in $TGZ_DIR"
  exit 1
fi

TGZ_PATH="$TGZ" node "${SCRIPTS_DIR}/verify-tarball-safe.mjs" >/dev/null

cd "$APP_DIR"
node "${SCRIPTS_DIR}/set-tarball-dep.mjs" package.json "$TGZ"
rm -f package-lock.json
npm install --no-audit --no-fund
npm run build
