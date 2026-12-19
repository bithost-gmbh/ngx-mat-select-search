#!/usr/bin/env node
/**
 * Asserts that the active npm CLI version is >= 11.15.0, which is the minimum
 * version required for `npm stage publish` with npm OIDC Trusted Publishing.
 */
import { execFileSync } from 'node:child_process';
import { sanitizeSemver } from './sanitize.mjs';

const rawVersion = execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
const version = sanitizeSemver(rawVersion, 'npm --version');
console.log(`npm CLI version: ${version}`);

const core = version.split('-', 1)[0].split('+', 1)[0];
const [major, minor] = core.split('.').map(Number);
if (
  !Number.isInteger(major) ||
  !Number.isInteger(minor) ||
  major < 11 ||
  (major === 11 && minor < 15)
) {
  console.error(`npm >= 11.15.0 is required for staged OIDC Trusted Publishing (found ${version})`);
  process.exit(1);
}
