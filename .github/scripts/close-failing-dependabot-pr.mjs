#!/usr/bin/env node
/**
 * Automatically closes open Pull Requests authored strictly by `dependabot[bot]`
 * when a required CI or Compatibility Matrix workflow run fails.
 *
 * Environment variables:
 *   GH_TOKEN       - GITHUB_TOKEN with `pull-requests: write`
 *   REPOSITORY     - owner/repo (e.g. bithost-gmbh/ngx-mat-select-search)
 *   HEAD_SHA       - Commit SHA of the failed workflow_run
 *   WORKFLOW_NAME  - Name of the workflow that failed
 *   RUN_URL        - HTML URL of the failed workflow run
 *
 * Security:
 *   - Runs ONLY from trusted `master` scripts via `workflow_run` (never checks out PR code).
 *   - Reconstructs all inputs via copy-by-allowlist (`sanitize.mjs`) before use.
 *   - Strictly verifies `pr.user.login === 'dependabot[bot]'` before commenting/closing.
 *   - Never touches human contributor PRs.
 */
import { execFileSync } from 'node:child_process';
import {
  sanitizeDigits,
  sanitizeGithubLogin,
  sanitizeHexSha,
  sanitizeHttpsUrl,
  sanitizePlainText,
  sanitizeRepoSlug,
} from './sanitize.mjs';

const repo = sanitizeRepoSlug(process.env['REPOSITORY'] || '', 'REPOSITORY');
const headSha = sanitizeHexSha(process.env['HEAD_SHA'] || '', 'HEAD_SHA');
const workflowName = sanitizePlainText(process.env['WORKFLOW_NAME'] || 'CI', 'WORKFLOW_NAME', {
  minLen: 1,
  maxLen: 100,
});

const rawRunUrl = process.env['RUN_URL'] || '';
let runUrl = '';
if (rawRunUrl) {
  runUrl = sanitizeHttpsUrl(rawRunUrl, 'RUN_URL', { allowedHosts: ['github.com'] });
  const expectedPrefix = `https://github.com/${repo}/actions/runs/`;
  if (!runUrl.startsWith(expectedPrefix)) {
    throw new Error('Invalid RUN_URL: must point to a GitHub Actions run in this repository');
  }
}

const prsJson = execFileSync(
  'gh',
  [
    'api',
    '-H',
    'Accept: application/vnd.github+json',
    '--',
    `repos/${repo}/commits/${headSha}/pulls`,
  ],
  { encoding: 'utf8' }
);

const prs = JSON.parse(prsJson);
if (!Array.isArray(prs)) {
  throw new Error('Unexpected response from GitHub commits/pulls API');
}

const dependabotPrNumbers = [];
for (const pr of prs) {
  if (!pr || pr.state !== 'open' || !pr.user || !pr.head || !pr.head.repo) {
    continue;
  }
  let cleanLogin = '';
  try {
    cleanLogin = sanitizeGithubLogin(pr.user.login, 'pr.user.login', { allowBot: true });
  } catch {
    continue;
  }
  let cleanHeadRepo = '';
  try {
    cleanHeadRepo = sanitizeRepoSlug(pr.head.repo.full_name, 'pr.head.repo.full_name');
  } catch {
    continue;
  }
  if (cleanLogin !== 'dependabot[bot]' || cleanHeadRepo !== repo) {
    continue;
  }
  if (typeof pr.number !== 'number' || !Number.isInteger(pr.number) || pr.number <= 0) {
    continue;
  }
  const cleanPrNumber = sanitizeDigits(String(pr.number), 'pr.number', {
    minLen: 1,
    maxLen: 10,
    positive: true,
  });
  dependabotPrNumbers.push(cleanPrNumber);
}

if (dependabotPrNumbers.length === 0) {
  console.log(`No open dependabot[bot] PRs found for commit ${headSha}. Nothing to close.`);
  process.exit(0);
}

for (const prNumber of dependabotPrNumbers) {
  const comment = [
    `Auto-closing this Dependabot PR because **${workflowName}** failed${runUrl ? ` ([view run](${runUrl}))` : ''}.`,
    '',
    'Dependabot will open a fresh PR when a newer compatible version is released.',
  ].join('\n');

  console.log(`Closing failing Dependabot PR #${prNumber}`);
  execFileSync(
    'gh',
    ['pr', 'close', '-R', repo, '--comment', comment, '--', prNumber],
    { stdio: 'inherit' }
  );
}
