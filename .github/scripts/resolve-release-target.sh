#!/usr/bin/env bash
# Resolves and strictly validates the target Git ref, immutable 40-char commit
# SHA, and preview subpath for release.yml.
#
# Environment variables:
#   GH_TOKEN          - GITHUB_TOKEN for resolving ref -> SHA and master ancestry
#   GITHUB_REPOSITORY - owner/repo (e.g. bithost-gmbh/ngx-mat-select-search)
#   EVENT_NAME        - github.event_name ('push' or 'workflow_dispatch')
#   INPUT_MODE        - workflow_dispatch mode ('release-please' | 'preview' | 'publish' | 'sync-example')
#   INPUT_REF         - optional user-supplied git ref (branch, tag, SHA, or pull/<N>/head)
#   INPUT_SUBPATH     - optional user-supplied preview subpath (e.g. 'pr-657' or 'prerelease')
#   RELEASE_CREATED   - 'true' if release-please created a release
#   RELEASE_TAG       - git tag created by release-please
#   RELEASE_SHA       - git SHA tagged by release-please
#   PR_BRANCH         - release PR head branch created/updated by release-please
#   GITHUB_REF_NAME   - fallback ref name
#   GITHUB_OUTPUT     - GitHub Actions output file; receives `target_ref`, `target_sha`, `subpath`, `pr_number`
#
# Security:
#   - Reconstructs every input and API response strictly via copy-by-allowlist (`sanitize.sh`),
#     preventing git option injection (leading `-`), path traversal (`..`), NUL/newline
#     injection, and invalid GitHub Pages subpaths (never `master`).
#   - Resolves `target_ref` once to an immutable 40-char `target_sha` so all
#     downstream build/test/preview/publish jobs verify the exact same commit.
#   - In `mode: publish`, refuses `pull/*` refs and enforces that `target_sha`
#     is already reachable from `master` (`identical` or `behind`).
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

REPO="$(sanitize_repo_slug "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must be set}" "GITHUB_REPOSITORY")"
EVENT_NAME_CLEAN="$(sanitize_enum "${EVENT_NAME:-}" "EVENT_NAME" "" "push" "workflow_dispatch")"
INPUT_MODE_CLEAN="$(sanitize_enum "${INPUT_MODE:-}" "INPUT_MODE" "" "release-please" "preview" "publish" "sync-example")"
RELEASE_CREATED_CLEAN="$(sanitize_enum "${RELEASE_CREATED:-}" "RELEASE_CREATED" "" "true" "false")"

OUTPUT_FILE=""
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  OUTPUT_FILE="$(sanitize_path "$GITHUB_OUTPUT" "GITHUB_OUTPUT")"
fi

if [ "$EVENT_NAME_CLEAN" = "workflow_dispatch" ] && [ -n "${INPUT_REF:-}" ]; then
  RAW_TARGET="$INPUT_REF"
elif [ "$RELEASE_CREATED_CLEAN" = "true" ] && [ -n "${RELEASE_TAG:-}" ]; then
  RAW_TARGET="$RELEASE_TAG"
elif [ "$RELEASE_CREATED_CLEAN" = "true" ] && [ -n "${RELEASE_SHA:-}" ]; then
  RAW_TARGET="$RELEASE_SHA"
elif [ -n "${PR_BRANCH:-}" ]; then
  RAW_TARGET="$PR_BRANCH"
else
  RAW_TARGET="${GITHUB_REF_NAME:-master}"
fi

TARGET="$(sanitize_git_ref "$RAW_TARGET" "target_ref")"

PR_NUMBER=""
API_REF="$TARGET"
if [[ "$TARGET" == refs/pull/*/head ]]; then
  RAW_PR_NUM="${TARGET#refs/pull/}"
  RAW_PR_NUM="${RAW_PR_NUM%/head}"
  PR_NUMBER="$(sanitize_digits "$RAW_PR_NUM" "pr_number" 1 10 true)"
  API_REF="refs/pull/${PR_NUMBER}/head"
elif [[ "$TARGET" == pull/*/head ]]; then
  RAW_PR_NUM="${TARGET#pull/}"
  RAW_PR_NUM="${RAW_PR_NUM%/head}"
  PR_NUMBER="$(sanitize_digits "$RAW_PR_NUM" "pr_number" 1 10 true)"
  API_REF="refs/pull/${PR_NUMBER}/head"
fi

# Block unmerged PR refs immediately when mode is `publish`
if [ "$EVENT_NAME_CLEAN" = "workflow_dispatch" ] && [ "$INPUT_MODE_CLEAN" = "publish" ] && [ -n "$PR_NUMBER" ]; then
  echo "::error::Refusing to publish from a pull request ref ('${TARGET}'); merge to master first."
  exit 1
fi

# Resolve immutable 40-char SHA once so every downstream job verifies HEAD == target_sha
if [ "$RELEASE_CREATED_CLEAN" = "true" ] && [ -n "${RELEASE_SHA:-}" ] && [ "$EVENT_NAME_CLEAN" != "workflow_dispatch" ]; then
  TARGET_SHA="$(sanitize_hex_sha "$RELEASE_SHA" "RELEASE_SHA")"
else
  RAW_TARGET_SHA="$(gh api --jq .sha -- "repos/${REPO}/commits/${API_REF}")"
  TARGET_SHA="$(sanitize_hex_sha "$RAW_TARGET_SHA" "target_sha")"
fi

# When a maintainer explicitly pins INPUT_EXPECTED_SHA (7..40 hex chars), enforce exact prefix match
if [ "$EVENT_NAME_CLEAN" = "workflow_dispatch" ] && [ -n "${INPUT_EXPECTED_SHA:-}" ]; then
  EXPECTED_SHA_PREFIX="$(sanitize_hex_sha_prefix "$INPUT_EXPECTED_SHA" "INPUT_EXPECTED_SHA" 7 40)"
  if [[ "$TARGET_SHA" != "${EXPECTED_SHA_PREFIX}"* ]]; then
    echo "::error::Resolved SHA (${TARGET_SHA}) for '${TARGET}' does not match expected_sha prefix (${EXPECTED_SHA_PREFIX})."
    exit 1
  fi
fi

# In manual `publish` mode, enforce that TARGET_SHA is reachable from `master`
if [ "$EVENT_NAME_CLEAN" = "workflow_dispatch" ] && [ "$INPUT_MODE_CLEAN" = "publish" ]; then
  RAW_ANCESTRY="$(gh api --jq .status -- "repos/${REPO}/compare/master...${TARGET_SHA}")"
  ANCESTRY="$(sanitize_enum "$RAW_ANCESTRY" "ancestry" "identical" "behind" "ahead" "diverged")"
  if [ "$ANCESTRY" != "identical" ] && [ "$ANCESTRY" != "behind" ]; then
    echo "::error::Refusing to publish '${TARGET}' (${TARGET_SHA}): commit is not reachable from master (status=${ANCESTRY})."
    exit 1
  fi
fi

RAW_SUBPATH="${INPUT_SUBPATH:-}"
if [ -z "$RAW_SUBPATH" ]; then
  if [ -n "$PR_NUMBER" ]; then
    RAW_SUBPATH="pr-${PR_NUMBER}"
  else
    RAW_SUBPATH="prerelease"
  fi
fi
SUBPATH="$(sanitize_subpath "$RAW_SUBPATH" "subpath")"

echo "Resolved target_ref=${TARGET}, target_sha=${TARGET_SHA}, subpath=${SUBPATH}, pr_number=${PR_NUMBER}"

if [ -n "$OUTPUT_FILE" ]; then
  {
    echo "target_ref=${TARGET}"
    echo "target_sha=${TARGET_SHA}"
    echo "subpath=${SUBPATH}"
    echo "pr_number=${PR_NUMBER}"
  } >> "$OUTPUT_FILE"
fi
