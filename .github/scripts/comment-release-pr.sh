#!/usr/bin/env bash
# Posts a pre-release verification summary comment onto the active release-please PR.
#
# Environment variables:
#   GH_TOKEN          - GITHUB_TOKEN with pull-requests: write
#   PR_NUMBER         - Numeric GitHub PR number
#   VERSION           - Candidate ngx-mat-select-search semver
#   ONLINE_DEPLOYED   - 'true' if online preview deployed on ngx-mat-select-search-example
#   PREVIEW_URL       - Live example preview URL (when ONLINE_DEPLOYED=true)
#   MAIN_PREVIEW_URL  - Optional live main-repo demo preview URL
#   RUN_URL           - Link to the example-repo Playwright E2E workflow run
set -euo pipefail

PR_NUMBER="${PR_NUMBER:?PR_NUMBER must be set}"
VERSION="${VERSION:?VERSION must be set}"

if ! [[ "$PR_NUMBER" =~ ^[0-9]+$ ]]; then
  echo "::error::Invalid PR_NUMBER: '$PR_NUMBER'"
  exit 1
fi

if [ "${ONLINE_DEPLOYED:-false}" = "true" ]; then
  BODY="$(printf '%s\n' \
    "### Pre-release Verification Passed for \`ngx-mat-select-search@${VERSION}\`" \
    "" \
    "- **Example App Preview**: ${PREVIEW_URL}" \
    "- **Example Repo E2E Run**: ${RUN_URL}" \
    "${MAIN_PREVIEW_URL:+- **Main Repo Demo Preview**: ${MAIN_PREVIEW_URL}}" \
    "- **Status**: Unit tests, lint, tarball build, online preview deployment, and Playwright E2E all passed." \
    "" \
    "Once you have verified the preview, merge this PR to create the GitHub Release and trigger the approval-gated npm staged publish (requires 2FA approval on npmjs.com).")"
else
  BODY="$(printf '%s\n' \
    "### Pre-release Verification Passed for \`ngx-mat-select-search@${VERSION}\` (Local E2E)" \
    "" \
    "${MAIN_PREVIEW_URL:+- **Main Repo Demo Preview**: ${MAIN_PREVIEW_URL}}" \
    "- **Status**: Unit tests, lint, tarball build, and local Playwright E2E against \`ngx-mat-select-search-example\` passed." \
    "- **Note**: Configure the \`EXAMPLE_REPO_TOKEN\` secret to also deploy an online GitHub Pages preview in \`ngx-mat-select-search-example\` automatically.")"
fi

REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must be set}"
gh pr comment "$PR_NUMBER" -R "$REPO" --body "$BODY"
