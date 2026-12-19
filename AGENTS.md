# AGENTS.md — `ngx-mat-select-search`

Guidance for AI coding agents and maintainers working in `bithost-gmbh/ngx-mat-select-search`.

## Repository Overview

- **Library source**: `src/app/mat-select-search/`
  - Entry point: `src/app/mat-select-search/public_api.ts` (configured in `ng-package.json`, outputs to `dist-lib/`).
  - Version constant: `MatSelectSearchVersion` in `src/app/mat-select-search/ngx-mat-select-search.module.ts`. Keep the trailing `// x-release-please-version` comment intact so `release-please` updates it automatically.
- **In-repo demo app**: `src/app/examples/` and `src/app/app.component.*` (deployed to `https://bithost-gmbh.github.io/ngx-mat-select-search/` on every push to `master`; PR Deploy Previews run isolated on **Netlify** via `netlify.toml`).
- **Companion example & E2E repo**: `bithost-gmbh/ngx-mat-select-search-example`
  - Hosts the standalone StackBlitz demo (`https://stackblitz.com/github/bithost-gmbh/ngx-mat-select-search-example`), the stable GitHub Pages site (`https://bithost-gmbh.github.io/ngx-mat-select-search-example/master/`), the Playwright E2E suite (`e2e/select-search.spec.ts`), and historical git snapshots used for Angular backwards-compatibility testing.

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
- **Squash-merge is enforced** on `master` so history stays clean and `release-please` generates accurate `CHANGELOG.md` entries:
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
2. **Pre-Release Tarball Verification, Netlify Preview & Playwright E2E**
   - Whenever `release-please` creates/updates the Release PR (or cuts a release), `build-candidate` runs lint, unit tests, `npm run build-lib`, and `npm pack`, and `e2e-example` verifies the exact `.tgz` locally inside a read-only checkout of `bithost-gmbh/ngx-mat-select-search-example@master` with Playwright E2E.
   - `comment-release-pr` posts the verification summary onto the Release PR, and **Netlify** automatically builds an isolated Deploy Preview on the Release PR for visual inspection before merging.
3. **Approval-Gated Staged Publish via npm Trusted Publishing (OIDC)**
   - Merging the Release PR causes `release-please` to create the GitHub tag and GitHub Release.
   - After `e2e-example` passes for the release tag, `publish-npm` runs inside the `npm-publish` GitHub Environment (configured with required maintainer approval) on Node `24.x` (`npm >= 11.15.0`) with `id-token: write` and stages the exact verified `.tgz` tarball using `npm stage publish <tgz> --provenance --access public` — **no static `NPM_TOKEN` secret is used**.
   - The staged version is **not publicly installable** until a maintainer reviews and approves it with **2FA** in the **Staged Packages** tab on `npmjs.com` (or via `npm stage approve <stage-id>`).
4. **Post-Approval Example Repo & StackBlitz Sync**
   - Once the staged release is approved with 2FA and live on npm, Dependabot in `bithost-gmbh/ngx-mat-select-search-example` automatically opens an E2E-verified PR updating `ngx-mat-select-search` (no cross-repo PAT required). Merging that PR updates `/master/` and StackBlitz.
5. **PR Previews & Manual Release Triggers**
   - **PR previews (Netlify, `netlify.toml`)**: Netlify builds isolated per-PR Deploy Previews (`https://deploy-preview-<N>--<site>.netlify.app/`) with zero GitHub tokens or secrets, skipping `master` builds so GitHub Pages remains the production host. External fork PRs require maintainer approval in Netlify (`Untrusted deploys policy: Require approval`).
   - **Manual release triggers (`workflow_dispatch` on `release.yml`)**:
     - `mode: release-please` — manually re-run `release-please`.
     - `mode: publish` — verify and stage an existing `master`-reachable tag/ref on npm (supports custom `npm_tag`, e.g. `next` for prereleases, plus optional `expected_sha`).
6. **Workflow Scripts & Security Boundaries (`.github/scripts/`)**
   - All non-trivial workflow logic lives in zero-dependency Node.js (`.mjs`) scripts in `.github/scripts/` using `validate.mjs` and `execFileSync` (documented in `.github/scripts/README.md`).
   - Zero `pull_request_target`, `issue_comment`, or `workflow_run` triggers, and zero static PAT secrets exist across either repository.
   - `pull_request` workflows run with `contents: read` and zero secrets, `pr-title.yml` never checks out PR code, and `release.yml` isolates candidate builds (`build-candidate`, `e2e-example`, zero secrets) from privileged jobs (`comment-release-pr`, `publish-npm`), which check out `.github/scripts/` strictly from `master`.
7. **Contributors README Update (Manual)**
   - Run `node .github/scripts/update-contributors-readme.mjs` locally (with `gh` authenticated) and open a `docs: update contributors list in README` PR when refreshing the `README.md` contributors table.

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

## One-Time GitHub, Netlify & npm Configuration Checklist

1. **GitHub Pages (both repos)**: Settings -> Pages -> Build and deployment -> Source: **GitHub Actions**.
2. **Netlify (`ngx-mat-select-search` PR Previews)**: Connect `bithost-gmbh/ngx-mat-select-search` on Netlify (`netlify.toml` auto-detected), keep **Untrusted deploys policy: `Require approval`** for external fork PRs, set **Branch deploys: `None`**, and store **zero environment secrets**.
3. **GitHub Environment (`ngx-mat-select-search`)**: Settings -> Environments -> **`npm-publish`** with **Required reviewers** enabled (restricted to `master`).
4. **npm Trusted Publisher (`ngx-mat-select-search` on npmjs.com)**: Package Settings -> Trusted publishing -> GitHub Actions:
   - Organization: `bithost-gmbh`, Repository: `ngx-mat-select-search`, Workflow: `release.yml`, Environment: `npm-publish`
   - Allowed actions: leave **`Allow npm publish` unchecked** (stage-only: `npm stage publish` is allowed).
   - Publishing access: **`Require two-factor authentication and disallow bypass 2fa tokens (recommended)`**.
5. **Branch, Tag & Actions protection (both repos)**: Protect `master` with required checks + squash-only merges, enable **Immutable Releases** and the tag protection ruleset on `ngx-mat-select-search`, enforce `sha_pinning_required: true`, and restrict `allowed_actions` to `"selected"` (`github_owned_allowed: true` + explicit allowlisted actions).
