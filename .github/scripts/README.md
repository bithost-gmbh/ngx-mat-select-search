# GitHub Actions Helper Scripts (`.github/scripts/`)

This directory holds the shell and Node.js scripts used by `.github/workflows/*.yml`. Keeping non-trivial logic out of YAML keeps workflows readable, testable (`bash -n`, `node --check`), and auditable.

## Security & Trust Model

**Only maintainers are trusted.** Pull requests from external forks are treated as untrusted code:

1. **Zero secrets in jobs that execute PR code**:
   - `ci.yml` (`build-and-test`, `e2e-example`) and `compat-matrix.yml` run on `pull_request` with `contents: read` and zero secrets.
   - `pr-title.yml` uses `pull_request` with `pull-requests: read` only and **never** checks out PR code or executes any repo script.
   - `release.yml` runs only on `push` to `master` and maintainer-triggered `workflow_dispatch`.
2. **Job-level isolation in `release.yml`**:
   - If a maintainer triggers a `workflow_dispatch` preview for a community PR (`ref: pull/<N>/head`), the untrusted code is built **only** inside `build-candidate` and `build-candidate-demo` (separate VMs with `contents: read`, **no secrets**, `persist-credentials: false`, and **no `master` Actions cache**).
   - `assemble-main-preview` builds the live `/` `master` demo on a fresh VM and copies only verified static files (zero symlinks) from `candidate-demo-dist` into `/<subpath>/` without running any PR code.
   - Privileged jobs (`preview-and-e2e`, `publish-npm`, `sync-example-repo`) run on fresh VMs that check out `.github/scripts/` **strictly from `master`** (`ref: master`), so untrusted PR edits to `.github/scripts/` can never run with `EXAMPLE_REPO_TOKEN`, `pull-requests: write`, or `id-token: write`.
3. **Copy-only allowlist input sanitization (no regex-only validation)**:
   - Workflows pass values exclusively through `env:` variables (never inline `${{ ... }}` inside `run:`).
   - All `.mjs` and `.sh` scripts reconstruct untrusted inputs character-by-character from explicit ASCII allowlists via `sanitize.mjs` (immutable canonical character `Map`s) and `sanitize.sh` (`LC_ALL=C tr -cd` with trailing sentinel to prevent newline stripping), failing closed on NUL bytes, control characters, Unicode lookalikes, traversal segments (`..`), leading `-` option injection, and disallowed URL hosts.

## Script Reference

| Script | Used By | Purpose |
|---|---|---|
| `sanitize.mjs` | All `.github/scripts/*.mjs` | Zero-dependency ESM copy-by-allowlist sanitization library (reconstructs digits, SHAs, repo slugs, GitHub logins, subpaths, git refs, semver/ranges, npm tags, allowlisted HTTPS URLs, and paths character-by-character from immutable lookup `Map`s). |
| `sanitize.sh` | All `.github/scripts/*.sh` & workflow `run:` steps | Zero-dependency Bash copy-by-allowlist sanitization library using `LC_ALL=C tr -cd` with a trailing sentinel byte so trailing newlines, control chars, non-ASCII, traversal, and option injection fail closed. |
| `sanitize.test.mjs` | `ci.yml` (`node --test`) | Zero-dependency positive and adversarial test suite verifying both `sanitize.mjs` and `sanitize.sh`. |
| `pack-library.sh` | `ci.yml`, `compat-matrix.yml`, `release.yml` | Runs `npm run build-lib`, packs `dist-lib/` into a `.tgz` tarball, sanitizes semver/path, and writes `version` + `tgz_path` to `GITHUB_OUTPUT`. |
| `set-tarball-dep.mjs` | `install-and-build-compat-app.sh` | Rewrites `dependencies["ngx-mat-select-search"]` in a consumer `package.json` to `file:<path-to-tgz>`. |
| `install-and-build-compat-app.sh` | `compat-matrix.yml` | Installs the candidate `.tgz` into a historical Angular 17–22 `ngx-mat-select-search-example` snapshot and runs its production AOT build. |
| `static-server.mjs` | `serve-and-run-e2e.sh` | Zero-dependency localhost (`127.0.0.1`) static file server for serving a built Angular `dist/` bundle during E2E runs. |
| `serve-and-run-e2e.sh` | `compat-matrix.yml` | Starts `static-server.mjs`, waits for it to accept connections, and executes `ngx-mat-select-search-example`'s Playwright E2E suite against it. |
| `install-tarball-and-e2e.sh` | `ci.yml`, `release.yml` (fallback) | Installs dependencies + candidate `.tgz` in `ngx-mat-select-search-example`, builds it, installs Playwright Chromium, and runs local E2E. |
| `parse-release-pr.mjs` | `release.yml` | Parses `release-please`'s JSON `pr` output into sanitized `pr_branch`, `pr_number`, and `pr_version` step outputs. |
| `resolve-release-target.sh` | `release.yml` | Resolves and sanitizes `target_ref`, `target_sha` (enforcing optional `INPUT_EXPECTED_SHA` prefix), `subpath`, and `pr_number` (auto-deriving `pr-<N>` for `pull/<N>/head` or defaulting to `prerelease`, never allowing `master`). |
| `build-main-preview-pages.sh` | `release.yml` | Builds the live `master` demo at `/` on a clean VM and copies pre-built static candidate files (rejecting symlinks) into `/<subpath>/` into an atomic Pages artifact. |
| `dispatch-example-preview.sh` | `release.yml` | Dispatches `preview-and-e2e.yml` on `ngx-mat-select-search-example` with `EXAMPLE_REPO_TOKEN`, correlates the dispatched run deterministically by subpath/SHA, polls until completion, and outputs sanitized preview + run URLs. |
| `comment-release-pr.sh` | `release.yml` | Posts the verification summary (preview URLs + E2E run link) on the active Release PR. |
| `verify-npm-oidc-version.mjs` | `publish-npm.sh` | Asserts `npm >= 11.15.0`, the minimum CLI version required for `npm stage publish` with OIDC Trusted Publishing. |
| `publish-npm.sh` | `release.yml` | Verifies npm CLI version and tarball `name`/`version` metadata, then runs `npm stage publish --tag <tag> --provenance --access public -- <tgz>` and logs 2FA approval instructions. |
| `dispatch-example-sync.sh` | `release.yml` | Dispatches `sync-package.yml` on `ngx-mat-select-search-example` (`mode: sync-example`) after a staged version is approved with 2FA on npmjs.com to update StackBlitz. |
| `close-failing-dependabot-pr.mjs` | `dependabot-triage.yml` | Closes open `dependabot[bot]` PRs when `CI` or `Angular Compatibility Matrix` fails, leaving human PRs untouched. |
| `resolve-pr-preview.mjs` | `pr-preview.yml` | Validates maintainer `/preview` (or SHA-pinned `/preview <sha>`) PR comments with GitHub Actions Policy + YAML + API permission defense-in-depth, checks open PR state & TOCTOU push timestamps, reacts with 👀, and pins the exact PR `head.sha`. |
| `comment-pr-preview.sh` | `pr-preview.yml`, `release.yml` | Posts (or updates in-place) the clickable live `/pr-<N>/` demo preview link(s) directly onto the pull request. |
| `verify-tarball-safe.mjs` | `publish-npm.sh`, `install-tarball-and-e2e.sh`, `install-and-build-compat-app.sh` | Strictly validates `.tgz` archive entries (regular files only, zero duplicate paths, allowlisted library paths), `tslib`-only runtime dep, `@angular/material`-only semver `peerDependencies`, and zero `scripts`/`bin`/`directories`/`schematics` before installation or npm staging. |
| `update-contributors-readme.mjs` | `main.yml` | Zero-dependency script that refreshes the community Contributors table in `README.md` via `gh api` (replacing 3rd-party `akhilmhdh/contributors-readme-action`). |
