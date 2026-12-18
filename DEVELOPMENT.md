# Development, Previews & Release Guide

Guide for contributors and maintainers of `ngx-mat-select-search`. For AI coding agent conventions and repository architecture details, see [AGENTS.md](AGENTS.md) and [.github/scripts/README.md](.github/scripts/README.md).

## Local Development

Requires **Node.js >= 22.22.3** (CI uses **Node 24.x**).

```bash
npm ci                     # Install dependencies
npm start                  # Dev server at http://localhost:4200/
npm run lint               # ESLint + angular-eslint
npm run test               # Karma unit tests
npm run test.ci            # Karma unit tests in ChromeHeadless
npm run build.ci           # Production build of the demo app (dist/browser)
npm run build-lib          # Build partial-Ivy npm package into dist-lib/
(cd dist-lib && npm pack)  # Pack ngx-mat-select-search-<version>.tgz
```

## Pull Requests & External Contributions

1. **Conventional Commit PR titles are enforced** by `.github/workflows/pr-title.yml` (`feat:`, `fix:`, `perf:`, `revert:`, `docs:`, `chore:`, `refactor:`, `test:`, `build:`, `ci:`).
2. **External fork PR approval**: GitHub Actions is configured to require maintainer approval (`all_external_contributors`) before running CI on external fork PRs.
   - First inspect the PR diff, then click **Approve and run** on the PR's GitHub Actions banner.
   - CI then runs `Lint, Unit Tests, and Build`, `E2E Test in Example App`, `Validate Conventional Commit PR title`, and (when library/config files change) the **Angular 17–22 Compatibility Matrix** in read-only, zero-secret VMs.
3. **Prefer squash-merge** so `master` commit history stays clean for automatic changelog generation:
   - `fix:` -> patch bump (`x.y.Z`)
   - `feat:` -> minor bump (`x.Y.0`)
   - `feat!:` / `fix!:` or a `BREAKING CHANGE:` footer -> major bump (`X.0.0`)
   - `chore:`, `ci:`, `docs:`, `refactor:`, `test:`, `build:` -> omitted from `CHANGELOG.md` (unless breaking)
   - To force a specific version (e.g. `10.0.0`), include a `Release-As: 10.0.0` commit footer.

## Triggering a Live Build Preview for Any PR (Maintainers)

Whenever someone opens a PR and you want to test it online — without overwriting the live `/` demo, `/master/`, or `/prerelease/` — trigger **Actions -> Release & Preview -> Run workflow** on branch **`master`**:

| Input | Value |
|---|---|
| **`mode`** | `preview` |
| **`ref`** | `pull/<PR_NUMBER>/head` (or any branch name, e.g. `feat/my-branch`) |
| **`subpath`** | Leave empty to auto-derive `pr-<PR_NUMBER>` (for `pull/<PR_NUMBER>/head`), or provide a lowercase slug like `pr-657` *(never `master` or `prerelease`)* |
| **`deploy_main_demo`** | `true` (default) — deploys the main repo demo to `https://bithost-gmbh.github.io/ngx-mat-select-search/<subpath>/` while preserving `/` |
| **`deploy_example_app`** | `true` (default) — also builds the PR's `.tgz` into `ngx-mat-select-search-example`, deploys it to `https://bithost-gmbh.github.io/ngx-mat-select-search-example/<subpath>/` (preserving `/master/`), and runs live Playwright E2E against it |

Or via GitHub CLI:

```bash
gh workflow run release.yml \
  -R bithost-gmbh/ngx-mat-select-search \
  --ref master \
  -f mode=preview \
  -f ref=pull/657/head \
  -f deploy_main_demo=true \
  -f deploy_example_app=true
```

> **Security note**: Untrusted PR code runs strictly in isolated build VMs (`contents: read`, zero secrets, `persist-credentials: false`, no `master` Actions cache). Still inspect an external PR's diff before deploying its compiled frontend bundle to GitHub Pages.

## Release Process (End-to-End)

Releases run entirely in GitHub Actions — **never run `npm publish` locally**.

1. **Merge changes to `master`** using squash-merge with Conventional Commit titles.
2. **Review the automated Release PR & live `/prerelease/` preview**:
   - `release-please` automatically opens/updates a Release PR (`chore(master): release X.Y.Z`) updating `CHANGELOG.md`, `package.json`, `package-lock.json`, `.release-please-manifest.json`, and `MatSelectSearchVersion`.
   - `Release & Preview` builds and packs the candidate `.tgz`, deploys it to `https://bithost-gmbh.github.io/ngx-mat-select-search-example/prerelease/`, runs live Playwright E2E against it, and comments the preview + E2E run links directly on the Release PR.
3. **Trigger checks & merge the Release PR**:
   - Because GitHub suppresses `pull_request` workflows on PRs created by `GITHUB_TOKEN`, **close and reopen** the Release PR (or click **Update branch** if behind `master`) so the required CI checks run and turn green.
   - **Squash-merge** the Release PR (keeping the title `chore(master): release X.Y.Z`).
4. **Approve staging on GitHub Actions**:
   - Merging cuts the bare semver GitHub tag & Release (e.g. `9.1.0`), re-verifies the tarball + live `/prerelease/` E2E, and pauses at **`Stage on npm (OIDC Trusted Publishing)`** in the `npm-publish` environment.
   - Open the workflow run -> **Review deployments** -> approve **`npm-publish`**. CI runs `npm stage publish <tgz> --provenance --access public` (no static `NPM_TOKEN`).
5. **Approve with 2FA on `npmjs.com`**:
   - The staged version is **not publicly installable yet**.
   - Open your **Staged Packages** tab on [npmjs.com](https://www.npmjs.com/) (or run `npm stage list ngx-mat-select-search` + `npm stage approve <stage-id>`) and approve with **2FA** to make it live.
6. **Sync `ngx-mat-select-search-example` & StackBlitz**:
   - Once the new version is live on npm, run **Actions -> Release & Preview -> Run workflow** on `master` with **`mode: sync-example`** (leave `ref` empty to use `master`'s `package.json` version, or enter a specific semver).
   - That dispatches `sync-package.yml` in `bithost-gmbh/ngx-mat-select-search-example`, which verifies production build + Playwright E2E and opens an update PR. Close/reopen that PR so `Build & Playwright E2E` runs, then squash-merge it to update `/master/` and StackBlitz.

### Publishing a Pre-release Tag (Optional)

To stage a release under a custom npm dist-tag such as `next`, run **Actions -> Release & Preview -> Run workflow** on `master` with `mode: publish`, `ref: <tag-or-branch>`, and `npm_tag: next`.

## Angular Upgrades & Backwards Compatibility

- Angular follows an annual major release cycle after v22 (v23 targeted for June 2027).
- `.github/workflows/compat-matrix.yml` automatically builds and runs Playwright E2E against historical snapshots of `ngx-mat-select-search-example` across all supported Angular majors (**Angular 17–22**).
- See [AGENTS.md](AGENTS.md#angular-upgrades--backwards-compatibility-testing) for known `ng update` pitfalls (`peerDependencies`, `$safeNavigationMigration`, `OnPush`, `minVersion`).

## Dependabot & Security

- `.github/dependabot.yml` groups minor/patch updates with `versioning-strategy: increase` (updating both `package.json` and `package-lock.json`).
- `.github/workflows/dependabot-triage.yml` automatically closes failing `dependabot[bot]` PRs so only green updates reach your inbox.
- Both repositories enforce `default_workflow_permissions: read`, full 40-char SHA action pinning (`sha_pinning_required`), secret scanning + push protection, `master` branch protection, and `all_external_contributors` fork PR approval.
