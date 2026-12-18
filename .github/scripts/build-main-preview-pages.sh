#!/usr/bin/env bash
# Assembles an atomic GitHub Pages artifact for the main repository that preserves
# the live `master` demo at `/` while placing a pre-built candidate demo under `/<SUBPATH>/`.
#
# Environment variables:
#   MASTER_DIR         - Checkout of ngx-mat-select-search at `master`
#   CANDIDATE_DIST_DIR - Directory containing static dist/browser files built in an isolated job
#   SUBPATH            - URL subpath for the candidate preview (e.g. `pr-657` or `prerelease`)
#   OUT_DIR            - Output directory for the combined GitHub Pages artifact (default: "$PWD/pages-site")
#
# Security:
#   - Never executes candidate PR code in the assembly VM; only copies static files
#     from CANDIDATE_DIST_DIR (verified to contain index.html and no symlinks) into
#     `${OUT_DIR}/${SUBPATH}/` after building the trusted `master` demo into `${OUT_DIR}/`.
set -euo pipefail

MASTER_DIR="${MASTER_DIR:?MASTER_DIR must be set}"
CANDIDATE_DIST_DIR="${CANDIDATE_DIST_DIR:?CANDIDATE_DIST_DIR must be set}"
SUBPATH="${SUBPATH:?SUBPATH must be set}"
OUT_DIR="${OUT_DIR:-$PWD/pages-site}"

if ! [[ "$SUBPATH" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || [ "$SUBPATH" = "master" ]; then
  echo "::error::Invalid preview subpath '${SUBPATH}'"
  exit 1
fi

if [ ! -f "${CANDIDATE_DIST_DIR}/index.html" ]; then
  echo "::error::Expected index.html inside CANDIDATE_DIST_DIR (${CANDIDATE_DIST_DIR})"
  exit 1
fi

# Reject symlinks in the untrusted candidate artifact so nothing can escape OUT_DIR
if [ -n "$(find "$CANDIDATE_DIST_DIR" -type l -print -quit)" ]; then
  echo "::error::Refusing candidate demo artifact containing symbolic links"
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

echo "Copying pre-built candidate demo into /ngx-mat-select-search/${SUBPATH}/ ..."
cp -r "${CANDIDATE_DIST_DIR}/." "${OUT_DIR}/${SUBPATH}/"

echo "Combined GitHub Pages site ready at ${OUT_DIR} (root=/ and preview=/${SUBPATH}/)"
