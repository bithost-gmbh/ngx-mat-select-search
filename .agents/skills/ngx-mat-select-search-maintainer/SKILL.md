---
name: ngx-mat-select-search-maintainer
description: Maintainer runbook for reviewing PRs, triggering live PR demo previews, managing Dependabot updates, verifying Angular backwards compatibility, and cutting staged npm releases for bithost-gmbh/ngx-mat-select-search and bithost-gmbh/ngx-mat-select-search-example. Use whenever asked to review PRs, deploy a PR preview, triage Dependabot, upgrade Angular, or publish a release for ngx-mat-select-search.
---

# `ngx-mat-select-search` Maintainer Skill

Structured runbook for maintaining `bithost-gmbh/ngx-mat-select-search` and its companion repository `bithost-gmbh/ngx-mat-select-search-example`.

## Non-Negotiable Rules

1. **Confirm before GitHub writes**: Never merge PRs, post PR comments (including `/preview`), approve runs, close PRs, trigger workflows, or modify repo settings without explicit user confirmation.
2. **Only maintainers are trusted**: External fork PRs are untrusted code. Always inspect diffs before recommending CI approval (for brand-new GitHub accounts held by `first_time_contributors_new_to_github`) or a `/preview` deployment.
3. **Never run `npm publish` locally**: Releases run exclusively through GitHub Actions stage-only OIDC Trusted Publishing (`npm stage publish --provenance`) + maintainer 2FA approval on `npmjs.com`.
4. **Never rewrite `master` history in `ngx-mat-select-search-example`**: Historical SHAs (`31ecf7c`–`59948ee`) are referenced directly by `.github/workflows/compat-matrix.yml` for Angular 17–21 compatibility tests.
5. **Preserve `// x-release-please-version`**: Keep the trailing comment on `MatSelectSearchVersion` in `src/app/mat-select-search/ngx-mat-select-search.module.ts`.

---

## 1. Reviewing a Pull Request

When asked to review an open PR (`gh pr view <N> -R bithost-gmbh/ngx-mat-select-search` + `gh pr diff <N>`):

1. **Security screening (especially for external forks)**:
   - Check edits to `.github/workflows/**`, `.github/scripts/**`, `package.json` (`scripts`, new deps), `angular.json`, or `tsconfig*.json`.
   - Verify zero secret exfiltration, zero lifecycle install hooks (`preinstall`/`install`/`postinstall`), and zero unpinned GitHub Actions (`sha_pinning_required` is enforced).
2. **Library & backwards-compatibility checks (`src/app/mat-select-search/**`)**:
   - Ensure `MatSelectSearchComponent` keeps `ChangeDetectionStrategy.OnPush`.
   - Ensure templates contain no Angular-version-specific migration helpers (e.g. `$safeNavigationMigration(...)`) that break Angular 17–21 consumers.
   - If `package.json` changed, verify `peerDependencies["@angular/material"]` was not wiped or narrowed unintentionally.
   - Check unit test coverage in `src/app/mat-select-search/mat-select-search.component.spec.ts`.
3. **CI & Compatibility status**:
   - Unprivileged CI (`pull_request`, `contents: read`, zero secrets) auto-runs for existing GitHub accounts (`first_time_contributors_new_to_github`); brand-new GitHub accounts require maintainer approval before CI runs.
   - Confirm required checks pass: `Validate Conventional Commit PR title`, `Lint, Unit Tests, and Build`, `E2E Test in Example App`, plus `Angular 17`–`22` in `Angular Compatibility Matrix` whenever library/config files change.
4. **Merge discipline**:
   - Confirm the PR title follows Conventional Commits (`fix:` -> patch, `feat:` -> minor, `feat!:` / `BREAKING CHANGE:` -> major; `chore:`/`ci:`/`docs:`/`refactor:`/`test:` omitted from `CHANGELOG.md`).
   - Recommend **squash-merge** (and offer to trigger a live `/preview` first if UI behavior changed).

---

## 2. Triggering a Live PR Demo Preview

### Fast path (directly on the PR — main demo only, ~2 min)
Once the user confirms after diff review, comment `/preview <7-char-head-sha>` (pinning the reviewed commit SHA to prevent TOCTOU force-push races) on the PR:

```bash
gh pr comment <PR_NUMBER> -R bithost-gmbh/ngx-mat-select-search --body "/preview <HEAD_SHA_PREFIX>"
```

- Workflow `.github/workflows/pr-preview.yml` is restricted to maintainers (`Write`/`Maintain`/`Admin` roles, `issue_comment` only) by a repository GitHub Actions Policy (`Settings -> Actions -> Policies`) with YAML `author_association` + GitHub API permission defense-in-depth; it validates `/preview` (and optional `<sha>` prefix, or checks fork `pushed_at` / PR force-push timeline timestamps against `comment.created_at`) and open PR state, reacts with 👀, pins the exact `head.sha`, builds in an isolated zero-secret VM, preserves live `/`, deploys `/pr-<PR_NUMBER>/`, and posts (or updates in-place) the clickable link directly on the PR.
- Comment `/preview <HEAD_SHA_PREFIX> --with-example` (or `/preview --with-example`) to also pack the `.tgz` into `ngx-mat-select-search-example`, deploy `https://bithost-gmbh.github.io/ngx-mat-select-search-example/pr-<PR_NUMBER>/`, and run live Playwright E2E.

### Manual fallback (`workflow_dispatch` on `release.yml`)
Useful for testing arbitrary branches/tags or custom subpaths (also auto-posts/updates the preview link comment on the PR when `ref` is `pull/<PR_NUMBER>/head`):

```bash
gh workflow run release.yml \
  -R bithost-gmbh/ngx-mat-select-search \
  --ref master \
  -f mode=preview \
  -f ref=pull/<PR_NUMBER>/head \
  -f expected_sha=<HEAD_SHA_PREFIX> \
  -f deploy_main_demo=true \
  -f deploy_example_app=false
```

---

## 3. End-to-End Release Process

1. **Inspect the `release-please` PR (`chore(master): release X.Y.Z`)**:
   - Verify `CHANGELOG.md`, `package.json`, `package-lock.json`, `.release-please-manifest.json`, and `MatSelectSearchVersion`.
   - Verify the live pre-release preview at `https://bithost-gmbh.github.io/ngx-mat-select-search-example/prerelease/` (`curl -fsSL .../prerelease/build-info.json`) and confirm the linked Playwright E2E run passed.
2. **Trigger required checks & squash-merge the Release PR** (with user confirmation):
   - Because `release-please` opens PRs with `GITHUB_TOKEN`, trigger required CI checks via `gh pr close <PR#> && gh pr reopen <PR#>` (or `gh pr update-branch <PR#>` if behind `master`) and wait for all required checks to pass.
   - Squash-merge keeping the title `chore(master): release X.Y.Z`.
3. **Watch `Release & Preview` until the `npm-publish` approval gate**:
   - Track the `release.yml` run triggered on the merge commit until `Stage on npm (OIDC Trusted Publishing)` enters status `waiting`.
   - Provide the direct GitHub Actions run URL so the maintainer can click **Review deployments -> Approve `npm-publish`**.
4. **2FA Approval on `npmjs.com`**:
   - Once `Stage on npm` completes, remind the maintainer to open **Staged Packages** on `https://www.npmjs.com/` (or run `npm stage list ngx-mat-select-search` + `npm stage approve <stage-id>`) and approve with **2FA**.
   - Verify live availability: `npm view ngx-mat-select-search@<version> version`.
5. **Sync `ngx-mat-select-search-example` & StackBlitz**:
   - Once live on npm (and user confirms), run:
     ```bash
     gh workflow run release.yml -R bithost-gmbh/ngx-mat-select-search --ref master -f mode=sync-example
     ```
   - Wait for `sync-package.yml` in `bithost-gmbh/ngx-mat-select-search-example` to open the update PR, ensure `Build & Playwright E2E` passes, and squash-merge on user confirmation so `/master/` and StackBlitz update.

---

## 4. Dependabot & Angular Upgrades

- **Dependabot triage**: `.github/workflows/dependabot-triage.yml` auto-closes failing `dependabot[bot]` PRs. When reviewing remaining open Dependabot PRs:
  - Merge grouped minor/patch updates once all CI + Angular 17–22 compat matrix checks pass.
  - Close & `@dependabot ignore this major version` on mismatched major `@types/*` bumps (e.g. `@types/node` ahead of supported Node LTS, or `@types/jasmine` ahead of `jasmine-core`).
- **Angular major upgrades**:
  - Run `ng update`, then inspect `git diff` for known pitfalls: restored `peerDependencies`, no `$safeNavigationMigration` in library templates, `OnPush` lint compliance, and TypeScript strict property initialization in `MatSelectSearchComponent`.
  - Verify `dist-lib/fesm2022/ngx-mat-select-search.mjs` `minVersion` and confirm `Angular 17`–`22` compat matrix passes.
  - Determine semver bump: `feat:` (minor) if backwards compatible; `feat!:` / `BREAKING CHANGE:` (major) if minimum supported Angular version increases.
