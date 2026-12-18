#!/usr/bin/env node
/**
 * Zero-dependency script to refresh the Contributors HTML table in README.md
 * between `<!-- readme: contributors -start -->` and `<!-- readme: contributors -end -->`
 * using the GitHub REST API (`gh api`).
 *
 * Replaces third-party `akhilmhdh/contributors-readme-action` so no external
 * Node 20 action runs with `contents: write` on pushes to `master`.
 *
 * Environment variables:
 *   GH_TOKEN          - GITHUB_TOKEN (read-only is sufficient for fetching contributors)
 *   GITHUB_REPOSITORY - owner/repo (default: 'bithost-gmbh/ngx-mat-select-search')
 *   README_PATH       - Path to README.md (default: 'README.md')
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const repo = process.env['GITHUB_REPOSITORY'] || 'bithost-gmbh/ngx-mat-select-search';
const readmePath = process.env['README_PATH'] || 'README.md';
const columnsPerRow = 6;

if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
  console.error(`Invalid GITHUB_REPOSITORY: '${repo}'`);
  process.exit(1);
}

const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const ghApiJson = (endpoint) => {
  const out = execFileSync(
    'gh',
    ['api', endpoint, '-H', 'Accept: application/vnd.github+json'],
    { encoding: 'utf8' }
  );
  return JSON.parse(out);
};

// Fetch paginated contributors (human accounts only)
const contributors = [];
for (let page = 1; page <= 5; page++) {
  const batch = ghApiJson(`repos/${repo}/contributors?per_page=100&page=${page}`);
  if (!Array.isArray(batch) || batch.length === 0) {
    break;
  }
  for (const user of batch) {
    if (
      !user ||
      user.type !== 'User' ||
      typeof user.login !== 'string' ||
      user.login.endsWith('[bot]') ||
      !/^[A-Za-z0-9-]+$/.test(user.login) ||
      typeof user.id !== 'number' ||
      !Number.isInteger(user.id)
    ) {
      continue;
    }
    contributors.push({ login: user.login, id: user.id });
  }
  if (batch.length < 100) {
    break;
  }
}

if (contributors.length === 0) {
  console.error('No contributors returned from GitHub API');
  process.exit(1);
}

// Resolve display names (falling back to login instead of "Null")
const cells = contributors.map(({ login, id }) => {
  let displayName = login;
  try {
    const profile = ghApiJson(`users/${login}`);
    if (profile && typeof profile.name === 'string' && profile.name.trim().length > 0) {
      displayName = profile.name.trim();
    }
  } catch {
    // Keep login as fallback
  }

  const safeLogin = escapeHtml(login);
  const safeName = escapeHtml(displayName);
  const avatarUrl = `https://avatars.githubusercontent.com/u/${id}?v=4`;

  return [
    '            <td align="center">',
    `                <a href="https://github.com/${safeLogin}">`,
    `                    <img src="${avatarUrl}" width="100;" alt="${safeLogin}"/>`,
    '                    <br />',
    `                    <sub><b>${safeName}</b></sub>`,
    '                </a>',
    '            </td>',
  ].join('\n');
});

const rows = [];
for (let i = 0; i < cells.length; i += columnsPerRow) {
  const slice = cells.slice(i, i + columnsPerRow).join('\n');
  rows.push(`\t\t<tr>\n${slice}\n\t\t</tr>`);
}

const tableHtml = [
  '<!-- readme: contributors -start -->',
  '<table>',
  '\t<tbody>',
  rows.join('\n'),
  '\t</tbody>',
  '</table>',
  '<!-- readme: contributors -end -->',
].join('\n');

const readme = fs.readFileSync(readmePath, 'utf8');
const blockRe =
  /<!-- readme: contributors -start -->[\s\S]*?<!-- readme: contributors -end -->/;

if (!blockRe.test(readme)) {
  console.error(`Contributors markers not found in ${readmePath}`);
  process.exit(1);
}

const updated = readme.replace(blockRe, tableHtml);
if (updated === readme) {
  console.log('README.md contributors list is already up to date.');
} else {
  fs.writeFileSync(readmePath, updated);
  console.log(`Updated ${readmePath} with ${contributors.length} contributors.`);
}
