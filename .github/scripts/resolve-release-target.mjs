#!/usr/bin/env node
/**
 * Resolves and validates the target Git ref and immutable 40-char commit SHA
 * for `release.yml`.
 *
 * Security:
 *   - Validates all inputs and API responses via `validate.mjs`.
 *   - Resolves `target_ref` once to an immutable 40-char `target_sha` so every
 *     downstream build/test/preview/publish job verifies the exact same commit.
 *   - In `mode: publish`, refuses `pull/*` refs and enforces that `target_sha`
 *     is already reachable from `master` (`identical` or `behind`).
 */
import { execFileSync } from 'node:child_process';
import {
  enumValue,
  gitRef,
  hexSha,
  hexShaPrefix,
  repoSlug,
  writeOutputs,
} from './validate.mjs';

const repo = repoSlug(process.env['GITHUB_REPOSITORY'] || '', 'GITHUB_REPOSITORY');
const eventName = enumValue(process.env['EVENT_NAME'] || '', 'EVENT_NAME', ['', 'push', 'workflow_dispatch']);
const inputMode = enumValue(process.env['INPUT_MODE'] || '', 'INPUT_MODE', [
  '',
  'release-please',
  'publish',
  'sync-example',
]);
const releaseCreated = enumValue(process.env['RELEASE_CREATED'] || '', 'RELEASE_CREATED', ['', 'true', 'false']);

const rawTarget =
  eventName === 'workflow_dispatch' && process.env['INPUT_REF']
    ? process.env['INPUT_REF']
    : releaseCreated === 'true' && process.env['RELEASE_TAG']
      ? process.env['RELEASE_TAG']
      : releaseCreated === 'true' && process.env['RELEASE_SHA']
        ? process.env['RELEASE_SHA']
        : process.env['PR_BRANCH'] || process.env['GITHUB_REF_NAME'] || 'master';

const target = gitRef(rawTarget, 'target_ref');

if (
  eventName === 'workflow_dispatch' &&
  inputMode === 'publish' &&
  (/^(?:refs\/)?pull\//.test(target))
) {
  console.error(`::error::Refusing to publish from a pull request ref ('${target}'); merge to master first.`);
  process.exit(1);
}

const targetSha =
  releaseCreated === 'true' && process.env['RELEASE_SHA'] && eventName !== 'workflow_dispatch'
    ? hexSha(process.env['RELEASE_SHA'], 'RELEASE_SHA')
    : hexSha(
        execFileSync('gh', ['api', '--jq', '.sha', '--', `repos/${repo}/commits/${target}`], {
          encoding: 'utf8',
        }).trim(),
        'target_sha'
      );

if (eventName === 'workflow_dispatch' && process.env['INPUT_EXPECTED_SHA']) {
  const expectedPrefix = hexShaPrefix(process.env['INPUT_EXPECTED_SHA'], 'INPUT_EXPECTED_SHA');
  if (!targetSha.startsWith(expectedPrefix)) {
    console.error(
      `::error::Resolved SHA (${targetSha}) for '${target}' does not match expected_sha prefix (${expectedPrefix}).`
    );
    process.exit(1);
  }
}

if (eventName === 'workflow_dispatch' && inputMode === 'publish') {
  const ancestry = enumValue(
    execFileSync(
      'gh',
      ['api', '--jq', '.status', '--', `repos/${repo}/compare/master...${targetSha}`],
      { encoding: 'utf8' }
    ).trim(),
    'ancestry',
    ['identical', 'behind', 'ahead', 'diverged']
  );
  if (ancestry !== 'identical' && ancestry !== 'behind') {
    console.error(
      `::error::Refusing to publish '${target}' (${targetSha}): commit is not reachable from master (status=${ancestry}).`
    );
    process.exit(1);
  }
}

console.log(`Resolved target_ref=${target}, target_sha=${targetSha}, subpath=prerelease`);
writeOutputs({ target_ref: target, target_sha: targetSha, subpath: 'prerelease' });
