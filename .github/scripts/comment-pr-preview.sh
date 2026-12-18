#!/usr/bin/env bash
# Posts clickable live preview link(s) directly onto a pull request after
# `/preview` completes.
#
# Environment variables:
#   GH_TOKEN            - GITHUB_TOKEN with pull-requests: write
#   GITHUB_REPOSITORY   - owner/repo
#   PR_NUMBER           - Numeric GitHub PR number
#   TARGET_SHA          - 40-char commit SHA that was built
#   MAIN_PREVIEW_URL    - Live main-repo demo preview URL
#   EXAMPLE_PREVIEW_URL - Optional live example-app preview URL
#   EXAMPLE_RUN_URL     - Optional example-repo Playwright E2E run URL
set -euo pipefail

REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must be set}"
PR_NUMBER="${PR_NUMBER:?PR_NUMBER must be set}"
TARGET_SHA="${TARGET_SHA:?TARGET_SHA must be set}"
MAIN_PREVIEW_URL="${MAIN_PREVIEW_URL:?MAIN_PREVIEW_URL must be set}"

if ! [[ "$PR_NUMBER" =~ ^[0-9]+$ ]]; then
  echo "::error::Invalid PR_NUMBER: '$PR_NUMBER'"
  exit 1
fi

SHORT_SHA="${TARGET_SHA:0:7}"

LINES=(
  "### Live PR Preview Ready (\`${SHORT_SHA}\`)"
  ""
  "- **Demo Preview**: ${MAIN_PREVIEW_URL}"
)

if [ -n "${EXAMPLE_PREVIEW_URL:-}" ]; then
  LINES+=("- **Example App Preview**: ${EXAMPLE_PREVIEW_URL}")
fi

if [ -n "${EXAMPLE_RUN_URL:-}" ]; then
  LINES+=("- **Example Repo E2E Run**: ${EXAMPLE_RUN_URL}")
fi

LINES+=(
  ""
  "_Deployed to \`/pr-${PR_NUMBER}/\` without modifying the live \`/\` or \`/master/\` sites. Comment \`/preview\` again after new commits to refresh (or \`/preview --with-example\` to also build & E2E-test the example app)._"
)

BODY="$(printf '%s\n' "${LINES[@]}")"
gh pr comment "$PR_NUMBER" -R "$REPO" --body "$BODY"
