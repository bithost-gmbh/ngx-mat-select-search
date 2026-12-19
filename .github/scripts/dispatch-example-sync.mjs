#!/usr/bin/env node
/**
 * Triggers `sync-package.yml` in `bithost-gmbh/ngx-mat-select-search-example`
 * after a staged version is approved on npm so an automated, E2E-verified PR
 * updates StackBlitz.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { filePath, semver } from './validate.mjs';

const token = process.env['EXAMPLE_REPO_TOKEN'] || '';
if (!token) {
  console.log('::notice::EXAMPLE_REPO_TOKEN is not set; skipping automatic PR in ngx-mat-select-search-example.');
  process.exit(0);
}

let rawVersion = process.env['VERSION'] || '';
if (!rawVersion && process.env['PACKAGE_JSON']) {
  const pkgFile = filePath(process.env['PACKAGE_JSON'], 'PACKAGE_JSON');
  if (fs.existsSync(pkgFile)) {
    rawVersion = JSON.parse(fs.readFileSync(pkgFile, 'utf8')).version || '';
  }
}
if (!rawVersion) {
  console.error('::error::VERSION must be set (or PACKAGE_JSON must point to a valid package.json)');
  process.exit(1);
}

const version = semver(rawVersion, 'VERSION', { allowBuild: false });
execFileSync(
  'gh',
  [
    'workflow',
    'run',
    'sync-package.yml',
    '-R',
    'bithost-gmbh/ngx-mat-select-search-example',
    '--ref',
    'master',
    '-f',
    `version=${version}`,
  ],
  { stdio: 'inherit', env: { ...process.env, GH_TOKEN: token } }
);
