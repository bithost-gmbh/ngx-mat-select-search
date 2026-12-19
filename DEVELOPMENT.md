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
2. **External fork PR CI**: GitHub Actions uses `first_time_contributors_new_to_github` fork PR approval — existing GitHub users get automatic unprivileged CI (`Lint, Unit Tests, and Build`, `E2E Test in Example App`, `Validate Conventional Commit PR title`, and the **Angular 17–22 Compatibility Matrix** in read-only, zero-secret VMs); brand-new GitHub accounts require a maintainer to inspect the diff and click **Approve and run**.
3. **Squash-merge is enforced** so `master` commit history stays clean for automatic changelog generation:
   - `fix:` -> patch bump (`x.y.Z`)
   - `feat:` -> minor bump (`x.Y.0`)
   - `feat!:` / `fix!:` or a `BREAKING CHANGE:` footer -> major bump (`X.0.0`)
   - `chore:`, `ci:`, `docs:`, `refactor:`, `test:`, `build:` -> omitted from `CHANGELOG.md` (unless breaking)
   - To force a specific version (e.g. `10.0.0`), include a `Release-As: 10.0.0` commit footer.

## Isolated PR Demo Previews (Netlify)

Live PR demo previews are built and hosted on **Netlify** via [`netlify.toml`](netlify.toml):

- Each PR gets an **isolated unique subdomain origin** (`https://deploy-preview-<PR_NUMBER>--<site>.netlify.app/`), completely separated from `https://bithost-gmbh.github.io` and from other PRs, with zero GitHub tokens or secrets and automatic teardown when the PR closes.
- `netlify.toml` skips non-`deploy-preview` contexts so pushes to `master` spend zero Netlify credits and GitHub Pages continues hosting the production demo at `https://bithost-gmbh.github.io/ngx-mat-select-search/`.
- External fork PRs are gated by Netlify's **Untrusted deploys policy: `Require approval`** — inspect the PR diff first, then click **Approve** in Netlify's Deploys tab to build the preview.

## Release Process (End-to-End)

Releases run entirely in GitHub Actions — **never run `npm publish` locally**.

1. **Merge changes to `master`** using squash-merge with Conventional Commit titles.
2. **Review the automated Release PR & Netlify Deploy Preview**:
   - `release-please` automatically opens/updates a Release PR (`chore(master): release X.Y.Z`) updating `CHANGELOG.md`, `package.json`, `package-lock.json`, `.release-please-manifest.json`, and `MatSelectSearchVersion`.
   - `Release` builds and packs the candidate `.tgz`, verifies it locally in `ngx-mat-select-search-example` via Playwright E2E, and comments the verification status on the Release PR. Inspect the PR's Netlify Deploy Preview check to visually verify the demo.
3. **Trigger checks & squash-merge the Release PR** (keeping title `chore(master): release X.Y.Z`):
   - Because `release-please` opens PRs with `GITHUB_TOKEN`, close & reopen the Release PR (or click **Update branch** if behind `master` — handled automatically by the maintainer skill) so required CI checks run and pass, then squash-merge it.
4. **Approve staging on GitHub Actions**:
   - Merging cuts the bare semver GitHub tag & Release (e.g. `9.1.0`), re-verifies the tarball + Playwright E2E, and pauses at **`Stage on npm (OIDC Trusted Publishing)`** in the `npm-publish` environment.
   - Open the workflow run -> **Review deployments** -> approve **`npm-publish`**. CI runs `npm stage publish <tgz> --provenance --access public` (no static `NPM_TOKEN`).
5. **Approve with 2FA on `npmjs.com`**:
   - The staged version is **not publicly installable yet**.
   - Open your **Staged Packages** tab on [npmjs.com](https://www.npmjs.com/) (or run `npm stage list ngx-mat-select-search` + `npm stage approve <stage-id>`) and approve with **2FA** to make it live.
6. **Example Repo & StackBlitz Sync**:
   - Once the new version is live on npm, Dependabot in `bithost-gmbh/ngx-mat-select-search-example` automatically opens an update PR verified by `Build & Playwright E2E`. Merge it to update `/master/` and StackBlitz.

### Publishing a Pre-release Tag (Optional)

To stage a release under a custom npm dist-tag such as `next`, run **Actions -> Release -> Run workflow** on `master` with `mode: publish`, `ref: <tag-or-branch>`, and `npm_tag: next`.

## Updating Contributors in `README.md`

To refresh the community Contributors table in `README.md` manually (with `gh` authenticated):

```bash
node .github/scripts/update-contributors-readme.mjs
```

Commit the change on a branch and open a PR titled `docs: update contributors list in README`.

## Angular Upgrades & Backwards Compatibility

- Angular follows an annual major release cycle after v22 (v23 targeted for June 2027).
- `.github/workflows/compat-matrix.yml` automatically builds and runs Playwright E2E against historical snapshots of `ngx-mat-select-search-example` across all supported Angular majors (**Angular 17–22**).
- See [AGENTS.md](AGENTS.md#angular-upgrades--backwards-compatibility-testing) for known `ng update` pitfalls (`peerDependencies`, `$safeNavigationMigration`, `OnPush`, `minVersion`).

## AI Agent Skill

This repository ships an Antigravity skill at [`.agents/skills/ngx-mat-select-search-maintainer/SKILL.md`](.agents/skills/ngx-mat-select-search-maintainer/SKILL.md) covering PR review, Netlify PR previews, Dependabot triage, manual contributor updates, and the staged release process.

## Dependabot & Security

- `.github/dependabot.yml` groups minor/patch updates with `versioning-strategy: increase` and a 7-day supply-chain `cooldown`.
- Both repositories enforce `default_workflow_permissions: read`, full 40-char SHA action pinning (`sha_pinning_required`), `allowed_actions: "selected"`, `zizmor` workflow auditing in CI, secret scanning + push protection, Immutable Releases & tag protection (`ngx-mat-select-search`), strict `master` branch protection (`enforce_admins`, squash-only linear history, PR + required GitHub Actions checks), zero `pull_request_target`/`issue_comment`/`workflow_run` triggers, and zero static PAT secrets.
