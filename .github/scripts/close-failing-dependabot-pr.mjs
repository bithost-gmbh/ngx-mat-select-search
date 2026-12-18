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
 *   - Strictly verifies `pr.user.login === 'dependabot[bot]'` before commenting/closing.
 *   - Never touches human contributor PRs.
 */
import { execFileSync } from 'node:child_process';

const repo = process.env['REPOSITORY'];
const headSha = process.env['HEAD_SHA'];
const workflowName = process.env['WORKFLOW_NAME'] || 'CI';
const runUrl = process.env['RUN_URL'] || '';

if (!repo || !headSha || !/^[0-9a-f]{40}$/i.test(headSha)) {
  console.error(`Invalid REPOSITORY ('${repo}') or HEAD_SHA ('${headSha}')`);
  process.exit(1);
}

const prsJson = execFileSync(
  'gh',
  [
    'api',
    `repos/${repo}/commits/${headSha}/pulls`,
    '-H',
    'Accept: application/vnd.github+json',
  ],
  { encoding: 'utf8' }
);

const prs = JSON.parse(prsJson);
const dependabotPrs = prs.filter(
  (pr) =>
    pr.state === 'open' &&
    pr.user &&
    pr.user.login === 'dependabot[bot]' &&
    pr.head &&
    pr.head.repo &&
    pr.head.repo.full_name === repo
);

if (dependabotPrs.length === 0) {
  console.log(`No open dependabot[bot] PRs found for commit ${headSha}. Nothing to close.`);
  process.exit(0);
}

for (const pr of dependabotPrs) {
  const comment = [
    `Auto-closing this Dependabot PR because **${workflowName}** failed${runUrl ? ` ([view run](${runUrl}))` : ''}.`,
    '',
    'Dependabot will open a fresh PR when a newer compatible version is released.',
  ].join('\n');

  console.log(`Closing failing Dependabot PR #${pr.number} (${pr.title})`);
  execFileSync(
    'gh',
    ['pr', 'close', String(pr.number), '-R', repo, '--comment', comment],
    { stdio: 'inherit' }
  );
}
