#!/usr/bin/env node
/**
 * Parses the JSON `pr` output from googleapis/release-please-action into
 * validated GitHub Actions step outputs:
 *   - pr_branch:  release PR head branch name (e.g. release-please--branches--master)
 *   - pr_number:  numeric GitHub PR number
 *   - pr_version: semver extracted from the release PR title (if present)
 *
 * Security:
 *   Reconstructs every extracted value strictly via copy-by-allowlist (`sanitize.mjs`)
 *   before writing to GITHUB_OUTPUT so downstream steps cannot receive unexpected
 *   newlines, NUL bytes, or control characters.
 */
import fs from 'node:fs';
import {
  sanitizeDigits,
  sanitizeFilePath,
  sanitizeGitRef,
  sanitizeSemver,
} from './sanitize.mjs';

const outputFile = sanitizeFilePath(process.env['GITHUB_OUTPUT'] || '', 'GITHUB_OUTPUT');
const raw = process.env['PR_JSON'] || '{}';
const pr = JSON.parse(raw);
const lines = [];

if (typeof pr.headBranchName === 'string' && pr.headBranchName.length > 0) {
  const cleanBranch = sanitizeGitRef(pr.headBranchName, 'pr.headBranchName');
  lines.push(`pr_branch=${cleanBranch}`);
}

if (typeof pr.number === 'number' && Number.isInteger(pr.number) && pr.number > 0) {
  const cleanNumber = sanitizeDigits(String(pr.number), 'pr.number', {
    minLen: 1,
    maxLen: 10,
    positive: true,
  });
  lines.push(`pr_number=${cleanNumber}`);
}

if (typeof pr.title === 'string' && !pr.title.includes('\0')) {
  const match = pr.title.match(/([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)/);
  if (match) {
    const cleanVersion = sanitizeSemver(match[1], 'pr_version', { allowBuild: false });
    lines.push(`pr_version=${cleanVersion}`);
  }
}

if (lines.length > 0) {
  fs.appendFileSync(outputFile, `${lines.join('\n')}\n`);
}
