#!/usr/bin/env bash
# Serves a pre-built Angular dist directory on localhost using static-server.mjs
# and runs the Playwright E2E suite from E2E_DIR against it.
#
# Environment variables:
#   SERVE_DIR    - Directory containing built index.html + JS/CSS bundles
#   E2E_DIR      - Path to checkout of ngx-mat-select-search-example (Playwright runner)
#   SCRIPTS_DIR  - Path to .github/scripts containing static-server.mjs
#   PORT         - Local port to bind (default: 4209)
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

SERVE_DIR="$(sanitize_path "${SERVE_DIR:?SERVE_DIR must be set}" "SERVE_DIR")"
E2E_DIR="$(sanitize_path "${E2E_DIR:?E2E_DIR must be set}" "E2E_DIR")"
SCRIPTS_DIR="$(sanitize_path "${SCRIPTS_DIR:?SCRIPTS_DIR must be set}" "SCRIPTS_DIR")"
PORT="$(sanitize_port "${PORT:-4209}" "PORT")"

if [ ! -f "${SERVE_DIR}/index.html" ]; then
  echo "::error::Expected built index.html in ${SERVE_DIR}"
  exit 1
fi

cd -- "$E2E_DIR"
npm ci
npx playwright install --with-deps chromium

node -- "${SCRIPTS_DIR}/static-server.mjs" "$SERVE_DIR" "$PORT" &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT

# Wait briefly for localhost server to accept connections
for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:${PORT}/" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

BASE_URL="http://127.0.0.1:${PORT}/" npm run e2e
