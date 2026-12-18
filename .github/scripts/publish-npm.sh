#!/usr/bin/env bash
# Publishes a pre-verified ngx-mat-select-search .tgz tarball to npm using
# OIDC Trusted Publishing (with automatic SLSA provenance, no NPM_TOKEN).
#
# Environment variables:
#   PACKAGE_DIR      - Directory containing the downloaded *.tgz release artifact
#   EXPECTED_VERSION - Optional expected semver to double-check against package/package.json
#   NPM_TAG          - npm dist-tag to publish under (default: 'latest')
#   SCRIPTS_DIR      - Path to .github/scripts containing verify-npm-oidc-version.mjs
#
# Security:
#   - Must ONLY run inside the approval-gated `npm-publish` GitHub Environment
#     restricted to `master`, using scripts checked out from `master`.
#   - Verifies npm CLI >= 11.5.1, validates NPM_TAG, and checks that the tarball's
#     package name is `ngx-mat-select-search` (and version matches EXPECTED_VERSION
#     when provided) before invoking `npm publish`.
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

# Verify tarball metadata before publishing
PKG_META="$(tar -xOf "$TGZ" package/package.json)"
PKG_NAME="$(echo "$PKG_META" | jq -r .name)"
PKG_VERSION="$(echo "$PKG_META" | jq -r .version)"

if [ "$PKG_NAME" != "ngx-mat-select-search" ]; then
  echo "::error::Refusing to publish unexpected package name '${PKG_NAME}'"
  exit 1
fi

if [ -n "${EXPECTED_VERSION:-}" ] && [ "$PKG_VERSION" != "$EXPECTED_VERSION" ]; then
  echo "::error::Tarball version '${PKG_VERSION}' does not match expected version '${EXPECTED_VERSION}'"
  exit 1
fi

echo "Publishing ${PKG_NAME}@${PKG_VERSION} (${TGZ}) with dist-tag '${NPM_TAG}'"
npm publish "$TGZ" --tag "$NPM_TAG" --provenance --access public
