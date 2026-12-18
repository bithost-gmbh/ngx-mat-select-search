#!/usr/bin/env node
/**
 * Authorizes and resolves a PR preview request from either:
 *   1. `issue_comment`: a maintainer commenting `/preview` (or `/preview --with-example`)
 *      on an open PR. Verifies `admin`/`maintain`/`write` collaborator permission via
 *      GitHub API, reacts with 👀, and pins `head.sha`.
 *   2. `workflow_run`: automatic trigger after the `CI` workflow succeeds on a
 *      `pull_request` whose changed files are strictly frontend source files under
 *      `src/` (`.ts`, `.html`, `.scss`, `.css`). External fork PRs already require
 *      maintainer approval (`all_external_contributors`) before `CI` can run.
 *
 * Security:
 *   - Must ONLY run from trusted `master` scripts (never PR code).
 *   - Always pins an exact 40-char `target_sha` so downstream checkout verifies
 *     `git rev-parse HEAD == target_sha` BEFORE running `npm ci` (prevents TOCTOU).
 *   - In `workflow_run` mode, refuses PRs touching any file outside
 *     `^src/.*\.(ts|html|scss|css)$` or with >= 100 changed files.
 *
 * Environment variables:
 *   EVENT_NAME     - 'issue_comment' or 'workflow_run'
 *   GH_TOKEN       - GITHUB_TOKEN
 *   REPOSITORY     - owner/repo
 *   PR_NUMBER      - Numeric PR number (issue_comment)
 *   COMMENT_ID     - Numeric comment ID (issue_comment)
 *   COMMENT_USER   - Comment author login (issue_comment)
 *   COMMENT_BODY   - Raw comment text (issue_comment)
 *   HEAD_SHA       - 40-char commit SHA from workflow_run (workflow_run)
 *   GITHUB_OUTPUT  - Path to GitHub Actions step output file
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const eventName = process.env['EVENT_NAME'] || '';
const repo = process.env['REPOSITORY'] || '';
const outputFile = process.env['GITHUB_OUTPUT'];

if (!outputFile) {
  console.error('GITHUB_OUTPUT must be set');
  process.exit(1);
}

if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
  console.error(`Invalid REPOSITORY: '${repo}'`);
  process.exit(1);
}

const writeOutputs = (map) => {
  const lines = Object.entries(map).map(([k, v]) => `${k}=${v}`);
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`);
};

const ghApiJson = (endpoint) => {
  const raw = execFileSync(
    'gh',
    ['api', endpoint, '-H', 'Accept: application/vnd.github+json'],
    { encoding: 'utf8' }
  );
  return JSON.parse(raw);
};

if (eventName === 'issue_comment') {
  const prNumber = process.env['PR_NUMBER'] || '';
  const commentId = process.env['COMMENT_ID'] || '';
  const commentUser = process.env['COMMENT_USER'] || '';
  const commentBody = (process.env['COMMENT_BODY'] || '').trim();

  if (!/^[0-9]+$/.test(prNumber)) {
    console.error(`Invalid PR_NUMBER: '${prNumber}'`);
    process.exit(1);
  }

  const firstLine = commentBody.split(/\r?\n/, 1)[0].trim();
  const cmdMatch = firstLine.match(/^\/preview(?:\s+(--with-example|example))?$/i);
  if (!cmdMatch) {
    console.log('Comment does not match `/preview` command; ignoring.');
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  const deployExample = Boolean(cmdMatch[1]);

  if (!commentUser || commentUser.endsWith('[bot]') || !/^[A-Za-z0-9-]+$/.test(commentUser)) {
    console.log(`Ignoring /preview from non-human or invalid user '${commentUser}'.`);
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  let permission = 'none';
  try {
    permission = execFileSync(
      'gh',
      ['api', `repos/${repo}/collaborators/${commentUser}/permission`, '--jq', '.permission'],
      { encoding: 'utf8' }
    ).trim();
  } catch {
    console.log(`User '${commentUser}' is not a collaborator; ignoring /preview.`);
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  if (!['admin', 'maintain', 'write'].includes(permission)) {
    console.log(`User '${commentUser}' has insufficient permission '${permission}'; ignoring /preview.`);
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  const pr = ghApiJson(`repos/${repo}/pulls/${prNumber}`);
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
    trigger: 'comment',
    pr_number: prNumber,
    target_ref: `refs/pull/${prNumber}/head`,
    target_sha: targetSha,
    subpath,
    deploy_example: deployExample ? 'true' : 'false',
  });
  process.exit(0);
}

if (eventName === 'workflow_run') {
  const headSha = process.env['HEAD_SHA'] || '';
  if (!/^[0-9a-f]{40}$/i.test(headSha)) {
    console.error(`Invalid HEAD_SHA: '${headSha}'`);
    process.exit(1);
  }

  const prs = ghApiJson(`repos/${repo}/commits/${headSha}/pulls`);
  const matchingPr = prs.find(
    (pr) =>
      pr.state === 'open' &&
      pr.head &&
      pr.head.sha === headSha &&
      pr.base &&
      pr.base.ref === 'master'
  );

  if (!matchingPr) {
    console.log(`No open PR targeting master currently at HEAD ${headSha}; skipping auto-preview.`);
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  if (matchingPr.user && matchingPr.user.login && matchingPr.user.login.endsWith('[bot]')) {
    console.log(`Skipping auto-preview for bot PR #${matchingPr.number} (${matchingPr.user.login}).`);
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  const prNumber = String(matchingPr.number);
  const files = ghApiJson(`repos/${repo}/pulls/${prNumber}/files?per_page=100`);

  if (!Array.isArray(files) || files.length === 0 || files.length >= 100) {
    console.log(
      `PR #${prNumber} has ${Array.isArray(files) ? files.length : 0} changed files; skipping auto-preview (use /preview manually).`
    );
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  const allowedSrcFile = /^src\/[A-Za-z0-9._/-]+\.(ts|html|scss|css)$/;
  const disallowed = files
    .map((f) => String(f.filename || ''))
    .filter((name) => !allowedSrcFile.test(name) || name.includes('..'));

  if (disallowed.length > 0) {
    console.log(
      `PR #${prNumber} touches non-src files (${disallowed.slice(0, 5).join(', ')}); skipping auto-preview (comment /preview manually if needed).`
    );
    writeOutputs({ authorized: 'false' });
    process.exit(0);
  }

  const subpath = `pr-${prNumber}`;
  console.log(
    `Authorized src-only auto-preview for PR #${prNumber} @ ${headSha} (${files.length} src/ files, subpath=${subpath})`
  );

  writeOutputs({
    authorized: 'true',
    trigger: 'auto-src',
    pr_number: prNumber,
    target_ref: `refs/pull/${prNumber}/head`,
    target_sha: headSha,
    subpath,
    deploy_example: 'false',
  });
  process.exit(0);
}

console.log(`Unsupported EVENT_NAME '${eventName}'; ignoring.`);
writeOutputs({ authorized: 'false' });
