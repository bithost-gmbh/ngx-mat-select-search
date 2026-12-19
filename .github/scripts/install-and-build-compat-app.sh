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

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

APP_DIR="$(sanitize_path "${APP_DIR:?APP_DIR must be set}" "APP_DIR")"
TGZ_DIR="$(sanitize_path "${TGZ_DIR:?TGZ_DIR must be set}" "TGZ_DIR")"
SCRIPTS_DIR="$(sanitize_path "${SCRIPTS_DIR:?SCRIPTS_DIR must be set}" "SCRIPTS_DIR")"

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

TGZ_PATH="$TGZ" node -- "${SCRIPTS_DIR}/verify-tarball-safe.mjs" >/dev/null

cd -- "$APP_DIR"
node -- "${SCRIPTS_DIR}/set-tarball-dep.mjs" package.json "$TGZ"
rm -f -- package-lock.json
npm install --no-audit --no-fund
npm run build
