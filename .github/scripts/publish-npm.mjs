#!/usr/bin/env node
/**
 * Stages a pre-verified ngx-mat-select-search `.tgz` tarball on npm using
 * stage-only OIDC Trusted Publishing (`npm stage publish --provenance`, zero
 * static `NPM_TOKEN`). The version stays non-public until approved with 2FA
 * on npmjs.com or via `npm stage approve`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { filePath, findTarball, npmTag, semver } from './validate.mjs';
import { verifyTarball } from './verify-tarball-safe.mjs';

const packageDir = filePath(process.env['PACKAGE_DIR'] || '', 'PACKAGE_DIR');
const tag = npmTag(process.env['NPM_TAG'] || 'latest', 'NPM_TAG');
const expectedVersion = process.env['EXPECTED_VERSION']
  ? semver(process.env['EXPECTED_VERSION'], 'EXPECTED_VERSION', { allowBuild: false })
  : '';
const summaryFile = process.env['GITHUB_STEP_SUMMARY']
  ? filePath(process.env['GITHUB_STEP_SUMMARY'], 'GITHUB_STEP_SUMMARY')
  : '';

// Assert npm >= 11.15.0 (minimum CLI version for `npm stage publish` + OIDC)
const npmVersion = semver(execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim(), 'npm --version');
console.log(`npm CLI version: ${npmVersion}`);
const [major, minor] = npmVersion.split('-', 1)[0].split('+', 1)[0].split('.').map(Number);
if (!Number.isInteger(major) || !Number.isInteger(minor) || major < 11 || (major === 11 && minor < 15)) {
  console.error(`npm >= 11.15.0 is required for staged OIDC Trusted Publishing (found ${npmVersion})`);
  process.exit(1);
}

const tgz = findTarball(packageDir, 'PACKAGE_DIR');
const pkgVersion = verifyTarball(tgz, expectedVersion);

console.log(`Staging ngx-mat-select-search@${pkgVersion} (${tgz}) with dist-tag '${tag}'`);
execFileSync('npm', ['stage', 'publish', '--tag', tag, '--provenance', '--access', 'public', '--', tgz], {
  stdio: 'inherit',
});

if (summaryFile) {
  const summary = [
    `### Staged on npm: \`ngx-mat-select-search@${pkgVersion}\` (tag: \`${tag}\`)`,
    '',
    'This version is now in the npm staging queue and is **not publicly installable yet**.',
    '',
    '1. Open your **Staged Packages** tab on [npmjs.com](https://www.npmjs.com/) (or run `npm stage list ngx-mat-select-search` + `npm stage approve <stage-id>`) and approve with **2FA**.',
    `2. Once live on npm, optionally trigger **Release -> \`mode: sync-example\`** (or [\`sync-package.yml\`](https://github.com/bithost-gmbh/ngx-mat-select-search-example/actions/workflows/sync-package.yml) with \`version=${pkgVersion}\`) to open a PR updating StackBlitz.`,
    '',
  ].join('\n');
  fs.appendFileSync(summaryFile, summary);
}
