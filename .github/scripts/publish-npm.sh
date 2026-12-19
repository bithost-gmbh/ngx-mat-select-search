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
#   - Reconstructs all inputs via copy-by-allowlist (`sanitize.sh`), verifies npm CLI >= 11.15.0,
#     and runs `verify-tarball-safe.mjs` before invoking `npm stage publish`.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

PACKAGE_DIR="$(sanitize_path "${PACKAGE_DIR:?PACKAGE_DIR must be set}" "PACKAGE_DIR")"
SCRIPTS_DIR="$(sanitize_path "${SCRIPTS_DIR:?SCRIPTS_DIR must be set}" "SCRIPTS_DIR")"
NPM_TAG="$(sanitize_npm_tag "${NPM_TAG:-latest}" "NPM_TAG")"

EXPECTED_VERSION_CLEAN=""
if [ -n "${EXPECTED_VERSION:-}" ]; then
  EXPECTED_VERSION_CLEAN="$(sanitize_semver "$EXPECTED_VERSION" "EXPECTED_VERSION")"
fi

SUMMARY_FILE=""
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  SUMMARY_FILE="$(sanitize_path "$GITHUB_STEP_SUMMARY" "GITHUB_STEP_SUMMARY")"
fi

node -- "${SCRIPTS_DIR}/verify-npm-oidc-version.mjs"

RAW_TGZ="$(find "$PACKAGE_DIR" -maxdepth 1 -name '*.tgz' | head -n 1)"
if [ -z "$RAW_TGZ" ]; then
  echo "::error::No release tarball found in ${PACKAGE_DIR}"
  exit 1
fi
TGZ="$(sanitize_tarball_name "$RAW_TGZ" "TGZ")"
if [ ! -f "$TGZ" ]; then
  echo "::error::Release tarball not found: ${TGZ}"
  exit 1
fi

# Strictly verify tarball entries, manifest, tslib-only deps, and zero scripts before staging
PKG_NAME="ngx-mat-select-search"
RAW_PKG_VERSION="$(TGZ_PATH="$TGZ" EXPECTED_VERSION="$EXPECTED_VERSION_CLEAN" node -- "${SCRIPTS_DIR}/verify-tarball-safe.mjs")"
PKG_VERSION="$(sanitize_semver "$RAW_PKG_VERSION" "PKG_VERSION")"

echo "Staging ${PKG_NAME}@${PKG_VERSION} (${TGZ}) with dist-tag '${NPM_TAG}'"
npm stage publish --tag "$NPM_TAG" --provenance --access public -- "$TGZ"

if [ -n "$SUMMARY_FILE" ]; then
  {
    echo "### Staged on npm: \`${PKG_NAME}@${PKG_VERSION}\` (tag: \`${NPM_TAG}\`)"
    echo ""
    echo "This version is now in the npm staging queue and is **not publicly installable yet**."
    echo ""
    echo "1. Open your **Staged Packages** tab on [npmjs.com](https://www.npmjs.com/) (or run \`npm stage list ngx-mat-select-search\` + \`npm stage approve <stage-id>\`) and approve with **2FA**."
    echo "2. Once live on npm, optionally trigger **Release & Preview -> \`mode: sync-example\`** (or [\`sync-package.yml\`](https://github.com/bithost-gmbh/ngx-mat-select-search-example/actions/workflows/sync-package.yml) with \`version=${PKG_VERSION}\`) to open a PR updating StackBlitz."
  } >> "$SUMMARY_FILE"
fi
