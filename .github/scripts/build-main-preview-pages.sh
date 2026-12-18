#!/usr/bin/env bash
# Builds an atomic GitHub Pages artifact for the main repository that preserves the
# live `master` demo at `/` while adding a candidate preview under `/<SUBPATH>/`.
#
# Environment variables:
#   MASTER_DIR    - Checkout of ngx-mat-select-search at `master`
#   CANDIDATE_DIR - Checkout of ngx-mat-select-search at the preview ref
#   SUBPATH       - URL subpath for the candidate preview (e.g. `pr-657` or `prerelease`)
#   OUT_DIR       - Output directory for the combined GitHub Pages artifact (default: "$PWD/pages-site")
#
# Security:
#   Runs in an unprivileged build job with `contents: read` and ZERO secrets;
#   the resulting static HTML/JS/CSS directory is uploaded as a Pages artifact and
#   deployed by a separate `deploy-main-preview` job.
set -euo pipefail

MASTER_DIR="${MASTER_DIR:?MASTER_DIR must be set}"
CANDIDATE_DIR="${CANDIDATE_DIR:?CANDIDATE_DIR must be set}"
SUBPATH="${SUBPATH:?SUBPATH must be set}"
OUT_DIR="${OUT_DIR:-$PWD/pages-site}"

if ! [[ "$SUBPATH" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || [ "$SUBPATH" = "master" ]; then
  echo "::error::Invalid preview subpath '${SUBPATH}'"
  exit 1
fi

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR" "${OUT_DIR}/${SUBPATH}"

echo "Building production master demo for /ngx-mat-select-search/ ..."
(
  cd "$MASTER_DIR"
  npm ci
  npm run build.ci
)
cp -r "${MASTER_DIR}/dist/browser/." "${OUT_DIR}/"

echo "Building candidate preview demo for /ngx-mat-select-search/${SUBPATH}/ ..."
(
  cd "$CANDIDATE_DIR"
  npm ci
  npm run build -- --progress=false --base-href="/ngx-mat-select-search/${SUBPATH}/"
)
cp -r "${CANDIDATE_DIR}/dist/browser/." "${OUT_DIR}/${SUBPATH}/"

echo "Combined GitHub Pages site ready at ${OUT_DIR} (root=/ and preview=/${SUBPATH}/)"
