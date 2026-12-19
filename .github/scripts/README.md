# GitHub Actions Helper Scripts (`.github/scripts/`)

This directory holds the zero-dependency Node.js (ESM) scripts invoked by `.github/workflows/*.yml` (plus the manual `update-contributors-readme.mjs` maintenance helper). Keeping non-trivial logic out of YAML keeps workflows readable, testable (`node --check`, `node --test`), and auditable.

## Security & Trust Model

**Only maintainers are trusted.** Pull requests from external forks are treated as untrusted code:

1. **Zero secrets & zero dangerous triggers**:
   - `ci.yml` (`build-and-test`, `e2e-example`) and `compat-matrix.yml` run on `pull_request` with `contents: read` and zero secrets.
   - `pr-title.yml` uses `pull_request` with `pull-requests: read` only and **never** checks out PR code or executes any repo script.
   - `release.yml` runs only on `push` to `master` and maintainer-triggered `workflow_dispatch`.
   - Zero `pull_request_target`, `issue_comment`, or `workflow_run` workflows exist in this repository, and zero static PATs are stored as secrets.
   - PR demo previews run isolated on **Netlify** (`netlify.toml`) on unique per-PR subdomains with Netlify's `Untrusted deploys policy: Require approval` for external forks and zero secrets.
2. **Job-level isolation in `release.yml`**:
   - `build-candidate` and `e2e-example` run with `contents: read`, zero secrets, `persist-credentials: false`, and `verify-head-sha.mjs` before `npm ci`.
   - Privileged jobs (`comment-release-pr`, `publish-npm`) run on fresh VMs checking out `.github/scripts/` **strictly from `master`** (`ref: master`).
3. **Strict input validation & argv-only subprocess execution**:
   - Workflows pass values exclusively through `env:` variables (never inline `${{ ... }}` inside `run:`).
   - All scripts validate inputs via `validate.mjs` (strict anchored ASCII regexes rejecting NUL bytes, CR/LF, control chars, non-ASCII, traversal `..`, leading `-` option injection, and disallowed URL hosts) and spawn subprocesses exclusively with `execFileSync` argv arrays.

## Script Reference

| Script | Used By | Purpose |
|---|---|---|
| `validate.mjs` | All `.github/scripts/*.mjs` | Shared zero-dependency input validators, `writeOutputs`, `findTarball`, and `assertNoSymlinks` helpers. |
| `validate.test.mjs` | `ci.yml` (`node --test`) | Unit and adversarial test suite verifying `validate.mjs` and `verify-tarball-safe.mjs`. |
| `verify-tarball-safe.mjs` | `publish-npm.mjs`, `install-tarball-and-e2e.mjs`, `install-and-build-compat-app.mjs` | Validates `.tgz` archive entries (regular files/dirs only, zero duplicates, allowlisted library paths), `tslib`-only runtime dep, `@angular/material`-only semver `peerDependencies`, and forbidden manifest fields. |
| `verify-head-sha.mjs` | `release.yml` | TOCTOU guard asserting `git rev-parse HEAD === EXPECTED_SHA` before `npm ci`. |
| `pack-library.mjs` | `ci.yml`, `compat-matrix.yml`, `release.yml` | Runs `npm run build-lib`, packs `dist-lib/` into a `.tgz` tarball, validates version/path, and writes `version` + `tgz_path` to `GITHUB_OUTPUT`. |
| `install-and-build-compat-app.mjs` | `compat-matrix.yml` | Verifies the candidate `.tgz`, rewrites consumer `package.json` to `file:<tgz>`, drops its historical lockfile, and runs `npm install` + `npm run build` across Angular 17–22 snapshots. |
| `install-tarball-and-e2e.mjs` | `ci.yml`, `release.yml` | Verifies and installs the candidate `.tgz` in `ngx-mat-select-search-example`, builds it, installs Playwright Chromium, and runs local E2E. |
| `parse-release-pr.mjs` | `release.yml` | Parses `release-please`'s JSON `pr` output into validated `pr_branch`, `pr_number`, and `pr_version` step outputs. |
| `resolve-release-target.mjs` | `release.yml` | Resolves and validates `target_ref` and immutable `target_sha` (enforcing optional `expected_sha` prefix and `master` ancestry in `publish` mode). |
| `comment-release-pr.mjs` | `release.yml` | Posts the pre-release verification summary onto the active Release PR. |
| `publish-npm.mjs` | `release.yml` | Verifies `npm >= 11.15.0` and tarball safety, stages via `npm stage publish --tag <tag> --provenance --access public -- <tgz>`, and writes 2FA approval instructions to the step summary. |
| `update-contributors-readme.mjs` | Manual / Maintainer skill | Zero-dependency script that refreshes the community Contributors table in `README.md` via `gh api`. |
