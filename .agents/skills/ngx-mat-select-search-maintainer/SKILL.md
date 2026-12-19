---
name: ngx-mat-select-search-maintainer
description: Maintainer runbook for reviewing PRs, checking Netlify PR demo previews, managing Dependabot updates, verifying Angular backwards compatibility, updating README contributors manually, and cutting staged npm releases for bithost-gmbh/ngx-mat-select-search and bithost-gmbh/ngx-mat-select-search-example. Use whenever asked to review PRs, triage Dependabot, update contributors, upgrade Angular, or publish a release for ngx-mat-select-search.
---

# `ngx-mat-select-search` Maintainer Skill

Structured runbook for maintaining `bithost-gmbh/ngx-mat-select-search` and its companion repository `bithost-gmbh/ngx-mat-select-search-example`.

## Non-Negotiable Rules

1. **Confirm before GitHub writes**: Never merge PRs, post PR comments, approve runs, close PRs, trigger workflows, or modify repo settings without explicit user confirmation.
2. **Only maintainers are trusted**: External fork PRs are untrusted code. Always inspect diffs before recommending CI approval (for brand-new GitHub accounts held by `first_time_contributors_new_to_github`) or approving a Netlify Deploy Preview.
3. **Never run `npm publish` locally**: Releases run exclusively through GitHub Actions stage-only OIDC Trusted Publishing (`npm stage publish --provenance`) + maintainer 2FA approval on `npmjs.com`.
4. **Never rewrite `master` history in `ngx-mat-select-search-example`**: Historical SHAs (`31ecf7c`–`59948ee`) are referenced directly by `.github/workflows/compat-matrix.yml` for Angular 17–21 compatibility tests.
5. **Preserve `// x-release-please-version`**: Keep the trailing comment on `MatSelectSearchVersion` in `src/app/mat-select-search/ngx-mat-select-search.module.ts`.

---

## 1. Reviewing a Pull Request

When asked to review an open PR (`gh pr view <N> -R bithost-gmbh/ngx-mat-select-search` + `gh pr diff <N>`):

1. **Security screening (especially for external forks)**:
   - Check edits to `.github/workflows/**`, `.github/scripts/**`, `netlify.toml`, `package.json` (`scripts`, new deps), `angular.json`, or `tsconfig*.json`.
   - Verify zero secret exfiltration, zero lifecycle install hooks (`preinstall`/`install`/`postinstall`), and zero unpinned or non-allowlisted GitHub Actions (`sha_pinning_required` and `allowed_actions: "selected"` are enforced).
2. **Library & backwards-compatibility checks (`src/app/mat-select-search/**`)**:
   - Ensure `MatSelectSearchComponent` keeps `ChangeDetectionStrategy.OnPush`.
   - Ensure templates contain no Angular-version-specific migration helpers (e.g. `$safeNavigationMigration(...)`) that break Angular 17–21 consumers.
   - If `package.json` changed, verify `peerDependencies["@angular/material"]` was not wiped or narrowed unintentionally.
   - Check unit test coverage in `src/app/mat-select-search/mat-select-search.component.spec.ts`.
3. **CI & Compatibility status**:
   - Unprivileged CI (`pull_request`, `contents: read`, zero secrets) auto-runs for existing GitHub accounts (`first_time_contributors_new_to_github`); brand-new GitHub accounts require maintainer approval before CI runs.
   - Confirm required checks pass: `Validate Conventional Commit PR title`, `Lint, Unit Tests, and Build` (includes `zizmor`), `E2E Test in Example App`, plus `Angular 17`–`22` in `Angular Compatibility Matrix` whenever library/config files change.
4. **Merge discipline**:
   - Confirm the PR title follows Conventional Commits (`fix:` -> patch, `feat:` -> minor, `feat!:` / `BREAKING CHANGE:` -> major; `chore:`/`ci:`/`docs:`/`refactor:`/`test:` omitted from `CHANGELOG.md`).
   - Recommend **squash-merge** (and inspect the Netlify Deploy Preview first if UI behavior changed).

---

## 2. Isolated PR Demo Previews (Netlify)

- Live PR previews run on **Netlify** (`netlify.toml`) on isolated per-PR subdomains (`https://deploy-preview-<PR_NUMBER>--<site>.netlify.app/`), with zero GitHub tokens or secrets and zero exposure to `bithost-gmbh.github.io`.
- For same-repo branches (including `release-please` PRs), Netlify builds the preview automatically and links it on the PR's checks.
- For **external fork PRs**, Netlify holds the preview under **Untrusted deploys policy: `Require approval`** — inspect the PR diff first, then direct the maintainer to approve the deploy in Netlify's **Deploys** tab if visual inspection is needed.

---

## 3. End-to-End Release Process

1. **Inspect the `release-please` PR (`chore(master): release X.Y.Z`)**:
   - Verify `CHANGELOG.md`, `package.json`, `package-lock.json`, `.release-please-manifest.json`, and `MatSelectSearchVersion`.
   - Confirm the `Release` workflow's pre-release `Verify Tarball in Example App (Playwright E2E)` passed and inspect the PR's Netlify Deploy Preview check.
2. **Trigger required checks & squash-merge the Release PR** (with user confirmation):
   - Because `release-please` opens PRs with `GITHUB_TOKEN`, trigger required CI checks via `gh pr close <PR#> && gh pr reopen <PR#>` (or `gh pr update-branch <PR#>` if behind `master`) and wait for all required checks to pass.
   - Squash-merge keeping the title `chore(master): release X.Y.Z`.
3. **Watch `Release` until the `npm-publish` approval gate**:
   - Track the `release.yml` run triggered on the merge commit until `Stage on npm (OIDC Trusted Publishing)` enters status `waiting`.
   - Provide the direct GitHub Actions run URL so the maintainer can click **Review deployments -> Approve `npm-publish`**.
4. **2FA Approval on `npmjs.com`**:
   - Once `Stage on npm` completes, remind the maintainer to open **Staged Packages** on `https://www.npmjs.com/` (or run `npm stage list ngx-mat-select-search` + `npm stage approve <stage-id>`) and approve with **2FA**.
   - Verify live availability: `npm view ngx-mat-select-search@<version> version`.
5. **Verify `ngx-mat-select-search-example` & StackBlitz Sync**:
   - Once live on npm, Dependabot in `bithost-gmbh/ngx-mat-select-search-example` automatically opens an update PR for `ngx-mat-select-search` (excluded from the 7-day cooldown). Ensure `Build & Playwright E2E` passes and squash-merge on user confirmation so `/master/` and StackBlitz update.

---

## 4. Dependabot & Angular Upgrades

- **Dependabot triage** (both repos use a 7-day supply-chain `cooldown`):
  - Merge grouped minor/patch updates once all CI + Angular 17–22 compat matrix checks pass.
  - Close failing Dependabot PRs manually; comment `@dependabot ignore this major version` on mismatched major bumps (e.g. `@types/node` ahead of supported Node LTS, or `@types/jasmine` ahead of `jasmine-core`).
- **Angular major upgrades**:
  - Run `ng update`, then inspect `git diff` for known pitfalls: restored `peerDependencies`, no `$safeNavigationMigration` in library templates, `OnPush` lint compliance, and TypeScript strict property initialization in `MatSelectSearchComponent`.
  - Verify `dist-lib/fesm2022/ngx-mat-select-search.mjs` `minVersion` and confirm `Angular 17`–`22` compat matrix passes.
  - Determine semver bump: `feat:` (minor) if backwards compatible; `feat!:` / `BREAKING CHANGE:` (major) if minimum supported Angular version increases.

---

## 5. Updating Contributors in `README.md` (Manual)

There is no scheduled `main.yml` workflow; refresh the contributors table manually whenever asked or periodically during maintenance:

1. Ensure local `master` is clean and up to date (`git checkout master && git pull --ff-only`), then create a branch:
   ```bash
   git checkout -b docs/update-contributors-readme
   ```
2. Run the zero-dependency script (uses authenticated `gh api`, HTML-escapes display names, and safely replaces the block between `<!-- readme: contributors -start -->` and `<!-- readme: contributors -end -->`):
   ```bash
   node .github/scripts/update-contributors-readme.mjs
   ```
3. Inspect `git diff README.md`. If there are changes (and with user confirmation), commit, push, and open a PR:
   ```bash
   git add README.md
   git commit -m "docs: update contributors list in README"
   git push -u origin docs/update-contributors-readme
   gh pr create -R bithost-gmbh/ngx-mat-select-search \
     --base master \
     --head docs/update-contributors-readme \
     --title "docs: update contributors list in README" \
     --body "Manual refresh of the community contributors table in \`README.md\`."
   ```
4. Wait for CI checks to pass, then squash-merge on user confirmation.
