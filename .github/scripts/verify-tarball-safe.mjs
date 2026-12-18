#!/usr/bin/env node
/**
 * Strictly validates a candidate ngx-mat-select-search .tgz tarball before
 * installation or publishing:
 * 1. Tar archive structure (`tar -ztvf` / `tar -ztf`):
 *    - Only regular files (`-`) and directories (`d`) — zero symlinks (`l`),
 *      hardlinks (`h`), devices, or FIFOs.
 *    - Every entry resides under `package/`, contains no `..` traversal or
 *      leading `/`, and matches expected Angular partial-Ivy library paths
 *      (`package.json`, `README.md`, `LICENSE`, `fesm2022/*`, `esm2022/*`, `types/*`).
 * 2. Package manifest (`package/package.json`):
 *    - `name === 'ngx-mat-select-search'`
 *    - Valid semver `version` (matching `EXPECTED_VERSION` when provided)
 *    - Zero `scripts`, `bin`, `optionalDependencies`, `bundledDependencies`,
 *      `bundleDependencies`, `overrides`, or `gypfile`
 *    - `dependencies` contains ONLY `tslib` with a clean semver range (blocks
 *      dependency-override attacks replacing `@angular/cli` or build tools).
 *
 * Usage:
 *   TGZ_PATH=/path/to/pkg.tgz [EXPECTED_VERSION=9.1.0] node .github/scripts/verify-tarball-safe.mjs
 *
 * Outputs the validated version to stdout (single line).
 */
import { execFileSync } from 'node:child_process';

const tgzPath = process.env['TGZ_PATH'];
if (!tgzPath) {
  console.error('TGZ_PATH must be set');
  process.exit(1);
}

// 1. Inspect tar entry types (reject symlinks, hardlinks, devices, FIFOs)
const verboseList = execFileSync('tar', ['-ztvf', tgzPath], { encoding: 'utf8' })
  .split('\n')
  .filter((line) => line.trim().length > 0);

if (verboseList.length === 0) {
  console.error('Refusing empty tarball');
  process.exit(1);
}

for (const line of verboseList) {
  const typeChar = line[0];
  if (typeChar !== '-' && typeChar !== 'd') {
    console.error(`Refusing tarball entry with non-regular file type '${typeChar}': ${line}`);
    process.exit(1);
  }
}

// 2. Inspect raw tar entry paths (reject traversal and unexpected files/executables)
const entries = execFileSync('tar', ['-ztf', tgzPath], { encoding: 'utf8' })
  .split('\n')
  .filter((line) => line.length > 0);

const allowedEntry =
  /^package\/(?:package\.json|README\.md|LICENSE(?:\.md|\.txt)?|(?:fesm2022|esm2022|types)\/[A-Za-z0-9._/-]+\.(?:mjs|mjs\.map|js|js\.map|d\.ts|d\.mts|json))$/;

for (const entry of entries) {
  const normalized = entry.replace(/\/$/, '');
  if (
    entry.startsWith('/') ||
    entry.split('/').includes('..') ||
    /[\x00-\x1f]/.test(entry)
  ) {
    console.error(`Refusing unsafe tarball path: ${entry}`);
    process.exit(1);
  }
  if (normalized === 'package') {
    continue;
  }
  if (
    entry.endsWith('/') &&
    /^package\/(?:fesm2022|esm2022|types)(?:\/[A-Za-z0-9._-]+)*\/$/.test(entry)
  ) {
    continue;
  }
  if (!allowedEntry.test(entry)) {
    console.error(`Refusing unexpected file inside library tarball: ${entry}`);
    process.exit(1);
  }
}

// 3. Inspect package/package.json metadata
const raw = execFileSync('tar', ['-xOf', tgzPath, 'package/package.json'], {
  encoding: 'utf8',
});
const pkg = JSON.parse(raw);

if (pkg.name !== 'ngx-mat-select-search') {
  console.error(`Refusing unexpected package name: ${pkg.name}`);
  process.exit(1);
}

const semverRe = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$/;
if (typeof pkg.version !== 'string' || !semverRe.test(pkg.version)) {
  console.error(`Invalid semver in tarball package.json: ${pkg.version}`);
  process.exit(1);
}

const expectedVersion = (process.env['EXPECTED_VERSION'] || '').trim();
if (expectedVersion) {
  if (!semverRe.test(expectedVersion)) {
    console.error(`Invalid EXPECTED_VERSION: ${expectedVersion}`);
    process.exit(1);
  }
  if (pkg.version !== expectedVersion) {
    console.error(
      `Tarball version '${pkg.version}' does not match EXPECTED_VERSION '${expectedVersion}'`
    );
    process.exit(1);
  }
}

if (pkg.scripts && Object.keys(pkg.scripts).length > 0) {
  console.error(
    `Refusing tarball declaring package.json scripts: ${Object.keys(pkg.scripts).join(', ')}`
  );
  process.exit(1);
}

const forbiddenFields = [
  'bin',
  'optionalDependencies',
  'bundledDependencies',
  'bundleDependencies',
  'overrides',
  'gypfile',
];
for (const field of forbiddenFields) {
  if (pkg[field] !== undefined && pkg[field] !== false) {
    console.error(`Refusing tarball declaring forbidden package.json field '${field}'`);
    process.exit(1);
  }
}

const deps = pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {};
const depKeys = Object.keys(deps);
if (depKeys.some((k) => k !== 'tslib')) {
  console.error(
    `Refusing tarball with unexpected runtime dependencies (only 'tslib' allowed): ${depKeys.join(', ')}`
  );
  process.exit(1);
}
if (
  deps['tslib'] !== undefined &&
  (typeof deps['tslib'] !== 'string' || !/^[\^~]?[0-9]+\.[0-9]+\.[0-9]+$/.test(deps['tslib']))
) {
  console.error(`Refusing tarball with non-semver tslib range: ${deps['tslib']}`);
  process.exit(1);
}

process.stdout.write(`${pkg.version}\n`);
