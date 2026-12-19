# AGENTS.md — `ngx-mat-select-search`

Guidance for AI coding agents and maintainers working in `bithost-gmbh/ngx-mat-select-search`.

## Repository Overview

- **Library source**: `src/app/mat-select-search/`
  - Entry point: `src/app/mat-select-search/public_api.ts` (configured in `ng-package.json`, outputs to `dist-lib/`).
  - Version constant: `MatSelectSearchVersion` in `src/app/mat-select-search/ngx-mat-select-search.module.ts`. Keep the trailing `// x-release-please-version` comment intact so `release-please` updates it automatically.
- **In-repo demo app**: `src/app/examples/` and `src/app/app.component.*` (deployed to `https://bithost-gmbh.github.io/ngx-mat-select-search/` on every push to `master`).
- **Companion example & E2E repo**: `bithost-gmbh/ngx-mat-select-search-example`
  - Hosts the standalone StackBlitz demo (`https://stackblitz.com/github/bithost-gmbh/ngx-mat-select-search-example`), the stable GitHub Pages site (`https://bithost-gmbh.github.io/ngx-mat-select-search-example/master/`), the online pre-release preview (`https://bithost-gmbh.github.io/ngx-mat-select-search-example/prerelease/`), the Playwright E2E suite (`e2e/select-search.spec.ts`), and historical git snapshots used for Angular backwards-compatibility testing.

## Local Development & Verification Commands

Requires **Node.js >= 22.22.3** (CI uses **Node 24.x**, which also bundles npm `>= 11.15.0` required for `npm stage publish` with npm OIDC Trusted Publishing).

```bash
npm ci
npm run lint          # ESLint + angular-eslint
npm run test.ci       # Karma unit tests in ChromeHeadless
npm run build.ci      # Production build of the GitHub Pages demo app (dist/browser)
npm run build-lib     # ng-packagr partial-Ivy library build (dist-lib/)
(cd dist-lib && npm pack)  # Produces ngx-mat-select-search-<version>.tgz
```

## Commits & Pull Requests

- **Conventional Commits are enforced on PR titles** by `.github/workflows/pr-title.yml` (`feat`, `fix`, `perf`, `revert`, `docs`, `chore`, `refactor`, `test`, `build`, `ci`).
- Prefer **squash-merge** on PRs so `master` history stays clean and `release-please` generates accurate `CHANGELOG.md` entries:
  - `fix:` -> patch bump (`x.y.Z`)
  - `feat:` -> minor bump (`x.Y.0`)
  - `feat!:` / `fix!:` or a `BREAKING CHANGE:` footer -> major bump (`X.0.0`)
  - `chore:`, `ci:`, `docs:`, `refactor:`, `test:`, `build:` -> hidden from `CHANGELOG.md` (unless marked breaking)
- To force a specific version (for example, cutting `10.0.0` explicitly), include a commit footer `Release-As: 10.0.0` on a commit merged to `master`.

## Automated Release Process

Releases run entirely in GitHub Actions — **do not run `npm publish` from a local machine**.

1. **Automated Release PR & Changelog (`.github/workflows/release.yml`)**
   - On pushes to `master`, `release-please` (`release-please-config.json` + `.release-please-manifest.json`) opens or updates a rolling Release PR that bumps `package.json`, `package-lock.json`, `MatSelectSearchVersion`, and prepends generated notes to `CHANGELOG.md`.
   - Tags use bare semver without a `v` prefix (`include-v-in-tag: false`, matching historical tags like `9.0.0`).
2. **Pre-Release Tarball Verification, Online Preview & Playwright E2E**
   - Whenever `release-please` creates/updates the Release PR (or cuts a release), the `preview-and-e2e` job runs lint, unit tests, `npm run build-lib`, and `npm pack`, then triggers `bithost-gmbh/ngx-mat-select-search-example`'s `preview-and-e2e.yml` workflow (when `EXAMPLE_REPO_TOKEN` is configured).
   - That workflow installs the candidate `.tgz`, deploys it online to `https://bithost-gmbh.github.io/ngx-mat-select-search-example/prerelease/` (while keeping `/master/` intact), waits for `prerelease/build-info.json` propagation, and runs the full Playwright E2E suite against the live `/prerelease/` URL.
   - A comment with the live preview URL and E2E run link is posted directly on the Release PR so the maintainer can manually inspect it before merging.
   - If `EXAMPLE_REPO_TOKEN` is not set, `preview-and-e2e` falls back to running Playwright E2E locally against a fresh checkout of `ngx-mat-select-search-example`.
3. **Approval-Gated Staged Publish via npm Trusted Publishing (OIDC)**
   - Merging the Release PR causes `release-please` to create the GitHub tag and GitHub Release.
   - After `preview-and-e2e` passes for the release tag, `publish-npm` runs inside the `npm-publish` GitHub Environment (configured with required maintainer approval) on Node `24.x` (`npm >= 11.15.0`) with `id-token: write` and stages the exact verified `.tgz` tarball using `npm stage publish <tgz> --provenance --access public` — **no static `NPM_TOKEN` secret is used**.
   - The staged version is **not publicly installable** until a maintainer reviews and approves it with **2FA** in the **Staged Packages** tab on `npmjs.com` (or via `npm stage approve <stage-id>`).
4. **Post-Approval Example Repo Sync**
   - Once the staged release is approved with 2FA and live on npm, trigger `release.yml` with `mode: sync-example` (leaving `ref` empty to use `master`'s `package.json` version, or specifying a semver) — or run `sync-package.yml` directly in `ngx-mat-select-search-example` — to open an automated, E2E-verified PR updating StackBlitz.
5. **PR Previews & Manual Release Triggers**
   - **PR previews (`.github/workflows/pr-preview.yml`)**: Maintainers comment `/preview` (or `/preview <sha>` to pin a reviewed commit) on any open PR to deploy the main demo to `https://bithost-gmbh.github.io/ngx-mat-select-search/pr-<N>/` (preserving `/`), or `/preview --with-example` (or `/preview <sha> --with-example`) to also deploy `ngx-mat-select-search-example` at `/pr-<N>/` with live Playwright E2E.
   - **Manual release triggers (`workflow_dispatch` on `release.yml`)**:
     - `mode: release-please` — manually re-run `release-please`.
     - `mode: publish` — verify and stage an existing `master`-reachable tag/ref on npm (supports custom `npm_tag`, e.g. `next` for prereleases, plus optional `expected_sha`).
     - `mode: sync-example` — dispatch `sync-package.yml` in `ngx-mat-select-search-example` after approving a staged version on `npmjs.com`.
6. **Workflow Scripts & Security Boundaries (`.github/scripts/`)**
   - All non-trivial workflow logic lives in zero-dependency Node.js (`.mjs`) scripts in `.github/scripts/` using `validate.mjs` and `execFileSync` (documented in `.github/scripts/README.md`).
   - Only maintainers are trusted: `pull_request` workflows run with `contents: read` and zero secrets, `pr-title.yml` never checks out PR code, and `pr-preview.yml` / `release.yml` isolate candidate builds (`build-candidate-demo`, `build-candidate`, zero secrets) from privileged jobs (`authorize`, `preview-and-e2e`, `publish-npm`, `sync-example-repo`), which check out `.github/scripts/` strictly from `master`.

## Angular Upgrades & Backwards Compatibility Testing

- Angular uses an **annual major release cycle** starting after Angular 22 (v22 released June 2026; v23 targeted for June 2027).
- **Automated compatibility matrix (`.github/workflows/compat-matrix.yml`)**:
  - Runs automatically on PRs touching `src/app/mat-select-search/**`, `package.json`, `ng-package.json`, or `tsconfig*.json` (and via `workflow_dispatch`).
  - Packs the candidate `.tgz`, installs it into historical snapshots of `ngx-mat-select-search-example` across supported Angular major versions (currently **Angular 17–22**), runs a production AOT build for each, and executes the Playwright E2E suite against every built bundle.
- **Known `ng update` pitfalls to check after every Angular major upgrade**:
  1. `ng update` can wipe `peerDependencies` in `package.json` — always check `git diff package.json` and restore/update `@angular/material` peer range based on compat-matrix results.
  2. Never keep Angular-version-specific migration helpers (such as `$safeNavigationMigration(...)`) inside library templates (`src/app/mat-select-search/*.html`), as they break older Angular consumers.
  3. `MatSelectSearchComponent` explicitly uses `ChangeDetectionStrategy.OnPush`. Avoid `ChangeDetectionStrategy.Eager` in repo components where `angular-eslint` enforces `OnPush`.
  4. Verify `dist-lib/fesm2022/ngx-mat-select-search.mjs` `minVersion` declarations and update both `package.json` (`peerDependencies`) and `README.md#compatibility` whenever the minimum supported Angular version changes.

## One-Time GitHub & npm Configuration Checklist

For the full online pipeline to work end-to-end:

1. **GitHub Pages (both repos)**: Settings -> Pages -> Build and deployment -> Source: **GitHub Actions**.
2. **GitHub Environment (`ngx-mat-select-search`)**: Settings -> Environments -> create **`npm-publish`** with **Required reviewers** enabled (and restrict deployment branches to `master`).
3. **npm Trusted Publisher (`ngx-mat-select-search` on npmjs.com)**: Package Settings -> Trusted publishing -> GitHub Actions:
   - Organization: `bithost-gmbh`
   - Repository: `ngx-mat-select-search`
   - Workflow filename: `release.yml`
   - Environment name: `npm-publish`
   - Allowed actions: leave **`Allow npm publish` unchecked** (stage-only: `npm stage publish` is allowed; note npm requires the first staged publish within 2 days of saving the config).
   - Publishing access: select **`Require two-factor authentication and disallow bypass 2fa tokens (recommended)`**.
4. **Cross-repo token (`ngx-mat-select-search`)**: Create a fine-grained PAT scoped **only** to `bithost-gmbh/ngx-mat-select-search-example` with **`Actions: Read and write`** only (do not grant `Contents` or `Pull requests` write permissions; `sync-package.yml` uses its own repo `GITHUB_TOKEN`), and save it as repository secret `EXAMPLE_REPO_TOKEN` in `bithost-gmbh/ngx-mat-select-search`.
5. **Branch & Tag protection (`ngx-mat-select-search`)**: Protect `master` with required checks (`Lint, Unit Tests, and Build`, `E2E Test in Example App`, `Validate Conventional Commit PR title`), prefer squash merges, enable **Immutable Releases** and a tag ruleset blocking deletion/force-updates on release tags, and restrict `allowed_actions` to `"selected"` (`github_owned_allowed: true` + explicit allowlisted actions).
6. **Actions Policy (`ngx-mat-select-search`)**: Settings -> Actions -> Policies -> active policy (`Restrict PR Preview (/preview) to maintainers`) scoped strictly to `.github/workflows/pr-preview.yml` restricting actors to `RepositoryRole` Write/Maintain/Admin and events to `issue_comment` only.
