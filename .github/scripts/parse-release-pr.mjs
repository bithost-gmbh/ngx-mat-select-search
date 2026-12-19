#!/usr/bin/env node
/**
 * Parses the JSON `pr` output from `googleapis/release-please-action` into
 * validated GitHub Actions step outputs (`pr_branch`, `pr_number`, `pr_version`).
 */
import { digits, gitRef, semver, writeOutputs } from './validate.mjs';

const pr = JSON.parse(process.env['PR_JSON'] || '{}');
const outputs = {};

if (typeof pr.headBranchName === 'string' && pr.headBranchName.length > 0) {
  outputs.pr_branch = gitRef(pr.headBranchName, 'pr.headBranchName');
}
if (typeof pr.number === 'number' && Number.isInteger(pr.number) && pr.number > 0) {
  outputs.pr_number = digits(String(pr.number), 'pr.number', { maxLen: 10, positive: true });
}
if (typeof pr.title === 'string' && !pr.title.includes('\0')) {
  const match = pr.title.match(/([0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?)/);
  if (match) outputs.pr_version = semver(match[1], 'pr_version', { allowBuild: false });
}

writeOutputs(outputs, { required: true });
