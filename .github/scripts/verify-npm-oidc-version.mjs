#!/usr/bin/env node
/**
 * Asserts that the active npm CLI version is >= 11.15.0, which is the minimum
 * version required for `npm stage publish` with npm OIDC Trusted Publishing.
 */
import { execFileSync } from 'node:child_process';

const version = execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
console.log(`npm CLI version: ${version}`);

const [major, minor] = version.split('.').map(Number);
if (
  Number.isNaN(major) ||
  Number.isNaN(minor) ||
  major < 11 ||
  (major === 11 && minor < 15)
) {
  console.error(`npm >= 11.15.0 is required for staged OIDC Trusted Publishing (found ${version})`);
  process.exit(1);
}
