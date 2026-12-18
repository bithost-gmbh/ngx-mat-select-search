#!/usr/bin/env node
/**
 * Authorizes and resolves a `/preview` PR comment trigger from `issue_comment`.
 *
 * Security:
 *   - Must ONLY run from trusted `master` scripts (never PR code).
 *   - Strictly verifies the commenter is a human maintainer with `admin`,
 *     `maintain`, or `write` permission on the repository via GitHub API.
 *   - Captures the PR's exact `head.sha` at authorization time so downstream
 *     checkout steps can verify HEAD == target_sha (prevents TOCTOU force-push).
 *   - Adds a 👀 reaction to the triggering comment as immediate feedback.
 *
 * Environment variables:
 *   GH_TOKEN       - GITHUB_TOKEN (contents: read, issues: write)
 *   REPOSITORY     - owner/repo
 *   PR_NUMBER      - Numeric PR number from github.event.issue.number
 *   COMMENT_ID     - Numeric comment ID from github.event.comment.id
 *   COMMENT_USER   - Login of comment author
 *   COMMENT_BODY   - Raw comment text
 *   GITHUB_OUTPUT  - Path to GitHub Actions step output file
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const repo = process.env['REPOSITORY'] || '';
const prNumber = process.env['PR_NUMBER'] || '';
const commentId = process.env['COMMENT_ID'] || '';
const commentUser = process.env['COMMENT_USER'] || '';
const commentBody = (process.env['COMMENT_BODY'] || '').trim();
const outputFile = process.env['GITHUB_OUTPUT'];

if (!outputFile) {
  console.error('GITHUB_OUTPUT must be set');
  process.exit(1);
}

const writeOutputs = (map) => {
  const lines = Object.entries(map).map(([k, v]) => `${k}=${v}`);
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`);
};

if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) || !/^[0-9]+$/.test(prNumber)) {
  console.error(`Invalid REPOSITORY ('${repo}') or PR_NUMBER ('${prNumber}')`);
  process.exit(1);
}

// Match `/preview` (main demo only) or `/preview --with-example` / `/preview example`
const firstLine = commentBody.split(/\r?\n/, 1)[0].trim();
const cmdMatch = firstLine.match(/^\/preview(?:\s+(--with-example|example))?$/i);
if (!cmdMatch) {
  console.log('Comment does not match `/preview` command; ignoring.');
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

const deployExample = Boolean(cmdMatch[1]);

// Reject bots and check collaborator permission strictly via GitHub API
if (!commentUser || commentUser.endsWith('[bot]') || !/^[A-Za-z0-9-]+$/.test(commentUser)) {
  console.log(`Ignoring /preview from non-human or invalid user '${commentUser}'.`);
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

let permission = 'none';
try {
  const permRaw = execFileSync(
    'gh',
    ['api', `repos/${repo}/collaborators/${commentUser}/permission`, '--jq', '.permission'],
    { encoding: 'utf8' }
  ).trim();
  permission = permRaw;
} catch (err) {
  console.log(`User '${commentUser}' is not a collaborator; ignoring /preview.`);
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

if (!['admin', 'maintain', 'write'].includes(permission)) {
  console.log(`User '${commentUser}' has insufficient permission '${permission}'; ignoring /preview.`);
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

// Fetch PR metadata and pin to exact head SHA at review/comment time
const prRaw = execFileSync(
  'gh',
  ['api', `repos/${repo}/pulls/${prNumber}`],
  { encoding: 'utf8' }
);
const pr = JSON.parse(prRaw);

if (pr.state !== 'open') {
  console.log(`PR #${prNumber} is not open (state=${pr.state}); ignoring /preview.`);
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

const targetSha = pr.head && pr.head.sha ? String(pr.head.sha) : '';
if (!/^[0-9a-f]{40}$/i.test(targetSha)) {
  console.error(`Invalid PR head SHA: '${targetSha}'`);
  process.exit(1);
}

// Best-effort 👀 reaction so the maintainer sees the preview has started
if (/^[0-9]+$/.test(commentId)) {
  try {
    execFileSync(
      'gh',
      [
        'api',
        '-X',
        'POST',
        `repos/${repo}/issues/comments/${commentId}/reactions`,
        '-f',
        'content=eyes',
      ],
      { stdio: 'ignore' }
    );
  } catch {
    // Non-fatal
  }
}

const subpath = `pr-${prNumber}`;
console.log(
  `Authorized /preview by ${commentUser} (${permission}) for PR #${prNumber} @ ${targetSha} (subpath=${subpath}, deploy_example=${deployExample})`
);

writeOutputs({
  authorized: 'true',
  pr_number: prNumber,
  target_ref: `refs/pull/${prNumber}/head`,
  target_sha: targetSha,
  subpath,
  deploy_example: deployExample ? 'true' : 'false',
});
