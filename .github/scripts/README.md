# GitHub Actions Helper Scripts (`.github/scripts/`)

This directory holds the zero-dependency Node.js (ESM) scripts invoked by `.github/workflows/*.yml`. Keeping non-trivial logic out of YAML keeps workflows readable, testable (`node --check`, `node --test`), and auditable.

## Security & Trust Model

**Only maintainers are trusted.** Pull requests from external forks are treated as untrusted code:

1. **Zero secrets in jobs that execute PR code**:
   - `ci.yml` (`build-and-test`, `e2e-example`) and `compat-matrix.yml` run on `pull_request` with `contents: read` and zero secrets.
   - `pr-title.yml` uses `pull_request` with `pull-requests: read` only and **never** checks out PR code or executes any repo script.
   - `release.yml` runs only on `push` to `master` and maintainer-triggered `workflow_dispatch`.
2. **Job-level isolation in `pr-preview.yml` and `release.yml`**:
   - Untrusted PR code (when a maintainer comments `/preview` on a PR) runs **only** inside `build-candidate-demo` (isolated VM with `contents: read`, zero secrets, `persist-credentials: false`, no `cache: npm`, and `verify-head-sha.mjs` before `npm ci`).
   - `assemble-main-preview` builds the live `/` `master` demo on a fresh VM and copies only verified static files (zero symlinks) from `pr-preview-candidate-dist` into `/pr-<N>/` without running any PR code.
   - Privileged jobs (`authorize`, `deploy-example-preview`, `comment-preview`, `preview-and-e2e`, `comment-release-pr`, `publish-npm`, `sync-example-repo`) run on fresh VMs checking out `.github/scripts/` **strictly from `master`** (`ref: master`).
3. **Strict input validation & argv-only subprocess execution**:
   - Workflows pass values exclusively through `env:` variables (never inline `${{ ... }}` inside `run:`).
   - All scripts validate inputs via `validate.mjs` (strict anchored ASCII regexes rejecting NUL bytes, CR/LF, control chars, non-ASCII, traversal `..`, leading `-` option injection, and disallowed URL hosts) and spawn subprocesses exclusively with `execFileSync` argv arrays.

## Script Reference

| Script | Used By | Purpose |
|---|---|---|
| `validate.mjs` | All `.github/scripts/*.mjs` | Shared zero-dependency input validators, `writeOutputs`, `findTarball`, and `assertNoSymlinks` helpers (identical across both repos). |
| `validate.test.mjs` | `ci.yml` (`node --test`) | Unit and adversarial test suite verifying `validate.mjs` and `verify-tarball-safe.mjs`. |
| `verify-tarball-safe.mjs` | `publish-npm.mjs`, `install-tarball-and-e2e.mjs`, `install-and-build-compat-app.mjs` | Validates `.tgz` archive entries (regular files/dirs only, zero duplicates, allowlisted library paths), `tslib`-only runtime dep, `@angular/material`-only semver `peerDependencies`, and forbidden manifest fields. |
| `verify-head-sha.mjs` | `pr-preview.yml`, `release.yml` | TOCTOU guard asserting `git rev-parse HEAD === EXPECTED_SHA` before `npm ci`. |
| `pack-library.mjs` | `ci.yml`, `compat-matrix.yml`, `release.yml` | Runs `npm run build-lib`, packs `dist-lib/` into a `.tgz` tarball, validates version/path, and writes `version` + `tgz_path` to `GITHUB_OUTPUT`. |
| `install-and-build-compat-app.mjs` | `compat-matrix.yml` | Verifies the candidate `.tgz`, rewrites consumer `package.json` to `file:<tgz>`, drops its historical lockfile, and runs `npm install` + `npm run build` across Angular 17–22 snapshots. |
| `install-tarball-and-e2e.mjs` | `ci.yml`, `release.yml` (fallback) | Verifies and installs the candidate `.tgz` in `ngx-mat-select-search-example`, builds it, installs Playwright Chromium, and runs local E2E. |
| `parse-release-pr.mjs` | `release.yml` | Parses `release-please`'s JSON `pr` output into validated `pr_branch`, `pr_number`, and `pr_version` step outputs. |
| `resolve-release-target.mjs` | `release.yml` | Resolves and validates `target_ref` and immutable `target_sha` (enforcing optional `expected_sha` prefix and `master` ancestry in `publish` mode). |
| `dispatch-example-preview.mjs` | `release.yml`, `pr-preview.yml` | Dispatches `preview-and-e2e.yml` on `ngx-mat-select-search-example` with `EXAMPLE_REPO_TOKEN`, correlates the dispatched run deterministically, polls until completion, and outputs preview + run URLs. |
| `comment-release-pr.mjs` | `release.yml` | Posts the pre-release verification summary (preview URL + E2E run link) on the active Release PR. |
| `publish-npm.mjs` | `release.yml` | Verifies `npm >= 11.15.0` and tarball safety, stages via `npm stage publish --tag <tag> --provenance --access public -- <tgz>`, and writes 2FA approval instructions to the step summary. |
| `dispatch-example-sync.mjs` | `release.yml` | Dispatches `sync-package.yml` on `ngx-mat-select-search-example` (`mode: sync-example`) after 2FA approval on npmjs.com to update StackBlitz. |
| `resolve-pr-preview.mjs` | `pr-preview.yml` | Validates maintainer `/preview` (or SHA-pinned `/preview <sha>`) PR comments with GitHub Actions Policy + YAML + API permission defense-in-depth, checks open PR state & TOCTOU push timestamps, reacts with 👀, and pins the exact PR `head.sha`. |
| `build-candidate-demo.mjs` | `pr-preview.yml` | Validates `SUBPATH` and builds the candidate PR demo bundle under `/ngx-mat-select-search/<SUBPATH>/`. |
| `build-main-preview-pages.mjs` | `pr-preview.yml` | Builds the live `master` demo at `/` on a clean VM and copies pre-built static candidate files (rejecting symlinks) into `/<subpath>/` into an atomic Pages artifact. |
| `comment-pr-preview.mjs` | `pr-preview.yml` | Posts (or updates in-place) the clickable live `/pr-<N>/` demo preview link(s) directly onto the pull request. |
| `close-failing-dependabot-pr.mjs` | `dependabot-triage.yml` | Closes open `dependabot[bot]` PRs when `CI` or `Angular Compatibility Matrix` fails, leaving human PRs untouched. |
| `update-contributors-readme.mjs` | `main.yml` | Zero-dependency script that refreshes the community Contributors table in `README.md` via `gh api`. |
