#!/usr/bin/env node
/**
 * Strictly validates a candidate ngx-mat-select-search .tgz tarball before
 * installation or publishing:
 * 1. Tar archive structure (`tar -ztvf` / `tar -ztf`):
 *    - Only regular files (`-`) and directories (`d`) — zero symlinks/hardlinks/devices/FIFOs.
 *    - Zero duplicate entry paths (blocks tar shadowing attacks).
 *    - Every entry path passes `relPath`, resides under `package/`, and matches
 *      expected Angular partial-Ivy library paths (`package.json`, `README.md`,
 *      `LICENSE*`, `fesm2022/*`, `esm2022/*`, `types/*`).
 * 2. Package manifest (`package/package.json`):
 *    - `name === 'ngx-mat-select-search'` and valid semver `version` (matching
 *      `EXPECTED_VERSION` when provided)
 *    - Zero `scripts`, non-empty `directories`, `bin`, `optionalDependencies`,
 *      `bundledDependencies`, `bundleDependencies`, `peerDependenciesMeta`,
 *      `overrides`, `resolutions`, `gypfile`, `workspaces`, `schematics`,
 *      `ng-update`, `ng-add`, `imports`, `patchedDependencies`, `patchDependencies`
 *    - `dependencies` contains ONLY `tslib` with a non-prerelease semver range
 *    - `peerDependencies` contains ONLY `@angular/material` with a non-prerelease
 *      `||`-separated semver range union.
 *
 * Usage:
 *   TGZ_PATH=/path/to/pkg.tgz [EXPECTED_VERSION=9.1.0] node .github/scripts/verify-tarball-safe.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { filePath, relPath, semver, semverRange, semverRangeUnion } from './validate.mjs';

const ALLOWED_ROOT_FILES = new Set(['package.json', 'README.md', 'LICENSE', 'LICENSE.md', 'LICENSE.txt']);
const ALLOWED_SUBDIRS = new Set(['fesm2022', 'esm2022', 'types']);
const ALLOWED_SUFFIXES = ['.mjs.map', '.js.map', '.d.mts', '.d.ts', '.mjs', '.js', '.json'];
const FORBIDDEN_FIELDS = [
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

const isPlainObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasAllowedSuffix = (name) =>
  ALLOWED_SUFFIXES.some((suffix) => name.endsWith(suffix) && name.length > suffix.length);

export function verifyTarball(rawTgzPath, rawExpectedVersion = '') {
  if (!rawTgzPath) throw new Error('TGZ_PATH must be set');
  const tgzPath = filePath(rawTgzPath, 'TGZ_PATH');
  if (!tgzPath.endsWith('.tgz') || !fs.existsSync(tgzPath) || !fs.lstatSync(tgzPath).isFile()) {
    throw new Error('TGZ_PATH must point to an existing regular .tgz file');
  }

  // 1. Inspect tar entry types (reject symlinks, hardlinks, devices, FIFOs)
  const verboseList = execFileSync('tar', ['--force-local', '-ztvf', tgzPath], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  if (verboseList.length === 0) throw new Error('Refusing empty tarball');

  for (let i = 0; i < verboseList.length; i++) {
    const typeChar = verboseList[i][0];
    if (typeChar !== '-' && typeChar !== 'd') {
      throw new Error(`Refusing tarball entry #${i} with non-regular file type`);
    }
  }

  // 2. Validate every tar entry path, uniqueness, and allowlisted layout
  const entries = execFileSync('tar', ['--force-local', '-ztf', tgzPath], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  if (entries.length !== verboseList.length) {
    throw new Error('Refusing tarball: entry count mismatch between verbose and plain listings');
  }

  const seen = new Set();
  for (const rawEntry of entries) {
    const cleanEntry = relPath(rawEntry, 'tarball entry', { allowTrailingSlash: true, maxLen: 256 });
    const isDir = cleanEntry.endsWith('/');
    const trimmed = isDir ? cleanEntry.slice(0, -1) : cleanEntry;
    if (seen.has(trimmed)) throw new Error(`Refusing tarball with duplicate entry path: ${trimmed}`);
    seen.add(trimmed);

    const segments = trimmed.split('/');
    if (segments[0] !== 'package') throw new Error(`Refusing tarball entry outside package/: ${cleanEntry}`);
    if (segments.length === 1) continue;
    if (isDir) {
      if (!ALLOWED_SUBDIRS.has(segments[1])) {
        throw new Error(`Refusing unexpected directory inside library tarball: ${cleanEntry}`);
      }
      continue;
    }
    if (segments.length === 2) {
      if (!ALLOWED_ROOT_FILES.has(segments[1])) {
        throw new Error(`Refusing unexpected root file inside library tarball: ${cleanEntry}`);
      }
      continue;
    }
    const filename = segments[segments.length - 1];
    if (!ALLOWED_SUBDIRS.has(segments[1]) || !hasAllowedSuffix(filename)) {
      throw new Error(`Refusing unexpected file inside library tarball: ${cleanEntry}`);
    }
  }

  // 3. Inspect package/package.json metadata
  const rawManifest = execFileSync(
    'tar',
    ['--force-local', '-xOf', tgzPath, 'package/package.json'],
    { encoding: 'utf8' }
  );
  const pkg = JSON.parse(rawManifest);
  if (!isPlainObject(pkg) || pkg.name !== 'ngx-mat-select-search') {
    throw new Error('Refusing tarball with unexpected or malformed package.json name');
  }

  const cleanVersion = semver(pkg.version, 'package.json version', { allowBuild: false });
  const expected = String(rawExpectedVersion || '').trim();
  if (expected) {
    const cleanExpected = semver(expected, 'EXPECTED_VERSION', { allowBuild: false });
    if (cleanVersion !== cleanExpected) {
      throw new Error(`Tarball version '${cleanVersion}' does not match EXPECTED_VERSION '${cleanExpected}'`);
    }
  }

  if (pkg.scripts !== undefined && (!isPlainObject(pkg.scripts) || Object.keys(pkg.scripts).length > 0)) {
    throw new Error('Refusing tarball declaring package.json scripts');
  }
  if (pkg.directories !== undefined && (!isPlainObject(pkg.directories) || Object.keys(pkg.directories).length > 0)) {
    throw new Error('Refusing tarball declaring non-empty package.json directories field');
  }
  for (const field of FORBIDDEN_FIELDS) {
    if (pkg[field] !== undefined && pkg[field] !== false) {
      throw new Error(`Refusing tarball declaring forbidden package.json field '${field}'`);
    }
  }

  if (pkg.dependencies !== undefined && !isPlainObject(pkg.dependencies)) {
    throw new Error('Refusing tarball with malformed package.json dependencies field');
  }
  for (const [dep, spec] of Object.entries(pkg.dependencies || {})) {
    if (dep !== 'tslib') {
      throw new Error("Refusing tarball with unexpected runtime dependency (only 'tslib' allowed)");
    }
    const cleanRange = semverRange(spec, 'dependencies.tslib');
    if (cleanRange.includes('-')) throw new Error(`Refusing tarball with prerelease tslib range '${cleanRange}'`);
  }

  if (pkg.peerDependencies !== undefined && !isPlainObject(pkg.peerDependencies)) {
    throw new Error('Refusing tarball with malformed package.json peerDependencies field');
  }
  for (const [peer, spec] of Object.entries(pkg.peerDependencies || {})) {
    if (peer !== '@angular/material') {
      throw new Error("Refusing tarball with unexpected peerDependency (only '@angular/material' allowed)");
    }
    semverRangeUnion(spec, 'peerDependencies.@angular/material', { allowPrerelease: false });
  }

  return cleanVersion;
}

const isMain =
  process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
if (isMain) {
  try {
    const version = verifyTarball(process.env['TGZ_PATH'] || '', process.env['EXPECTED_VERSION'] || '');
    process.stdout.write(`${version}\n`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
