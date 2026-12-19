#!/usr/bin/env node
/**
 * Posts a pre-release verification summary comment onto the active release-please PR.
 */
import { execFileSync } from 'node:child_process';
import { digits, repoSlug, semver } from './validate.mjs';

const repo = repoSlug(process.env['GITHUB_REPOSITORY'] || '', 'GITHUB_REPOSITORY');
const prNumber = digits(process.env['PR_NUMBER'] || '', 'PR_NUMBER', { maxLen: 10, positive: true });
const version = semver(process.env['VERSION'] || '', 'VERSION', { allowBuild: false });

const body = [
  `### Pre-release Verification Passed for \`ngx-mat-select-search@${version}\``,
  '',
  '- **Status**: Lint, Karma unit tests, tarball safety verification, and Playwright E2E against `ngx-mat-select-search-example` all passed.',
  '- **Live preview**: Inspect the Netlify Deploy Preview check on this PR to visually verify the demo before merging.',
  '',
  'Once verified, squash-merge this PR to create the GitHub Release and trigger the approval-gated npm staged publish (requires 2FA approval on npmjs.com).',
].join('\n');

execFileSync('gh', ['pr', 'comment', '-R', repo, '--body', body, '--', prNumber], { stdio: 'inherit' });
