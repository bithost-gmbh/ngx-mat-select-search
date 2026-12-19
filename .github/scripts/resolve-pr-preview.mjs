#!/usr/bin/env node
/**
 * Resolves and validates a maintainer `/preview` PR comment trigger from `issue_comment`.
 *
 * Usage (comment on any open PR):
 *   /preview                        -> deploys main demo only to /pr-<N>/
 *   /preview <sha>                  -> pins preview strictly to commit prefix <sha> (7..40 hex chars)
 *   /preview --with-example         -> also deploys ngx-mat-select-search-example + live Playwright E2E
 *   /preview <sha> --with-example   -> SHA-pinned preview of both main demo and example app
 *
 * Security:
 *   - Must ONLY run from trusted `master` scripts (never PR code).
 *   - Actor authorization (`RepositoryRole` Write/Maintain/Admin only) and
 *     event restriction (`issue_comment` only) are enforced before runner
 *     startup by the repository GitHub Actions Policy (`Settings -> Actions -> Policies`),
 *     backed by YAML `author_association` checks AND an explicit GitHub API
 *     collaborator permission check (`admin` | `maintain` | `write`) here.
 *   - Reconstructs every input via copy-by-allowlist (`sanitize.mjs`) before use
 *     in `gh api` paths, logs, or `GITHUB_OUTPUT`.
 *   - Closes TOCTOU force-push races both before and after runner startup:
 *     - When `/preview <sha>` is given, asserts `pr.head.sha` starts with `<sha>`.
 *     - When no SHA is given, verifies the fork repo (`pr.head.repo.pushed_at`)
 *       and PR timeline (`head_ref_force_pushed`) had no pushes at or after
 *       `COMMENT_CREATED_AT`.
 *     - Downstream checkouts also verify `git rev-parse HEAD == target_sha`
 *       BEFORE `npm ci`.
 *   - Adds a 👀 reaction to the triggering comment as immediate feedback.
 *
 * Environment variables:
 *   GH_TOKEN           - GITHUB_TOKEN (contents: read, issues: write)
 *   REPOSITORY         - owner/repo
 *   PR_NUMBER          - Numeric PR number from github.event.issue.number
 *   COMMENT_ID         - Numeric comment ID from github.event.comment.id
 *   COMMENT_AUTHOR     - Commenter GitHub login from github.event.comment.user.login
 *   COMMENT_CREATED_AT - Comment UTC timestamp from github.event.comment.created_at
 *   COMMENT_BODY       - Raw comment text
 *   GITHUB_OUTPUT      - Path to GitHub Actions step output file
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import {
  CHAR_MAPS,
  copyAllowedChars,
  sanitizeDigits,
  sanitizeEnum,
  sanitizeFilePath,
  sanitizeGitRef,
  sanitizeGithubLogin,
  sanitizeHexSha,
  sanitizeHexShaPrefix,
  sanitizeIsoTimestamp,
  sanitizeRepoSlug,
  sanitizeSubpath,
} from './sanitize.mjs';

const rawRepo = process.env['REPOSITORY'] || '';
const rawPrNumber = process.env['PR_NUMBER'] || '';
const rawCommentId = process.env['COMMENT_ID'] || '';
const rawCommentAuthor = process.env['COMMENT_AUTHOR'] || '';
const rawCommentCreatedAt = process.env['COMMENT_CREATED_AT'] || '';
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
const commentAuthor = sanitizeGithubLogin(rawCommentAuthor, 'COMMENT_AUTHOR', { allowBot: false });
const commentCreatedAt = sanitizeIsoTimestamp(rawCommentCreatedAt, 'COMMENT_CREATED_AT');
const commentCreatedMs = Date.parse(commentCreatedAt);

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
 * Parses the first line of the comment strictly into
 * `{ matched, deployExample, requestedSha }` without interpolating raw comment text.
 */
const parsePreviewCommand = (body) => {
  if (typeof body !== 'string' || body.includes('\0')) {
    return { matched: false, deployExample: false, requestedSha: '' };
  }
  const trimmed = body.trim();
  const nlIndex = trimmed.search(/[\r\n]/);
  const firstLine = (nlIndex === -1 ? trimmed : trimmed.slice(0, nlIndex)).trim();
  if (firstLine.length === 0 || firstLine.length > 128) {
    return { matched: false, deployExample: false, requestedSha: '' };
  }
  const tokens = firstLine.split(/[ \t]+/);
  if (tokens.length < 1 || tokens.length > 3) {
    return { matched: false, deployExample: false, requestedSha: '' };
  }
  if (tokens[0].toLowerCase() !== '/preview') {
    return { matched: false, deployExample: false, requestedSha: '' };
  }

  let deployExample = false;
  let requestedSha = '';
  for (let i = 1; i < tokens.length; i++) {
    const arg = tokens[i];
    const lower = arg.toLowerCase();
    if (lower === '--with-example' || lower === 'example') {
      if (deployExample) {
        return { matched: false, deployExample: false, requestedSha: '' };
      }
      deployExample = true;
      continue;
    }
    if (!requestedSha) {
      try {
        requestedSha = sanitizeHexShaPrefix(arg, 'requested_sha', { minLen: 7, maxLen: 40 });
        continue;
      } catch {
        return { matched: false, deployExample: false, requestedSha: '' };
      }
    }
    return { matched: false, deployExample: false, requestedSha: '' };
  }
  return { matched: true, deployExample, requestedSha };
};

const cmd = parsePreviewCommand(rawCommentBody);
if (!cmd.matched) {
  console.log('Comment does not match `/preview` command; ignoring.');
  writeOutputs({ authorized: 'false' });
  process.exit(0);
}

// Defense-in-depth permission check (matches GitHub Actions Policy Write/Maintain/Admin)
const permRaw = execFileSync(
  'gh',
  [
    'api',
    '-H',
    'Accept: application/vnd.github+json',
    '--',
    `repos/${repo}/collaborators/${commentAuthor}/permission`,
  ],
  { encoding: 'utf8' }
);
const permJson = JSON.parse(permRaw);
const actorPermission = sanitizeEnum(
  permJson && typeof permJson.permission === 'string' ? permJson.permission : '',
  'actor.permission',
  ['admin', 'maintain', 'write', 'triage', 'read', 'none']
);
if (actorPermission !== 'admin' && actorPermission !== 'maintain' && actorPermission !== 'write') {
  console.error(
    `::error::Refusing /preview from '${commentAuthor}': repository permission '${actorPermission}' is insufficient (requires write, maintain, or admin).`
  );
  writeOutputs({ authorized: 'false' });
  process.exit(1);
}

const deployExample = cmd.deployExample;
const requestedSha = cmd.requestedSha;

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

if (requestedSha) {
  if (!targetSha.startsWith(requestedSha)) {
    console.error(
      `::error::PR #${prNumber} head SHA (${targetSha}) does not match requested prefix (${requestedSha}). Inspect the latest diff and re-comment '/preview ${targetSha.slice(0, 7)}'.`
    );
    writeOutputs({ authorized: 'false' });
    process.exit(1);
  }
} else {
  // Automatic TOCTOU guard when no explicit SHA prefix was pinned in the comment:
  // 1) For external fork PRs, reject if the fork repo was pushed at/after comment time
  //    (or if the fork repository was deleted).
  const headRepo = pr.head && pr.head.repo ? pr.head.repo : null;
  if (!headRepo) {
    console.error(
      `::error::PR #${prNumber} head repository is unavailable; pin the reviewed commit explicitly with '/preview ${targetSha.slice(0, 7)}'.`
    );
    writeOutputs({ authorized: 'false' });
    process.exit(1);
  }
  const headRepoSlug = sanitizeRepoSlug(String(headRepo.full_name || ''), 'pr.head.repo.full_name');
  if (headRepoSlug !== repo) {
    const pushedAt = sanitizeIsoTimestamp(
      String(headRepo.pushed_at || ''),
      'pr.head.repo.pushed_at'
    );
    if (Date.parse(pushedAt) >= commentCreatedMs) {
      console.error(
        `::error::Fork repository was pushed at/after the /preview comment (${pushedAt} >= ${commentCreatedAt}). Inspect the latest diff and re-comment '/preview ${targetSha.slice(0, 7)}'.`
      );
      writeOutputs({ authorized: 'false' });
      process.exit(1);
    }
  }

  // 2) Reject if any force-push occurred on the PR at or after the comment timestamp.
  const timelineRaw = execFileSync(
    'gh',
    [
      'api',
      '--paginate',
      '--slurp',
      '-H',
      'Accept: application/vnd.github+json',
      '--',
      `repos/${repo}/issues/${prNumber}/timeline?per_page=100`,
    ],
    { encoding: 'utf8' }
  );
  const timelinePages = JSON.parse(timelineRaw);
  const timelineEvents = Array.isArray(timelinePages) ? timelinePages.flat() : [];
  for (const ev of timelineEvents) {
    if (ev && ev.event === 'head_ref_force_pushed' && typeof ev.created_at === 'string') {
      const evTs = sanitizeIsoTimestamp(ev.created_at, 'timeline.created_at');
      if (Date.parse(evTs) >= commentCreatedMs) {
        console.error(
          `::error::Detected force-push on PR #${prNumber} at/after the /preview comment (${evTs} >= ${commentCreatedAt}). Inspect the latest diff and re-comment '/preview ${targetSha.slice(0, 7)}'.`
        );
        writeOutputs({ authorized: 'false' });
        process.exit(1);
      }
    }
  }
}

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
  `Resolved /preview for PR #${prNumber} @ ${targetSha} (subpath=${subpath}, deploy_example=${deployExample}, sha_pinned=${Boolean(requestedSha)})`
);

writeOutputs({
  authorized: 'true',
  pr_number: prNumber,
  target_ref: targetRef,
  target_sha: targetSha,
  subpath,
  deploy_example: deployExample ? 'true' : 'false',
});
