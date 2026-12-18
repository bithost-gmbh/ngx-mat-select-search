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
#   - Strict allowlist validation prevents git option injection (leading `-`),
#     path traversal (`..`), and invalid GitHub Pages subpaths (never `master`).
#   - Resolves `target_ref` once to an immutable 40-char `target_sha` so all
#     downstream build/test/preview/publish jobs verify the exact same commit.
#   - In `mode: publish`, refuses `pull/*` refs and enforces that `target_sha`
#     is already reachable from `master` (`identical` or `behind`).
set -euo pipefail

REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY must be set}"

if [ "${EVENT_NAME:-}" = "workflow_dispatch" ] && [ -n "${INPUT_REF:-}" ]; then
  TARGET="$INPUT_REF"
elif [ "${RELEASE_CREATED:-}" = "true" ] && [ -n "${RELEASE_TAG:-}" ]; then
  TARGET="$RELEASE_TAG"
elif [ "${RELEASE_CREATED:-}" = "true" ] && [ -n "${RELEASE_SHA:-}" ]; then
  TARGET="$RELEASE_SHA"
elif [ -n "${PR_BRANCH:-}" ]; then
  TARGET="$PR_BRANCH"
else
  TARGET="${GITHUB_REF_NAME:-master}"
fi

# Validate git ref: allowlist characters only, no leading '-', no '..'
if ! [[ "$TARGET" =~ ^[A-Za-z0-9._/-]+$ ]] || [[ "$TARGET" == -* ]] || [[ "$TARGET" == *..* ]]; then
  echo "::error::Invalid target git ref: '$TARGET'"
  exit 1
fi

PR_NUMBER=""
API_REF="$TARGET"
if [[ "$TARGET" =~ ^refs/pull/([0-9]+)/head$ ]]; then
  PR_NUMBER="${BASH_REMATCH[1]}"
  API_REF="$TARGET"
elif [[ "$TARGET" =~ ^pull/([0-9]+)/head$ ]]; then
  PR_NUMBER="${BASH_REMATCH[1]}"
  API_REF="refs/${TARGET}"
fi

# Block unmerged PR refs immediately when mode is `publish`
if [ "${EVENT_NAME:-}" = "workflow_dispatch" ] && [ "${INPUT_MODE:-}" = "publish" ] && [ -n "$PR_NUMBER" ]; then
  echo "::error::Refusing to publish from a pull request ref ('${TARGET}'); merge to master first."
  exit 1
fi

# Resolve immutable 40-char SHA once so every downstream job verifies HEAD == target_sha
if [ "${RELEASE_CREATED:-}" = "true" ] && [[ "${RELEASE_SHA:-}" =~ ^[0-9a-fA-F]{40}$ ]] && [ "${EVENT_NAME:-}" != "workflow_dispatch" ]; then
  TARGET_SHA="${RELEASE_SHA,,}"
else
  TARGET_SHA="$(gh api "repos/${REPO}/commits/${API_REF}" --jq .sha)"
  TARGET_SHA="${TARGET_SHA,,}"
fi

if ! [[ "$TARGET_SHA" =~ ^[0-9a-f]{40}$ ]]; then
  echo "::error::Failed to resolve 40-char commit SHA for '${TARGET}' (got '${TARGET_SHA}')"
  exit 1
fi

# In manual `publish` mode, enforce that TARGET_SHA is reachable from `master`
if [ "${EVENT_NAME:-}" = "workflow_dispatch" ] && [ "${INPUT_MODE:-}" = "publish" ]; then
  ANCESTRY="$(gh api "repos/${REPO}/compare/master...${TARGET_SHA}" --jq .status)"
  if [ "$ANCESTRY" != "identical" ] && [ "$ANCESTRY" != "behind" ]; then
    echo "::error::Refusing to publish '${TARGET}' (${TARGET_SHA}): commit is not reachable from master (status=${ANCESTRY})."
    exit 1
  fi
fi

SUBPATH="${INPUT_SUBPATH:-}"
if [ -z "$SUBPATH" ]; then
  if [ -n "$PR_NUMBER" ]; then
    SUBPATH="pr-${PR_NUMBER}"
  else
    SUBPATH="prerelease"
  fi
fi

if ! [[ "$SUBPATH" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || [ "$SUBPATH" = "master" ]; then
  echo "::error::Invalid preview subpath '$SUBPATH'. Use lowercase alphanumeric/hyphen/underscore and not 'master'."
  exit 1
fi

echo "Resolved target_ref=${TARGET}, target_sha=${TARGET_SHA}, subpath=${SUBPATH}, pr_number=${PR_NUMBER}"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "target_ref=${TARGET}"
    echo "target_sha=${TARGET_SHA}"
    echo "subpath=${SUBPATH}"
    echo "pr_number=${PR_NUMBER}"
  } >> "$GITHUB_OUTPUT"
fi
