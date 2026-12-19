#!/usr/bin/env node
/**
 * Posts (or updates in-place) a clickable live preview link comment directly
 * onto a pull request after a `/preview` deployment finishes.
 */
import { execFileSync } from 'node:child_process';
import { digits, hexSha, httpsUrl, repoSlug } from './validate.mjs';

const repo = repoSlug(process.env['GITHUB_REPOSITORY'] || '', 'GITHUB_REPOSITORY');
const prNumber = digits(process.env['PR_NUMBER'] || '', 'PR_NUMBER', { maxLen: 10, positive: true });
const targetSha = process.env['TARGET_SHA'] ? hexSha(process.env['TARGET_SHA'], 'TARGET_SHA') : '';
const mainPreviewUrl = process.env['MAIN_PREVIEW_URL']
  ? httpsUrl(process.env['MAIN_PREVIEW_URL'], 'MAIN_PREVIEW_URL', { allowedHosts: ['bithost-gmbh.github.io'] })
  : '';
const examplePreviewUrl = process.env['EXAMPLE_PREVIEW_URL']
  ? httpsUrl(process.env['EXAMPLE_PREVIEW_URL'], 'EXAMPLE_PREVIEW_URL', { allowedHosts: ['bithost-gmbh.github.io'] })
  : '';
const exampleRunUrl = process.env['EXAMPLE_RUN_URL']
  ? httpsUrl(process.env['EXAMPLE_RUN_URL'], 'EXAMPLE_RUN_URL', { allowedHosts: ['github.com'] })
  : '';

if (!mainPreviewUrl && !examplePreviewUrl) {
  console.log('::notice::No preview URLs provided; skipping PR comment.');
  process.exit(0);
}

const marker = '<!-- ngx-mat-select-search-pr-preview -->';
const title = targetSha ? `### Live PR Preview Ready (\`${targetSha.slice(0, 7)}\`)` : '### Live PR Preview Ready';
const lines = [marker, title, ''];
if (mainPreviewUrl) lines.push(`- **Demo Preview**: ${mainPreviewUrl}`);
if (examplePreviewUrl) lines.push(`- **Example App Preview**: ${examplePreviewUrl}`);
if (exampleRunUrl) lines.push(`- **Example Repo E2E Run**: ${exampleRunUrl}`);
lines.push(
  '',
  `_Deployed to \`/pr-${prNumber}/\` without modifying the live \`/\` or \`/master/\` sites. Comment \`/preview\` (or \`/preview <sha>\` to pin a commit, plus \`--with-example\` to also build & E2E-test the example app) to refresh anytime._`
);
const body = lines.join('\n');

let existingId = '';
try {
  const comments = JSON.parse(
    execFileSync('gh', ['api', '--', `repos/${repo}/issues/${prNumber}/comments?per_page=100`], {
      encoding: 'utf8',
    })
  );
  const existing = Array.isArray(comments)
    ? comments.find(
        (c) => c?.user?.login === 'github-actions[bot]' && typeof c.body === 'string' && c.body.includes(marker)
      )
    : null;
  if (existing && typeof existing.id === 'number') {
    existingId = digits(String(existing.id), 'EXISTING_ID', { maxLen: 20, positive: true });
  }
} catch {
  // Fall back to creating a new comment
}

if (existingId) {
  console.log(`Updating existing preview comment #${existingId} on PR #${prNumber}`);
  execFileSync('gh', ['api', '-X', 'PATCH', '-f', `body=${body}`, '--', `repos/${repo}/issues/comments/${existingId}`], {
    stdio: 'ignore',
  });
} else {
  console.log(`Posting new preview comment on PR #${prNumber}`);
  execFileSync('gh', ['pr', 'comment', '-R', repo, '--body', body, '--', prNumber], { stdio: 'inherit' });
}
