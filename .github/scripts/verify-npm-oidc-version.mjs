#!/usr/bin/env node
/**
 * Asserts that the active npm CLI version is >= 11.5.1, which is the minimum
 * version required for npm OIDC Trusted Publishing on GitHub Actions.
 */
import { execFileSync } from 'node:child_process';

const version = execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
console.log(`npm CLI version: ${version}`);

const [major, minor, patch] = version.split('.').map(Number);
if (
  Number.isNaN(major) ||
  major < 11 ||
  (major === 11 && (minor < 5 || (minor === 5 && patch < 1)))
) {
  console.error(`npm >= 11.5.1 is required for OIDC Trusted Publishing (found ${version})`);
  process.exit(1);
}
