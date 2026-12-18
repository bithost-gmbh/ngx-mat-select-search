#!/usr/bin/env node
/**
 * Parses the JSON `pr` output from googleapis/release-please-action into
 * validated GitHub Actions step outputs:
 *   - pr_branch:  release PR head branch name (e.g. release-please--branches--master)
 *   - pr_number:  numeric GitHub PR number
 *   - pr_version: semver extracted from the release PR title (if present)
 *
 * Security:
 *   Validates every extracted value against strict allowlists before writing
 *   to GITHUB_OUTPUT so downstream steps cannot receive unexpected newlines or
 *   control characters.
 */
import fs from 'node:fs';

const outputFile = process.env['GITHUB_OUTPUT'];
if (!outputFile) {
  console.error('GITHUB_OUTPUT is not set');
  process.exit(1);
}

const raw = process.env['PR_JSON'] || '{}';
const pr = JSON.parse(raw);
const lines = [];

if (typeof pr.headBranchName === 'string' && /^[A-Za-z0-9._/-]+$/.test(pr.headBranchName) && !pr.headBranchName.startsWith('-')) {
  lines.push(`pr_branch=${pr.headBranchName}`);
}

if (typeof pr.number === 'number' && Number.isInteger(pr.number) && pr.number > 0) {
  lines.push(`pr_number=${pr.number}`);
}

if (typeof pr.title === 'string') {
  const match = pr.title.match(/(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
  if (match) {
    lines.push(`pr_version=${match[1]}`);
  }
}

if (lines.length > 0) {
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`);
}
