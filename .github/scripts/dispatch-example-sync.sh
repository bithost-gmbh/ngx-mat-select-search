#!/usr/bin/env bash
# Triggers sync-package.yml in bithost-gmbh/ngx-mat-select-search-example after a
# successful npm publish so an automated, E2E-verified PR updates StackBlitz.
#
# Environment variables:
#   EXAMPLE_REPO_TOKEN - Fine-grained PAT scoped to ngx-mat-select-search-example
#                        (if unset, logs a notice and exits 0)
#   VERSION            - Published ngx-mat-select-search semver (if empty, read from PACKAGE_JSON)
#   PACKAGE_JSON       - Optional path to package.json used when VERSION is empty
#
# Security:
#   Must ONLY run from a clean, trusted job whose scripts were checked out from `master`.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

if [ -z "${EXAMPLE_REPO_TOKEN:-}" ]; then
  echo "::notice::EXAMPLE_REPO_TOKEN is not set; skipping automatic PR in ngx-mat-select-search-example."
  exit 0
fi

RAW_VERSION="${VERSION:-}"
if [ -z "$RAW_VERSION" ] && [ -n "${PACKAGE_JSON:-}" ]; then
  CLEAN_PACKAGE_JSON="$(sanitize_path "$PACKAGE_JSON" "PACKAGE_JSON")"
  if [ -f "$CLEAN_PACKAGE_JSON" ]; then
    RAW_VERSION="$(jq -r .version -- "$CLEAN_PACKAGE_JSON")"
  fi
fi

if [ -z "$RAW_VERSION" ]; then
  echo "::error::VERSION must be set (or PACKAGE_JSON must point to a valid package.json)"
  exit 1
fi

VERSION="$(sanitize_semver "$RAW_VERSION" "VERSION")"

export GH_TOKEN="$EXAMPLE_REPO_TOKEN"
gh workflow run sync-package.yml \
  -R bithost-gmbh/ngx-mat-select-search-example \
  --ref master \
  -f version="$VERSION"
