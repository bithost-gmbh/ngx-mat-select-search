#!/usr/bin/env bash
# Posts (or updates in-place) a clickable live preview link comment directly
# onto a pull request after a PR preview deployment finishes.
#
# Environment variables:
#   GH_TOKEN            - GITHUB_TOKEN with pull-requests: write
#   GITHUB_REPOSITORY   - owner/repo
#   PR_NUMBER           - Numeric GitHub PR number
#   TARGET_SHA          - Optional commit SHA that was built
#   MAIN_PREVIEW_URL    - Optional live main-repo demo preview URL
#   EXAMPLE_PREVIEW_URL - Optional live example-app preview URL
#   EXAMPLE_RUN_URL     - Optional example-repo Playwright E2E run URL
#   TRIGGER_LABEL       - Optional trigger note (e.g. 'auto-src', 'comment', 'manual')
set -euo pipefail

REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must be set}"
PR_NUMBER="${PR_NUMBER:?PR_NUMBER must be set}"

if ! [[ "$PR_NUMBER" =~ ^[0-9]+$ ]]; then
  echo "::error::Invalid PR_NUMBER: '$PR_NUMBER'"
  exit 1
fi

if [ -z "${MAIN_PREVIEW_URL:-}" ] && [ -z "${EXAMPLE_PREVIEW_URL:-}" ]; then
  echo "::notice::No preview URLs provided; skipping PR comment."
  exit 0
fi

MARKER="<!-- ngx-mat-select-search-pr-preview -->"
TITLE="### Live PR Preview Ready"
if [ -n "${TARGET_SHA:-}" ]; then
  TITLE="${TITLE} (\`${TARGET_SHA:0:7}\`)"
fi

LINES=("$MARKER" "$TITLE" "")

if [ -n "${MAIN_PREVIEW_URL:-}" ]; then
  LINES+=("- **Demo Preview**: ${MAIN_PREVIEW_URL}")
fi

if [ -n "${EXAMPLE_PREVIEW_URL:-}" ]; then
  LINES+=("- **Example App Preview**: ${EXAMPLE_PREVIEW_URL}")
fi

if [ -n "${EXAMPLE_RUN_URL:-}" ]; then
  LINES+=("- **Example Repo E2E Run**: ${EXAMPLE_RUN_URL}")
fi

LINES+=(
  ""
  "_Deployed to \`/pr-${PR_NUMBER}/\` without modifying the live \`/\` or \`/master/\` sites. Comment \`/preview\` to refresh anytime (or \`/preview --with-example\` to also build & E2E-test the example app)._"
)

BODY="$(printf '%s\n' "${LINES[@]}")"

# Update existing preview comment in-place if present to avoid comment spam
EXISTING_ID="$(gh api "repos/${REPO}/issues/${PR_NUMBER}/comments?per_page=100" \
  --jq ".[] | select(.user.type == \"Bot\" and (.body | contains(\"${MARKER}\"))) | .id" \
  | head -n 1 || true)"

if [ -n "$EXISTING_ID" ] && [[ "$EXISTING_ID" =~ ^[0-9]+$ ]]; then
  echo "Updating existing preview comment #${EXISTING_ID} on PR #${PR_NUMBER}"
  gh api -X PATCH "repos/${REPO}/issues/comments/${EXISTING_ID}" -f body="$BODY" >/dev/null
else
  echo "Posting new preview comment on PR #${PR_NUMBER}"
  gh pr comment "$PR_NUMBER" -R "$REPO" --body "$BODY"
fi
