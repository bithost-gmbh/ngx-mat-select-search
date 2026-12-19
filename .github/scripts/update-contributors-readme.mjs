#!/usr/bin/env node
/**
 * Zero-dependency script to refresh the Contributors HTML table in `README.md`
 * between `<!-- readme: contributors -start -->` and `<!-- readme: contributors -end -->`
 * using the GitHub REST API (`gh api`).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { digits, filePath, githubLogin, httpsUrl, repoSlug } from './validate.mjs';

const repo = repoSlug(
  process.env['GITHUB_REPOSITORY'] || 'bithost-gmbh/ngx-mat-select-search',
  'GITHUB_REPOSITORY'
);
const readmePath = filePath(process.env['README_PATH'] || 'README.md', 'README_PATH');
const columnsPerRow = 6;

const HTML_ESCAPE = new Map([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ["'", '&#39;'],
]);

const sanitizeDisplayNameHtml = (raw, fallback) => {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 100) return fallback;
  const out = [];
  for (const ch of trimmed) {
    const cp = ch.codePointAt(0);
    if (
      cp === undefined ||
      cp <= 0x1f ||
      (cp >= 0x7f && cp <= 0x9f) ||
      cp === 0x200e ||
      cp === 0x200f ||
      (cp >= 0x202a && cp <= 0x202e) ||
      (cp >= 0x2066 && cp <= 0x2069) ||
      (cp >= 0xd800 && cp <= 0xdfff)
    ) {
      return fallback;
    }
    out.push(HTML_ESCAPE.get(ch) ?? String.fromCodePoint(cp));
  }
  return out.join('');
};

const ghApiJson = (endpoint) =>
  JSON.parse(
    execFileSync('gh', ['api', '-H', 'Accept: application/vnd.github+json', '--', endpoint], {
      encoding: 'utf8',
    })
  );

const contributors = [];
for (let page = 1; page <= 5; page++) {
  const batch = ghApiJson(`repos/${repo}/contributors?per_page=100&page=${page}`);
  if (!Array.isArray(batch) || batch.length === 0) break;
  for (const user of batch) {
    if (!user || user.type !== 'User' || typeof user.login !== 'string' || !Number.isInteger(user.id) || user.id <= 0) {
      continue;
    }
    try {
      const login = githubLogin(user.login, 'contributor.login', { allowBot: false });
      const id = digits(String(user.id), 'contributor.id', { maxLen: 20, positive: true });
      contributors.push({ login, id });
    } catch {
      continue;
    }
  }
  if (batch.length < 100) break;
}

if (contributors.length === 0) {
  console.error('No contributors returned from GitHub API');
  process.exit(1);
}

const cells = contributors.map(({ login, id }) => {
  let safeName = login;
  try {
    const profile = ghApiJson(`users/${login}`);
    if (profile && typeof profile.name === 'string') {
      safeName = sanitizeDisplayNameHtml(profile.name, login);
    }
  } catch {
    // Keep login as fallback
  }

  const profileUrl = httpsUrl(`https://github.com/${login}`, 'profileUrl', { allowedHosts: ['github.com'] });
  const avatarUrl = httpsUrl(`https://avatars.githubusercontent.com/u/${id}?v=4`, 'avatarUrl', {
    allowedHosts: ['avatars.githubusercontent.com'],
    allowSearch: true,
  });

  return [
    '            <td align="center">',
    `                <a href="${profileUrl}">`,
    `                    <img src="${avatarUrl}" width="100;" alt="${login}"/>`,
    '                    <br />',
    `                    <sub><b>${safeName}</b></sub>`,
    '                </a>',
    '            </td>',
  ].join('\n');
});

const rows = [];
for (let i = 0; i < cells.length; i += columnsPerRow) {
  rows.push(`\t\t<tr>\n${cells.slice(i, i + columnsPerRow).join('\n')}\n\t\t</tr>`);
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
const blockRe = /<!-- readme: contributors -start -->[\s\S]*?<!-- readme: contributors -end -->/;
if (!blockRe.test(readme)) {
  console.error(`Contributors markers not found in ${readmePath}`);
  process.exit(1);
}

const updated = readme.replace(blockRe, () => tableHtml);
if (updated === readme) {
  console.log('README.md contributors list is already up to date.');
} else {
  fs.writeFileSync(readmePath, updated);
  console.log(`Updated ${readmePath} with ${contributors.length} contributors.`);
}
