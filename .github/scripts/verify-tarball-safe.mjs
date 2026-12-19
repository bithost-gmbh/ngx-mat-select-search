#!/usr/bin/env node
/**
 * Strictly validates a candidate ngx-mat-select-search .tgz tarball before
 * installation or publishing:
 * 1. Tar archive structure (`tar -ztvf` / `tar -ztf`):
 *    - Only regular files (`-`) and directories (`d`) — zero symlinks (`l`),
 *      hardlinks (`h`), devices, or FIFOs.
 *    - Every entry path is copy-reconstructed via `sanitizeRelPath` (blocking
 *      NUL bytes, control chars, Unicode lookalikes, leading `/`, `..`), resides
 *      under `package/`, and matches expected Angular partial-Ivy library paths
 *      (`package.json`, `README.md`, `LICENSE`, `fesm2022/*`, `esm2022/*`, `types/*`).
 * 2. Package manifest (`package/package.json`):
 *    - `name === 'ngx-mat-select-search'` (verified via copy-by-allowlist)
 *    - Valid semver `version` (reconstructed via `sanitizeSemver`, matching
 *      `EXPECTED_VERSION` when provided)
 *    - Zero `scripts`, `bin`, `directories` (non-empty), `optionalDependencies`,
 *      `bundledDependencies`, `bundleDependencies`, `peerDependenciesMeta`,
 *      `overrides`, `resolutions`, `gypfile`, `workspaces`, `schematics`,
 *      `ng-update`, `ng-add`, `imports`, or `patchedDependencies`
 *    - `dependencies` contains ONLY `tslib` with a clean semver range
 *    - `peerDependencies` (if present) contains ONLY `@angular/material` with a
 *      clean `||`-separated semver range (blocks peer-install injection attacks).
 *
 * Usage:
 *   TGZ_PATH=/path/to/pkg.tgz [EXPECTED_VERSION=9.1.0] node .github/scripts/verify-tarball-safe.mjs
 *
 * Outputs the validated, copy-reconstructed version to stdout (single line).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import {
  CHAR_MAPS,
  copyAllowedChars,
  makeCharMap,
  sanitizeFilePath,
  sanitizeRelPath,
  sanitizeSemver,
  sanitizeSemverRange,
  sanitizeSemverRangeUnion,
} from './sanitize.mjs';

const rawTgzPath = process.env['TGZ_PATH'] || '';
if (!rawTgzPath) {
  console.error('TGZ_PATH must be set');
  process.exit(1);
}

const tgzPath = sanitizeFilePath(rawTgzPath, 'TGZ_PATH');
if (!tgzPath.endsWith('.tgz') || !fs.existsSync(tgzPath) || !fs.lstatSync(tgzPath).isFile()) {
  console.error('TGZ_PATH must point to an existing regular .tgz file');
  process.exit(1);
}

const ALLOWED_TAR_TYPE_MAP = makeCharMap('-d');
const ALLOWED_ROOT_FILES = new Set([
  'package.json',
  'README.md',
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
]);
const ALLOWED_SUBDIRS = new Set(['fesm2022', 'esm2022', 'types']);
const ALLOWED_FILE_SUFFIXES = [
  '.mjs.map',
  '.js.map',
  '.d.mts',
  '.d.ts',
  '.mjs',
  '.js',
  '.json',
];

const hasAllowedLibrarySuffix = (filename) => {
  for (const suffix of ALLOWED_FILE_SUFFIXES) {
    if (filename.endsWith(suffix) && filename.length > suffix.length) {
      return true;
    }
  }
  return false;
};

// 1. Inspect tar entry types (reject symlinks, hardlinks, devices, FIFOs)
const verboseList = execFileSync('tar', ['--force-local', '-ztvf', tgzPath], { encoding: 'utf8' })
  .split('\n')
  .filter((line) => line.length > 0);

if (verboseList.length === 0) {
  console.error('Refusing empty tarball');
  process.exit(1);
}

for (let i = 0; i < verboseList.length; i++) {
  const typeChar = verboseList[i].charAt(0);
  if (ALLOWED_TAR_TYPE_MAP.get(typeChar) === undefined) {
    console.error(`Refusing tarball entry #${i} with non-regular file type`);
    process.exit(1);
  }
}

// 2. Inspect raw tar entry paths via copy-by-allowlist (no regex-only validation)
const entries = execFileSync('tar', ['--force-local', '-ztf', tgzPath], { encoding: 'utf8' })
  .split('\n')
  .filter((line) => line.length > 0);

if (entries.length !== verboseList.length) {
  console.error('Refusing tarball: entry count mismatch between verbose and plain listings');
  process.exit(1);
}

const seenEntries = new Set();
for (const rawEntry of entries) {
  const cleanEntry = sanitizeRelPath(rawEntry, 'tarball entry', {
    allowTrailingSlash: true,
    maxLen: 256,
  });
  const isDir = cleanEntry.endsWith('/');
  const trimmed = isDir ? cleanEntry.slice(0, -1) : cleanEntry;
  if (seenEntries.has(trimmed)) {
    console.error(`Refusing tarball with duplicate entry path: ${trimmed}`);
    process.exit(1);
  }
  seenEntries.add(trimmed);
  const segments = trimmed.split('/');

  if (segments[0] !== 'package') {
    console.error(`Refusing tarball entry outside package/: ${cleanEntry}`);
    process.exit(1);
  }
  if (segments.length === 1) {
    continue;
  }
  if (isDir) {
    if (!ALLOWED_SUBDIRS.has(segments[1])) {
      console.error(`Refusing unexpected directory inside library tarball: ${cleanEntry}`);
      process.exit(1);
    }
    continue;
  }
  if (segments.length === 2) {
    if (!ALLOWED_ROOT_FILES.has(segments[1])) {
      console.error(`Refusing unexpected root file inside library tarball: ${cleanEntry}`);
      process.exit(1);
    }
    continue;
  }
  const filename = segments[segments.length - 1];
  if (!ALLOWED_SUBDIRS.has(segments[1]) || !hasAllowedLibrarySuffix(filename)) {
    console.error(`Refusing unexpected file inside library tarball: ${cleanEntry}`);
    process.exit(1);
  }
}

// 3. Inspect package/package.json metadata
const rawManifest = execFileSync(
  'tar',
  ['--force-local', '-xOf', tgzPath, 'package/package.json'],
  { encoding: 'utf8' }
);
const pkg = JSON.parse(rawManifest);

const cleanPkgName = copyAllowedChars(pkg.name, CHAR_MAPS.NPM_PKG_NAME, {
  name: 'package.json name',
  minLen: 1,
  maxLen: 64,
});
if (cleanPkgName !== 'ngx-mat-select-search') {
  console.error(`Refusing unexpected package name: ${cleanPkgName}`);
  process.exit(1);
}

const cleanVersion = sanitizeSemver(pkg.version, 'package.json version', { allowBuild: false });

const rawExpectedVersion = (process.env['EXPECTED_VERSION'] || '').trim();
if (rawExpectedVersion) {
  const cleanExpectedVersion = sanitizeSemver(rawExpectedVersion, 'EXPECTED_VERSION', {
    allowBuild: false,
  });
  if (cleanVersion !== cleanExpectedVersion) {
    console.error(
      `Tarball version '${cleanVersion}' does not match EXPECTED_VERSION '${cleanExpectedVersion}'`
    );
    process.exit(1);
  }
}

if (pkg.scripts && typeof pkg.scripts === 'object' && Object.keys(pkg.scripts).length > 0) {
  console.error('Refusing tarball declaring package.json scripts');
  process.exit(1);
}

if (
  pkg.directories !== undefined &&
  (typeof pkg.directories !== 'object' ||
    pkg.directories === null ||
    Array.isArray(pkg.directories) ||
    Object.keys(pkg.directories).length > 0)
) {
  console.error('Refusing tarball declaring non-empty package.json directories field');
  process.exit(1);
}

const forbiddenFields = [
  'bin',
  'optionalDependencies',
  'bundledDependencies',
  'bundleDependencies',
  'peerDependenciesMeta',
  'overrides',
  'resolutions',
  'gypfile',
  'workspaces',
  'schematics',
  'ng-update',
  'ng-add',
  'imports',
  'patchedDependencies',
  'patchDependencies',
];
for (const field of forbiddenFields) {
  if (pkg[field] !== undefined && pkg[field] !== false) {
    console.error(`Refusing tarball declaring forbidden package.json field '${field}'`);
    process.exit(1);
  }
}

if (
  pkg.dependencies !== undefined &&
  (typeof pkg.dependencies !== 'object' ||
    pkg.dependencies === null ||
    Array.isArray(pkg.dependencies))
) {
  console.error('Refusing tarball with malformed package.json dependencies field');
  process.exit(1);
}

const deps = pkg.dependencies || {};
const depKeys = Object.keys(deps);
for (const rawKey of depKeys) {
  const cleanKey = copyAllowedChars(rawKey, CHAR_MAPS.NPM_PKG_NAME, {
    name: 'package.json dependency name',
    minLen: 1,
    maxLen: 64,
  });
  if (cleanKey !== 'tslib') {
    console.error(
      `Refusing tarball with unexpected runtime dependency '${cleanKey}' (only 'tslib' allowed)`
    );
    process.exit(1);
  }
  const cleanRange = sanitizeSemverRange(deps[rawKey], 'dependencies.tslib');
  if (cleanRange.includes('-')) {
    console.error(`Refusing tarball with prerelease tslib range '${cleanRange}'`);
    process.exit(1);
  }
}

if (
  pkg.peerDependencies !== undefined &&
  (typeof pkg.peerDependencies !== 'object' ||
    pkg.peerDependencies === null ||
    Array.isArray(pkg.peerDependencies))
) {
  console.error('Refusing tarball with malformed package.json peerDependencies field');
  process.exit(1);
}

const peerDeps = pkg.peerDependencies || {};
const peerDepKeys = Object.keys(peerDeps);
for (const rawKey of peerDepKeys) {
  const cleanKey = copyAllowedChars(rawKey, CHAR_MAPS.NPM_SCOPED_PKG_NAME, {
    name: 'package.json peerDependency name',
    minLen: 1,
    maxLen: 64,
  });
  if (cleanKey !== '@angular/material') {
    console.error(
      `Refusing tarball with unexpected peerDependency '${cleanKey}' (only '@angular/material' allowed)`
    );
    process.exit(1);
  }
  sanitizeSemverRangeUnion(peerDeps[rawKey], 'peerDependencies.@angular/material', {
    allowPrerelease: false,
  });
}

process.stdout.write(`${cleanVersion}\n`);
