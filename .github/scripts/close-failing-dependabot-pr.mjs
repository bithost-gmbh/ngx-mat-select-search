#!/usr/bin/env node
/**
 * Automatically closes open Pull Requests authored strictly by `dependabot[bot]`
 * when a required CI or Compatibility Matrix workflow run fails.
 *
 * Security:
 *   - Runs ONLY from trusted `master` scripts via `workflow_run` (never checks out PR code).
 *   - Validates all inputs via `validate.mjs`.
 *   - Strictly verifies `pr.user.login === 'dependabot[bot]'` and `pr.head.repo.full_name === repo`.
 */
import { execFileSync } from 'node:child_process';
import { digits, githubLogin, hexSha, httpsUrl, plainText, repoSlug } from './validate.mjs';

const repo = repoSlug(process.env['REPOSITORY'] || '', 'REPOSITORY');
const headSha = hexSha(process.env['HEAD_SHA'] || '', 'HEAD_SHA');
const workflowName = plainText(process.env['WORKFLOW_NAME'] || 'CI', 'WORKFLOW_NAME', { maxLen: 100 });

let runUrl = '';
if (process.env['RUN_URL']) {
  runUrl = httpsUrl(process.env['RUN_URL'], 'RUN_URL', { allowedHosts: ['github.com'] });
  if (!runUrl.startsWith(`https://github.com/${repo}/actions/runs/`)) {
    throw new Error('Invalid RUN_URL: must point to a GitHub Actions run in this repository');
  }
}

const prs = JSON.parse(
  execFileSync(
    'gh',
    ['api', '-H', 'Accept: application/vnd.github+json', '--', `repos/${repo}/commits/${headSha}/pulls`],
    { encoding: 'utf8' }
  )
);
if (!Array.isArray(prs)) throw new Error('Unexpected response from GitHub commits/pulls API');

const dependabotPrNumbers = [];
for (const pr of prs) {
  if (!pr || pr.state !== 'open' || !pr.user || !pr.head?.repo) continue;
  let cleanLogin = '';
  let cleanHeadRepo = '';
  try {
    cleanLogin = githubLogin(pr.user.login, 'pr.user.login', { allowBot: true });
    cleanHeadRepo = repoSlug(pr.head.repo.full_name, 'pr.head.repo.full_name');
  } catch {
    continue;
  }
  if (cleanLogin !== 'dependabot[bot]' || cleanHeadRepo !== repo) continue;
  if (typeof pr.number !== 'number' || !Number.isInteger(pr.number) || pr.number <= 0) continue;
  dependabotPrNumbers.push(digits(String(pr.number), 'pr.number', { maxLen: 10, positive: true }));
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
  execFileSync('gh', ['pr', 'close', '-R', repo, '--comment', comment, '--', prNumber], { stdio: 'inherit' });
}
