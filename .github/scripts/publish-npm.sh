#!/usr/bin/env bash
# Stages a pre-verified ngx-mat-select-search .tgz tarball on npm using
# stage-only OIDC Trusted Publishing (`npm stage publish`, automatic SLSA
# provenance, no NPM_TOKEN). The version remains non-public until a maintainer
# approves it with 2FA on npmjs.com (Staged Packages tab) or via `npm stage approve`.
#
# Environment variables:
#   PACKAGE_DIR      - Directory containing the downloaded *.tgz release artifact
#   EXPECTED_VERSION - Optional expected semver to double-check against package/package.json
#   NPM_TAG          - npm dist-tag to stage under (default: 'latest')
#   SCRIPTS_DIR      - Path to .github/scripts containing verify-npm-oidc-version.mjs
#
# Security:
#   - Must ONLY run inside the approval-gated `npm-publish` GitHub Environment
#     restricted to `master`, using scripts checked out from `master`.
#   - Verifies npm CLI >= 11.15.0, validates NPM_TAG, and checks that the tarball's
#     package name is `ngx-mat-select-search` (and version matches EXPECTED_VERSION
#     when provided) before invoking `npm stage publish`.
set -euo pipefail

PACKAGE_DIR="${PACKAGE_DIR:?PACKAGE_DIR must be set}"
SCRIPTS_DIR="${SCRIPTS_DIR:?SCRIPTS_DIR must be set}"
NPM_TAG="${NPM_TAG:-latest}"

if ! [[ "$NPM_TAG" =~ ^[a-z0-9][a-z0-9._-]*$ ]]; then
  echo "::error::Invalid npm dist-tag: '$NPM_TAG'"
  exit 1
fi

node "${SCRIPTS_DIR}/verify-npm-oidc-version.mjs"

TGZ="$(find "$PACKAGE_DIR" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [ -z "$TGZ" ] || [ ! -f "$TGZ" ]; then
  echo "::error::No release tarball found in ${PACKAGE_DIR}"
  exit 1
fi

# Verify tarball metadata before staging
PKG_META="$(tar -xOf "$TGZ" package/package.json)"
PKG_NAME="$(echo "$PKG_META" | jq -r .name)"
PKG_VERSION="$(echo "$PKG_META" | jq -r .version)"

if [ "$PKG_NAME" != "ngx-mat-select-search" ]; then
  echo "::error::Refusing to stage unexpected package name '${PKG_NAME}'"
  exit 1
fi

if [ -n "${EXPECTED_VERSION:-}" ] && [ "$PKG_VERSION" != "$EXPECTED_VERSION" ]; then
  echo "::error::Tarball version '${PKG_VERSION}' does not match expected version '${EXPECTED_VERSION}'"
  exit 1
fi

echo "Staging ${PKG_NAME}@${PKG_VERSION} (${TGZ}) with dist-tag '${NPM_TAG}'"
npm stage publish "$TGZ" --tag "$NPM_TAG" --provenance --access public

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  {
    echo "### Staged on npm: \`${PKG_NAME}@${PKG_VERSION}\` (tag: \`${NPM_TAG}\`)"
    echo ""
    echo "This version is now in the npm staging queue and is **not publicly installable yet**."
    echo ""
    echo "1. Open your **Staged Packages** tab on [npmjs.com](https://www.npmjs.com/) (or run \`npm stage list ngx-mat-select-search\` + \`npm stage approve <stage-id>\`) and approve with **2FA**."
    echo "2. Once live on npm, optionally trigger **Release & Preview -> \`mode: sync-example\`** (or [\`sync-package.yml\`](https://github.com/bithost-gmbh/ngx-mat-select-search-example/actions/workflows/sync-package.yml) with \`version=${PKG_VERSION}\`) to open a PR updating StackBlitz."
  } >> "$GITHUB_STEP_SUMMARY"
fi
