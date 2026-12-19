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
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

REPO="$(sanitize_repo_slug "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must be set}" "GITHUB_REPOSITORY")"
PR_NUMBER="$(sanitize_digits "${PR_NUMBER:?PR_NUMBER must be set}" "PR_NUMBER" 1 10 true)"

TARGET_SHA_CLEAN=""
if [ -n "${TARGET_SHA:-}" ]; then
  TARGET_SHA_CLEAN="$(sanitize_hex_sha "$TARGET_SHA" "TARGET_SHA")"
fi

MAIN_PREVIEW_URL_CLEAN=""
if [ -n "${MAIN_PREVIEW_URL:-}" ]; then
  MAIN_PREVIEW_URL_CLEAN="$(sanitize_https_url "$MAIN_PREVIEW_URL" "MAIN_PREVIEW_URL" "bithost-gmbh.github.io")"
fi

EXAMPLE_PREVIEW_URL_CLEAN=""
if [ -n "${EXAMPLE_PREVIEW_URL:-}" ]; then
  EXAMPLE_PREVIEW_URL_CLEAN="$(sanitize_https_url "$EXAMPLE_PREVIEW_URL" "EXAMPLE_PREVIEW_URL" "bithost-gmbh.github.io")"
fi

EXAMPLE_RUN_URL_CLEAN=""
if [ -n "${EXAMPLE_RUN_URL:-}" ]; then
  EXAMPLE_RUN_URL_CLEAN="$(sanitize_https_url "$EXAMPLE_RUN_URL" "EXAMPLE_RUN_URL" "github.com")"
fi

if [ -z "$MAIN_PREVIEW_URL_CLEAN" ] && [ -z "$EXAMPLE_PREVIEW_URL_CLEAN" ]; then
  echo "::notice::No preview URLs provided; skipping PR comment."
  exit 0
fi

MARKER="<!-- ngx-mat-select-search-pr-preview -->"
TITLE="### Live PR Preview Ready"
if [ -n "$TARGET_SHA_CLEAN" ]; then
  TITLE="${TITLE} (\`${TARGET_SHA_CLEAN:0:7}\`)"
fi

LINES=("$MARKER" "$TITLE" "")

if [ -n "$MAIN_PREVIEW_URL_CLEAN" ]; then
  LINES+=("- **Demo Preview**: ${MAIN_PREVIEW_URL_CLEAN}")
fi

if [ -n "$EXAMPLE_PREVIEW_URL_CLEAN" ]; then
  LINES+=("- **Example App Preview**: ${EXAMPLE_PREVIEW_URL_CLEAN}")
fi

if [ -n "$EXAMPLE_RUN_URL_CLEAN" ]; then
  LINES+=("- **Example Repo E2E Run**: ${EXAMPLE_RUN_URL_CLEAN}")
fi

LINES+=(
  ""
  "_Deployed to \`/pr-${PR_NUMBER}/\` without modifying the live \`/\` or \`/master/\` sites. Comment \`/preview\` (or \`/preview <sha>\` to pin a commit, plus \`--with-example\` to also build & E2E-test the example app) to refresh anytime._"
)

BODY="$(printf '%s\n' "${LINES[@]}")"

# Update existing preview comment in-place if present to avoid comment spam
RAW_EXISTING_ID="$(gh api --jq ".[] | select(.user.login == \"github-actions[bot]\" and (.body | contains(\"${MARKER}\"))) | .id" \
  -- "repos/${REPO}/issues/${PR_NUMBER}/comments?per_page=100" \
  | head -n 1 || true)"

EXISTING_ID=""
if [ -n "$RAW_EXISTING_ID" ]; then
  EXISTING_ID="$(sanitize_digits "$RAW_EXISTING_ID" "EXISTING_ID" 1 20 true)"
fi

if [ -n "$EXISTING_ID" ]; then
  echo "Updating existing preview comment #${EXISTING_ID} on PR #${PR_NUMBER}"
  gh api -X PATCH -f body="$BODY" -- "repos/${REPO}/issues/comments/${EXISTING_ID}" >/dev/null
else
  echo "Posting new preview comment on PR #${PR_NUMBER}"
  gh pr comment -R "$REPO" --body "$BODY" -- "$PR_NUMBER"
fi
