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
 *     event restriction (`issue_comment` only) are enforced pre-runner by the
 *     repository GitHub Actions Policy, backed by YAML `author_association`
 *     AND an explicit GitHub API collaborator permission check here.
 *   - Validates all inputs via `validate.mjs` before use in API paths or outputs.
 *   - Closes TOCTOU force-push races via explicit `/preview <sha>` prefix match
 *     or fork `pushed_at` + PR timeline `head_ref_force_pushed` timestamp guards.
 */
import { execFileSync } from 'node:child_process';
import {
  digits,
  enumValue,
  gitRef,
  githubLogin,
  hexSha,
  hexShaPrefix,
  isoTimestamp,
  repoSlug,
  subpath,
  writeOutputs,
} from './validate.mjs';

const repo = repoSlug(process.env['REPOSITORY'] || '', 'REPOSITORY');
const prNumber = digits(process.env['PR_NUMBER'] || '', 'PR_NUMBER', { maxLen: 10, positive: true });
const commentId = process.env['COMMENT_ID']
  ? digits(process.env['COMMENT_ID'], 'COMMENT_ID', { maxLen: 20, positive: true })
  : '';
const commentAuthor = githubLogin(process.env['COMMENT_AUTHOR'] || '', 'COMMENT_AUTHOR', { allowBot: false });
const commentCreatedAt = isoTimestamp(process.env['COMMENT_CREATED_AT'] || '', 'COMMENT_CREATED_AT');
const commentCreatedMs = Date.parse(commentCreatedAt);
const rawCommentBody = process.env['COMMENT_BODY'] || '';

const emit = (map) => writeOutputs(map, { required: true });

const ghApiJson = (endpoint, extraArgs = []) =>
  JSON.parse(
    execFileSync(
      'gh',
      ['api', ...extraArgs, '-H', 'Accept: application/vnd.github+json', '--', endpoint],
      { encoding: 'utf8' }
    )
  );

const parsePreviewCommand = (body) => {
  if (typeof body !== 'string' || body.includes('\0')) return { matched: false };
  const firstLine = body.trim().split(/[\r\n]/, 1)[0].trim();
  if (!firstLine || firstLine.length > 128) return { matched: false };
  const tokens = firstLine.split(/[ \t]+/);
  if (tokens.length < 1 || tokens.length > 3 || tokens[0].toLowerCase() !== '/preview') {
    return { matched: false };
  }

  let deployExample = false;
  let requestedSha = '';
  for (const arg of tokens.slice(1)) {
    const lower = arg.toLowerCase();
    if (lower === '--with-example' || lower === 'example') {
      if (deployExample) return { matched: false };
      deployExample = true;
    } else if (!requestedSha) {
      try {
        requestedSha = hexShaPrefix(arg, 'requested_sha', { minLen: 7, maxLen: 40 });
      } catch {
        return { matched: false };
      }
    } else {
      return { matched: false };
    }
  }
  return { matched: true, deployExample, requestedSha };
};

const cmd = parsePreviewCommand(rawCommentBody);
if (!cmd.matched) {
  console.log('Comment does not match `/preview` command; ignoring.');
  emit({ authorized: 'false' });
  process.exit(0);
}

// Defense-in-depth permission check (matches GitHub Actions Policy Write/Maintain/Admin)
const permJson = ghApiJson(`repos/${repo}/collaborators/${commentAuthor}/permission`);
const actorPermission = enumValue(
  typeof permJson?.permission === 'string' ? permJson.permission : '',
  'actor.permission',
  ['admin', 'maintain', 'write', 'triage', 'read', 'none']
);
if (actorPermission !== 'admin' && actorPermission !== 'maintain' && actorPermission !== 'write') {
  console.error(
    `::error::Refusing /preview from '${commentAuthor}': repository permission '${actorPermission}' is insufficient (requires write, maintain, or admin).`
  );
  emit({ authorized: 'false' });
  process.exit(1);
}

const pr = ghApiJson(`repos/${repo}/pulls/${prNumber}`);
if (pr.state !== 'open') {
  console.log(`PR #${prNumber} is not open; ignoring /preview.`);
  emit({ authorized: 'false' });
  process.exit(0);
}

const targetSha = hexSha(pr.head?.sha ? String(pr.head.sha) : '', 'pr.head.sha');

if (cmd.requestedSha) {
  if (!targetSha.startsWith(cmd.requestedSha)) {
    console.error(
      `::error::PR #${prNumber} head SHA (${targetSha}) does not match requested prefix (${cmd.requestedSha}). Inspect the latest diff and re-comment '/preview ${targetSha.slice(0, 7)}'.`
    );
    emit({ authorized: 'false' });
    process.exit(1);
  }
} else {
  // Automatic TOCTOU guard when no explicit SHA prefix was pinned in the comment
  const headRepo = pr.head?.repo || null;
  if (!headRepo) {
    console.error(
      `::error::PR #${prNumber} head repository is unavailable; pin the reviewed commit explicitly with '/preview ${targetSha.slice(0, 7)}'.`
    );
    emit({ authorized: 'false' });
    process.exit(1);
  }
  const headRepoSlug = repoSlug(String(headRepo.full_name || ''), 'pr.head.repo.full_name');
  if (headRepoSlug !== repo) {
    const pushedAt = isoTimestamp(String(headRepo.pushed_at || ''), 'pr.head.repo.pushed_at');
    if (Date.parse(pushedAt) >= commentCreatedMs) {
      console.error(
        `::error::Fork repository was pushed at/after the /preview comment (${pushedAt} >= ${commentCreatedAt}). Inspect the latest diff and re-comment '/preview ${targetSha.slice(0, 7)}'.`
      );
      emit({ authorized: 'false' });
      process.exit(1);
    }
  }

  const timelinePages = ghApiJson(`repos/${repo}/issues/${prNumber}/timeline?per_page=100`, [
    '--paginate',
    '--slurp',
  ]);
  const timelineEvents = Array.isArray(timelinePages) ? timelinePages.flat() : [];
  for (const ev of timelineEvents) {
    if (ev?.event === 'head_ref_force_pushed' && typeof ev.created_at === 'string') {
      const evTs = isoTimestamp(ev.created_at, 'timeline.created_at');
      if (Date.parse(evTs) >= commentCreatedMs) {
        console.error(
          `::error::Detected force-push on PR #${prNumber} at/after the /preview comment (${evTs} >= ${commentCreatedAt}). Inspect the latest diff and re-comment '/preview ${targetSha.slice(0, 7)}'.`
        );
        emit({ authorized: 'false' });
        process.exit(1);
      }
    }
  }
}

if (commentId) {
  try {
    execFileSync(
      'gh',
      ['api', '-X', 'POST', '-f', 'content=eyes', '--', `repos/${repo}/issues/comments/${commentId}/reactions`],
      { stdio: 'ignore' }
    );
  } catch {
    // Non-fatal
  }
}

const targetRef = gitRef(`refs/pull/${prNumber}/head`, 'target_ref');
const sub = subpath(`pr-${prNumber}`, 'subpath', { lowercaseOnly: true });

console.log(
  `Resolved /preview for PR #${prNumber} @ ${targetSha} (subpath=${sub}, deploy_example=${cmd.deployExample}, sha_pinned=${Boolean(cmd.requestedSha)})`
);

emit({
  authorized: 'true',
  pr_number: prNumber,
  target_ref: targetRef,
  target_sha: targetSha,
  subpath: sub,
  deploy_example: cmd.deployExample ? 'true' : 'false',
});
