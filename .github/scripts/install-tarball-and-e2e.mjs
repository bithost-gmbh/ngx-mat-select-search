#!/usr/bin/env node
/**
 * Verifies and installs a candidate ngx-mat-select-search `.tgz` into an
 * `ngx-mat-select-search-example` checkout, builds the production app, and
 * executes its Playwright E2E suite locally against `dist/browser`.
 */
import { execFileSync } from 'node:child_process';
import { filePath, findTarball, semver } from './validate.mjs';
import { verifyTarball } from './verify-tarball-safe.mjs';

const exampleDir = filePath(process.env['EXAMPLE_DIR'] || process.cwd(), 'EXAMPLE_DIR');
const tgz = findTarball(process.env['TGZ_DIR'] || '', 'TGZ_DIR');
const expectedVersion = process.env['EXPECTED_LIB_VERSION']
  ? semver(process.env['EXPECTED_LIB_VERSION'], 'EXPECTED_LIB_VERSION', { allowBuild: false })
  : '';

verifyTarball(tgz, expectedVersion);

execFileSync('npm', ['ci'], { cwd: exampleDir, stdio: 'inherit' });
execFileSync('npm', ['install', '--no-save', '--ignore-scripts', '--legacy-peer-deps', '--', tgz], {
  cwd: exampleDir,
  stdio: 'inherit',
});
execFileSync('npm', ['run', 'build'], { cwd: exampleDir, stdio: 'inherit' });
execFileSync('npx', ['playwright', 'install', '--with-deps', 'chromium'], {
  cwd: exampleDir,
  stdio: 'inherit',
});

const env = { ...process.env, E2E_SERVE_DIST: '1' };
if (expectedVersion) env['EXPECTED_LIB_VERSION'] = expectedVersion;
execFileSync('npm', ['run', 'e2e'], { cwd: exampleDir, stdio: 'inherit', env });
