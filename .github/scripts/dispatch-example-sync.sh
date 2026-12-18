#!/usr/bin/env bash
# Triggers sync-package.yml in bithost-gmbh/ngx-mat-select-search-example after a
# successful npm publish so an automated, E2E-verified PR updates StackBlitz.
#
# Environment variables:
#   EXAMPLE_REPO_TOKEN - Fine-grained PAT scoped to ngx-mat-select-search-example
#                        (if unset, logs a notice and exits 0)
#   VERSION            - Newly published ngx-mat-select-search semver
#
# Security:
#   Must ONLY run from a clean, trusted job whose scripts were checked out from `master`.
set -euo pipefail

if [ -z "${EXAMPLE_REPO_TOKEN:-}" ]; then
  echo "::notice::EXAMPLE_REPO_TOKEN is not set; skipping automatic PR in ngx-mat-select-search-example."
  exit 0
fi

VERSION="${VERSION:?VERSION must be set}"
if ! [[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]; then
  echo "::error::Invalid VERSION: '$VERSION'"
  exit 1
fi

export GH_TOKEN="$EXAMPLE_REPO_TOKEN"
gh workflow run sync-package.yml \
  -R bithost-gmbh/ngx-mat-select-search-example \
  --ref master \
  -f version="$VERSION"
