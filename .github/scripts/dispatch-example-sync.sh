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

if [ -z "${EXAMPLE_REPO_TOKEN:-}" ]; then
  echo "::notice::EXAMPLE_REPO_TOKEN is not set; skipping automatic PR in ngx-mat-select-search-example."
  exit 0
fi

VERSION="${VERSION:-}"
if [ -z "$VERSION" ] && [ -n "${PACKAGE_JSON:-}" ] && [ -f "$PACKAGE_JSON" ]; then
  VERSION="$(jq -r .version "$PACKAGE_JSON")"
fi

if [ -z "$VERSION" ]; then
  echo "::error::VERSION must be set (or PACKAGE_JSON must point to a valid package.json)"
  exit 1
fi

if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "::error::Invalid VERSION: '$VERSION'"
  exit 1
fi

export GH_TOKEN="$EXAMPLE_REPO_TOKEN"
gh workflow run sync-package.yml \
  -R bithost-gmbh/ngx-mat-select-search-example \
  --ref master \
  -f version="$VERSION"
