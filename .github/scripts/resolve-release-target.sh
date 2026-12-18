#!/usr/bin/env bash
# Resolves and strictly validates the target Git ref and preview subpath for release.yml.
#
# Environment variables:
#   EVENT_NAME       - github.event_name ('push' or 'workflow_dispatch')
#   INPUT_MODE       - workflow_dispatch mode ('release-please' | 'preview' | 'publish')
#   INPUT_REF        - optional user-supplied git ref (branch, tag, SHA, or pull/<N>/head)
#   INPUT_SUBPATH    - optional user-supplied preview subpath (e.g. 'pr-657' or 'prerelease')
#   RELEASE_CREATED  - 'true' if release-please created a release
#   RELEASE_TAG      - git tag created by release-please
#   RELEASE_SHA      - git SHA tagged by release-please
#   PR_BRANCH        - release PR head branch created/updated by release-please
#   GITHUB_REF_NAME  - fallback ref name
#   GITHUB_OUTPUT    - GitHub Actions output file; receives `target_ref` and `subpath`
#
# Security:
#   Strict allowlist validation prevents git option injection (leading `-`),
#   path traversal (`..`), and invalid GitHub Pages subpaths (cannot overwrite `master`).
set -euo pipefail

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
if [[ "$TARGET" =~ ^refs/pull/([0-9]+)/head$ ]] || [[ "$TARGET" =~ ^pull/([0-9]+)/head$ ]]; then
  PR_NUMBER="${BASH_REMATCH[1]}"
fi

SUBPATH="${INPUT_SUBPATH:-}"
if [ -z "$SUBPATH" ]; then
  # Default subpath: 'prerelease' for release-please / publish flows; derive 'pr-<N>' for pull/<N>/head
  if [ -n "$PR_NUMBER" ]; then
    SUBPATH="pr-${PR_NUMBER}"
  else
    SUBPATH="prerelease"
  fi
fi

# Validate preview subpath: lowercase URL-safe slug, never 'master'
if ! [[ "$SUBPATH" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || [ "$SUBPATH" = "master" ]; then
  echo "::error::Invalid preview subpath '$SUBPATH'. Use lowercase alphanumeric/hyphen/underscore and not 'master'."
  exit 1
fi

echo "Resolved target_ref=${TARGET}, subpath=${SUBPATH}, pr_number=${PR_NUMBER}"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "target_ref=${TARGET}"
    echo "subpath=${SUBPATH}"
    echo "pr_number=${PR_NUMBER}"
  } >> "$GITHUB_OUTPUT"
fi
