#!/usr/bin/env node
/**
 * Posts a pre-release verification summary comment onto the active release-please PR.
 */
import { execFileSync } from 'node:child_process';
import { bool, digits, httpsUrl, repoSlug, semver } from './validate.mjs';

const repo = repoSlug(process.env['GITHUB_REPOSITORY'] || '', 'GITHUB_REPOSITORY');
const prNumber = digits(process.env['PR_NUMBER'] || '', 'PR_NUMBER', { maxLen: 10, positive: true });
const version = semver(process.env['VERSION'] || '', 'VERSION', { allowBuild: false });
const onlineDeployed = bool(process.env['ONLINE_DEPLOYED'] || 'false', 'ONLINE_DEPLOYED');

let body;
if (onlineDeployed === 'true') {
  const previewUrl = httpsUrl(process.env['PREVIEW_URL'] || '', 'PREVIEW_URL', {
    allowedHosts: ['bithost-gmbh.github.io'],
  });
  const runUrl = httpsUrl(process.env['RUN_URL'] || '', 'RUN_URL', {
    allowedHosts: ['github.com'],
  });
  body = [
    `### Pre-release Verification Passed for \`ngx-mat-select-search@${version}\``,
    '',
    `- **Example App Preview**: ${previewUrl}`,
    `- **Example Repo E2E Run**: ${runUrl}`,
    '- **Status**: Unit tests, lint, tarball build, online preview deployment, and Playwright E2E all passed.',
    '',
    'Once you have verified the preview, merge this PR to create the GitHub Release and trigger the approval-gated npm staged publish (requires 2FA approval on npmjs.com).',
  ].join('\n');
} else {
  body = [
    `### Pre-release Verification Passed for \`ngx-mat-select-search@${version}\` (Local E2E)`,
    '',
    '- **Status**: Unit tests, lint, tarball build, and local Playwright E2E against `ngx-mat-select-search-example` passed.',
    '- **Note**: Configure the `EXAMPLE_REPO_TOKEN` secret to also deploy an online GitHub Pages preview in `ngx-mat-select-search-example` automatically.',
  ].join('\n');
}

execFileSync('gh', ['pr', 'comment', '-R', repo, '--body', body, '--', prNumber], { stdio: 'inherit' });
