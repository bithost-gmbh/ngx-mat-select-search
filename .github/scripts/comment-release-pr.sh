#!/usr/bin/env bash
# Posts a pre-release verification summary comment onto the active release-please PR.
#
# Environment variables:
#   GH_TOKEN          - GITHUB_TOKEN with pull-requests: write
#   GITHUB_REPOSITORY - owner/repo
#   PR_NUMBER         - Numeric GitHub PR number
#   VERSION           - Candidate ngx-mat-select-search semver
#   ONLINE_DEPLOYED   - 'true' if online preview deployed on ngx-mat-select-search-example
#   PREVIEW_URL       - Live example preview URL (when ONLINE_DEPLOYED=true)
#   MAIN_PREVIEW_URL  - Optional live main-repo demo preview URL
#   RUN_URL           - Link to the example-repo Playwright E2E workflow run
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

REPO="$(sanitize_repo_slug "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must be set}" "GITHUB_REPOSITORY")"
PR_NUMBER="$(sanitize_digits "${PR_NUMBER:?PR_NUMBER must be set}" "PR_NUMBER" 1 10 true)"
VERSION="$(sanitize_semver "${VERSION:?VERSION must be set}" "VERSION")"
ONLINE_DEPLOYED="$(sanitize_bool "${ONLINE_DEPLOYED:-false}" "ONLINE_DEPLOYED")"

MAIN_PREVIEW_URL_CLEAN=""
if [ -n "${MAIN_PREVIEW_URL:-}" ]; then
  MAIN_PREVIEW_URL_CLEAN="$(sanitize_https_url "$MAIN_PREVIEW_URL" "MAIN_PREVIEW_URL" "bithost-gmbh.github.io")"
fi

if [ "$ONLINE_DEPLOYED" = "true" ]; then
  PREVIEW_URL_CLEAN="$(sanitize_https_url "${PREVIEW_URL:?PREVIEW_URL must be set}" "PREVIEW_URL" "bithost-gmbh.github.io")"
  RUN_URL_CLEAN="$(sanitize_https_url "${RUN_URL:?RUN_URL must be set}" "RUN_URL" "github.com")"
  BODY="$(printf '%s\n' \
    "### Pre-release Verification Passed for \`ngx-mat-select-search@${VERSION}\`" \
    "" \
    "- **Example App Preview**: ${PREVIEW_URL_CLEAN}" \
    "- **Example Repo E2E Run**: ${RUN_URL_CLEAN}" \
    "${MAIN_PREVIEW_URL_CLEAN:+- **Main Repo Demo Preview**: ${MAIN_PREVIEW_URL_CLEAN}}" \
    "- **Status**: Unit tests, lint, tarball build, online preview deployment, and Playwright E2E all passed." \
    "" \
    "Once you have verified the preview, merge this PR to create the GitHub Release and trigger the approval-gated npm staged publish (requires 2FA approval on npmjs.com).")"
else
  BODY="$(printf '%s\n' \
    "### Pre-release Verification Passed for \`ngx-mat-select-search@${VERSION}\` (Local E2E)" \
    "" \
    "${MAIN_PREVIEW_URL_CLEAN:+- **Main Repo Demo Preview**: ${MAIN_PREVIEW_URL_CLEAN}}" \
    "- **Status**: Unit tests, lint, tarball build, and local Playwright E2E against \`ngx-mat-select-search-example\` passed." \
    "- **Note**: Configure the \`EXAMPLE_REPO_TOKEN\` secret to also deploy an online GitHub Pages preview in \`ngx-mat-select-search-example\` automatically.")"
fi

gh pr comment -R "$REPO" --body "$BODY" -- "$PR_NUMBER"
