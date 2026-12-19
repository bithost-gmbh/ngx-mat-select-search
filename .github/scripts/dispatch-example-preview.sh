#!/usr/bin/env bash
# Dispatches preview-and-e2e.yml on bithost-gmbh/ngx-mat-select-search-example
# to deploy an online GitHub Pages preview under /<SUBPATH>/ and run live
# Playwright E2E against it, polling until completion.
#
# Environment variables:
#   EXAMPLE_REPO_TOKEN - Fine-grained PAT scoped to ngx-mat-select-search-example
#                        (if unset, exits 0 with online_deployed=false so local fallback runs)
#   LIB_REF            - Git ref (branch/tag/SHA) of ngx-mat-select-search to pack and test
#   EXPECTED_SHA       - Optional 40-char commit SHA of LIB_REF for TOCTOU verification
#   EXPECTED_VERSION   - Optional expected package version to assert in the deployed UI
#   SUBPATH            - Preview subpath on GitHub Pages (default: 'prerelease')
#   GITHUB_OUTPUT      - Receives `online_deployed`, `preview_url`, `run_url`
#
# Security:
#   Must ONLY be invoked from a clean, trusted job whose scripts were checked out
#   from `master` (never from an untrusted PR head) so untrusted code cannot access
#   EXAMPLE_REPO_TOKEN.
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=.github/scripts/sanitize.sh
source "${SCRIPT_DIR}/sanitize.sh"

OUTPUT_FILE=""
if [ -n "${GITHUB_OUTPUT:-}" ]; then
  OUTPUT_FILE="$(sanitize_path "$GITHUB_OUTPUT" "GITHUB_OUTPUT")"
fi

if [ -z "${EXAMPLE_REPO_TOKEN:-}" ]; then
  if [ -n "$OUTPUT_FILE" ]; then
    echo "online_deployed=false" >> "$OUTPUT_FILE"
  fi
  echo "::notice::EXAMPLE_REPO_TOKEN is not configured; falling back to local Playwright E2E."
  exit 0
fi

LIB_REF="$(sanitize_git_ref "${LIB_REF:?LIB_REF must be set}" "LIB_REF")"

EXPECTED_SHA_CLEAN=""
if [ -n "${EXPECTED_SHA:-}" ]; then
  EXPECTED_SHA_CLEAN="$(sanitize_hex_sha "$EXPECTED_SHA" "EXPECTED_SHA")"
fi

EXPECTED_VERSION_CLEAN=""
if [ -n "${EXPECTED_VERSION:-}" ]; then
  EXPECTED_VERSION_CLEAN="$(sanitize_semver "$EXPECTED_VERSION" "EXPECTED_VERSION")"
fi

SUBPATH="$(sanitize_subpath "${SUBPATH:-prerelease}" "SUBPATH")"

export GH_TOKEN="$EXAMPLE_REPO_TOKEN"
EXAMPLE_REPO="$(sanitize_repo_slug "bithost-gmbh/ngx-mat-select-search-example" "EXAMPLE_REPO")"
STARTED_AT="$(date -u -d '5 seconds ago' +%Y-%m-%dT%H:%M:%SZ)"

gh workflow run preview-and-e2e.yml \
  -R "$EXAMPLE_REPO" \
  --ref master \
  -f lib_ref="$LIB_REF" \
  -f expected_sha="$EXPECTED_SHA_CLEAN" \
  -f expected_version="$EXPECTED_VERSION_CLEAN" \
  -f subpath="$SUBPATH" \
  -f deploy_pages=true

# Locate the newly dispatched workflow run created at or after STARTED_AT.
# Prefer deterministic correlation against preview-and-e2e.yml's `run-name`
# (`Preview & E2E (<subpath> @ <expected_sha|lib_ref>)`), falling back to
# timestamp-only matching only when no recent run uses the correlated title format.
CORRELATION_TARGET="${EXPECTED_SHA_CLEAN:-$LIB_REF}"
EXPECTED_TITLE="Preview & E2E (${SUBPATH} @ ${CORRELATION_TARGET})"
RUN_ID=""
for _ in $(seq 1 24); do
  sleep 5
  RUNS_JSON="$(gh api -- "repos/${EXAMPLE_REPO}/actions/workflows/preview-and-e2e.yml/runs?event=workflow_dispatch&per_page=10" || true)"
  if [ -z "$RUNS_JSON" ]; then
    continue
  fi
  RAW_RUN_ID="$(printf '%s' "$RUNS_JSON" | jq -r \
    --arg started "$STARTED_AT" \
    --arg title "$EXPECTED_TITLE" '
    [.workflow_runs[] | select(.created_at >= $started)] as $recent |
    (
      ($recent | map(select(.display_title == $title)) | .[0].id)
      // (
        if ($recent | any(.display_title | startswith("Preview & E2E ("))) then
          empty
        else
          $recent[0].id // empty
        end
      )
    )
  ' || true)"
  if [ -n "$RAW_RUN_ID" ]; then
    RUN_ID="$(sanitize_digits "$RAW_RUN_ID" "RUN_ID" 1 20 true)"
    break
  fi
done

if [ -z "$RUN_ID" ]; then
  echo "::error::Timed out waiting for preview-and-e2e.yml run to appear in ${EXAMPLE_REPO}"
  exit 1
fi

RUN_URL="$(sanitize_https_url "https://github.com/${EXAMPLE_REPO}/actions/runs/${RUN_ID}" "RUN_URL" "github.com")"
PREVIEW_URL="$(sanitize_https_url "https://bithost-gmbh.github.io/ngx-mat-select-search-example/${SUBPATH}/" "PREVIEW_URL" "bithost-gmbh.github.io")"
echo "Triggered preview run: ${RUN_URL}"

if [ -n "$OUTPUT_FILE" ]; then
  {
    echo "run_url=${RUN_URL}"
    echo "preview_url=${PREVIEW_URL}"
  } >> "$OUTPUT_FILE"
fi

# Poll until completion (up to 15 minutes)
STATUS=""
CONCLUSION=""
for _ in $(seq 1 90); do
  INFO="$(gh api --jq '{status, conclusion}' -- "repos/${EXAMPLE_REPO}/actions/runs/${RUN_ID}")"
  RAW_STATUS="$(printf '%s' "$INFO" | jq -r '.status // "unknown"')"
  RAW_CONCLUSION="$(printf '%s' "$INFO" | jq -r '.conclusion // "null"')"
  STATUS="$(sanitize_copy_allowed "$RAW_STATUS" 'a-z_' "run_status" 1 32)"
  CONCLUSION="$(sanitize_copy_allowed "$RAW_CONCLUSION" 'a-z_' "run_conclusion" 1 32)"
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

if [ -n "$OUTPUT_FILE" ]; then
  echo "online_deployed=true" >> "$OUTPUT_FILE"
fi
