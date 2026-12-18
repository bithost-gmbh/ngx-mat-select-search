#!/usr/bin/env bash
# Dispatches preview-and-e2e.yml on bithost-gmbh/ngx-mat-select-search-example
# to deploy an online GitHub Pages preview under /<SUBPATH>/ and run live
# Playwright E2E against it, polling until completion.
#
# Environment variables:
#   EXAMPLE_REPO_TOKEN - Fine-grained PAT scoped to ngx-mat-select-search-example
#                        (if unset, exits 0 with online_deployed=false so local fallback runs)
#   LIB_REF            - Git ref (branch/tag/SHA) of ngx-mat-select-search to pack and test
#   EXPECTED_VERSION   - Expected package version to assert in the deployed UI
#   SUBPATH            - Preview subpath on GitHub Pages (default: 'prerelease')
#   GITHUB_OUTPUT      - Receives `online_deployed`, `preview_url`, `run_url`
#
# Security:
#   Must ONLY be invoked from a clean, trusted job whose scripts were checked out
#   from `master` (never from an untrusted PR head) so untrusted code cannot access
#   EXAMPLE_REPO_TOKEN.
set -euo pipefail

if [ -z "${EXAMPLE_REPO_TOKEN:-}" ]; then
  echo "online_deployed=false" >> "${GITHUB_OUTPUT:-/dev/null}"
  echo "::notice::EXAMPLE_REPO_TOKEN is not configured; falling back to local Playwright E2E."
  exit 0
fi

LIB_REF="${LIB_REF:?LIB_REF must be set}"
EXPECTED_SHA="${EXPECTED_SHA:-}"
EXPECTED_VERSION="${EXPECTED_VERSION:-}"
SUBPATH="${SUBPATH:-prerelease}"

if [ -n "$EXPECTED_SHA" ] && ! [[ "$EXPECTED_SHA" =~ ^[0-9a-fA-F]{40}$ ]]; then
  echo "::error::Invalid EXPECTED_SHA '$EXPECTED_SHA'"
  exit 1
fi

if ! [[ "$SUBPATH" =~ ^[a-z0-9][a-z0-9_-]*$ ]] || [ "$SUBPATH" = "master" ]; then
  echo "::error::Invalid preview subpath '$SUBPATH'"
  exit 1
fi

export GH_TOKEN="$EXAMPLE_REPO_TOKEN"
EXAMPLE_REPO="bithost-gmbh/ngx-mat-select-search-example"
STARTED_AT="$(date -u -d '5 seconds ago' +%Y-%m-%dT%H:%M:%SZ)"

gh workflow run preview-and-e2e.yml \
  -R "$EXAMPLE_REPO" \
  --ref master \
  -f lib_ref="$LIB_REF" \
  -f expected_sha="$EXPECTED_SHA" \
  -f expected_version="$EXPECTED_VERSION" \
  -f subpath="$SUBPATH" \
  -f deploy_pages=true

# Locate the newly dispatched workflow run created at or after STARTED_AT
RUN_ID=""
for _ in $(seq 1 24); do
  sleep 5
  RUN_ID="$(gh api "repos/${EXAMPLE_REPO}/actions/workflows/preview-and-e2e.yml/runs?event=workflow_dispatch&per_page=10" \
    --jq ".workflow_runs[] | select(.created_at >= \"${STARTED_AT}\") | .id" | head -n 1 || true)"
  if [ -n "$RUN_ID" ]; then
    break
  fi
done

if [ -z "$RUN_ID" ]; then
  echo "::error::Timed out waiting for preview-and-e2e.yml run to appear in ${EXAMPLE_REPO}"
  exit 1
fi

RUN_URL="https://github.com/${EXAMPLE_REPO}/actions/runs/${RUN_ID}"
PREVIEW_URL="https://bithost-gmbh.github.io/ngx-mat-select-search-example/${SUBPATH}/"
echo "Triggered preview run: ${RUN_URL}"

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  {
    echo "run_url=${RUN_URL}"
    echo "preview_url=${PREVIEW_URL}"
  } >> "$GITHUB_OUTPUT"
fi

# Poll until completion (up to 15 minutes)
STATUS=""
CONCLUSION=""
for _ in $(seq 1 90); do
  INFO="$(gh api "repos/${EXAMPLE_REPO}/actions/runs/${RUN_ID}" --jq '{status, conclusion}')"
  STATUS="$(echo "$INFO" | jq -r .status)"
  CONCLUSION="$(echo "$INFO" | jq -r .conclusion)"
  echo "Preview run status: ${STATUS} (conclusion: ${CONCLUSION})"
  if [ "$STATUS" = "completed" ]; then
    break
  fi
  sleep 10
done

if [ "$STATUS" != "completed" ] || [ "$CONCLUSION" != "success" ]; then
  echo "::error::Online preview & E2E failed (status=${STATUS}, conclusion=${CONCLUSION}). See ${RUN_URL}"
  exit 1
fi

if [ -n "${GITHUB_OUTPUT:-}" ]; then
  echo "online_deployed=true" >> "$GITHUB_OUTPUT"
fi
