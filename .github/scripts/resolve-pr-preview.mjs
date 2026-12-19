#!/usr/bin/env node
/**
 * Resolves and validates a maintainer `/preview` PR comment trigger from `issue_comment`.
 *
 * Usage (comment on any open PR):
 *   /preview                 -> deploys main demo only to /pr-<N>/
 *   /preview --with-example  -> also deploys ngx-mat-select-search-example + live Playwright E2E
 *
 * Security:
 *   - Must ONLY run from trusted `master` scripts (never PR code).
 *   - Actor authorization (`RepositoryRole` Write/Maintain/Admin only) and
 *     event restriction (`issue_comment` only) are enforced before runner
 *     startup by the repository GitHub Actions Policy (`Settings -> Actions -> Policies`),
 *     with `user.type == 'User'` and `author_association` defense-in-depth in
 *     `.github/workflows/pr-preview.yml`.
 *   - Reconstructs every input via copy-by-allowlist (`sanitize.mjs`) before use
 *     in `gh api` paths, logs, or `GITHUB_OUTPUT`.
 *   - Pins the PR's exact 40-char `head.sha` at comment time so downstream
 *     checkout verifies `git rev-parse HEAD == target_sha` BEFORE `npm ci`
 *     (prevents TOCTOU force-push attacks).
 *   - Adds a 👀 reaction to the triggering comment as immediate feedback.
 *
 * Environment variables:
 *   GH_TOKEN       - GITHUB_TOKEN (contents: read, issues: write)
 *   REPOSITORY     - owner/repo
 *   PR_NUMBER      - Numeric PR number from github.event.issue.number
 *   COMMENT_ID     - Numeric comment ID from github.event.comment.id
 *   COMMENT_BODY   - Raw comment text
 *   GITHUB_OUTPUT  - Path to GitHub Actions step output file
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import {
  CHAR_MAPS,
  copyAllowedChars,
  sanitizeDigits,
  sanitizeFilePath,
  sanitizeGitRef,
  sanitizeHexSha,
  sanitizeRepoSlug,
  sanitizeSubpath,
} from './sanitize.mjs';

const rawRepo = process.env['REPOSITORY'] || '';
const rawPrNumber = process.env['PR_NUMBER'] || '';
const rawCommentId = process.env['COMMENT_ID'] || '';
const rawCommentBody = process.env['COMMENT_BODY'] || '';
const rawOutputFile = process.env['GITHUB_OUTPUT'] || '';

const outputFile = sanitizeFilePath(rawOutputFile, 'GITHUB_OUTPUT');
const repo = sanitizeRepoSlug(rawRepo, 'REPOSITORY');
const prNumber = sanitizeDigits(rawPrNumber, 'PR_NUMBER', {
  minLen: 1,
  maxLen: 10,
  positive: true,
});
const commentId = rawCommentId
  ? sanitizeDigits(rawCommentId, 'COMMENT_ID', { minLen: 1, maxLen: 20, positive: true })
  : '';

const OUTPUT_KEY_MAP = CHAR_MAPS.SUBPATH_LOWER;
const writeOutputs = (map) => {
  const lines = Object.entries(map).map(([k, v]) => {
    const cleanKey = copyAllowedChars(k, OUTPUT_KEY_MAP, { name: 'output_key', maxLen: 64 });
    const val = String(v);
    if (val.includes('\0') || val.includes('\r') || val.includes('\n')) {
      throw new Error(`Invalid output value for '${cleanKey}': contains control characters`);
    }
    return `${cleanKey}=${val}`;
  });
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`);
};

/**
 * Parses the first line of the comment strictly into `{ matched, deployExample }`
 * without interpolating untrusted comment text.
 */
const parsePreviewCommand = (body) => {
  if (typeof body !== 'string' || body.includes('\0')) {
    return { matched: false, deployExample: false };
  }
  const trimmed = body.trim();
  const nlIndex = trimmed.search(/[\r\n]/);
  const firstLine = (nlIndex === -1 ? trimmed : trimmed.slice(0, nlIndex)).trim();
  if (firstLine.length === 0 || firstLine.length > 64) {
    return { matched: false, deployExample: false };
  }
  const tokens = firstLine.split(/[ \t]+/);
  if (tokens.length < 1 || tokens.length > 2) {
    return { matched: false, deployExample: false };
  }
  if (tokens[0].toLowerCase() !== '/preview') {
    return { matched: false, deployExample: false };
  }
  if (tokens.length === 1) {
    return { matched: true, deployExample: false };
  }
  const arg = tokens[1].toLowerCase();
  if (arg === '--with-example' || arg === 'example') {
    return { matched: true, deployExample: true };
  }
  return { matched: false, deployExample: false };
};

const cmd = parsePreviewCommand(rawCommentBody);
if (!cmd.matched) {
  console.log('Comment does not match `/preview` command; ignoring.');
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

const deployExample = cmd.deployExample;

const prRaw = execFileSync(
  'gh',
  ['api', '-H', 'Accept: application/vnd.github+json', '--', `repos/${repo}/pulls/${prNumber}`],
  { encoding: 'utf8' }
);
const pr = JSON.parse(prRaw);

if (pr.state !== 'open') {
  console.log(`PR #${prNumber} is not open; ignoring /preview.`);
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

const targetSha = sanitizeHexSha(pr.head && pr.head.sha ? String(pr.head.sha) : '', 'pr.head.sha');

if (commentId) {
  try {
    execFileSync(
      'gh',
      [
        'api',
        '-X',
        'POST',
        '-f',
        'content=eyes',
        '--',
        `repos/${repo}/issues/comments/${commentId}/reactions`,
      ],
      { stdio: 'ignore' }
    );
  } catch {
    // Non-fatal
  }
}

const targetRef = sanitizeGitRef(`refs/pull/${prNumber}/head`, 'target_ref');
const subpath = sanitizeSubpath(`pr-${prNumber}`, 'subpath', { lowercaseOnly: true });

console.log(
  `Resolved /preview for PR #${prNumber} @ ${targetSha} (subpath=${subpath}, deploy_example=${deployExample})`
);

writeOutputs({
  authorized: 'true',
  pr_number: prNumber,
  target_ref: targetRef,
  target_sha: targetSha,
  subpath,
  deploy_example: deployExample ? 'true' : 'false',
});
