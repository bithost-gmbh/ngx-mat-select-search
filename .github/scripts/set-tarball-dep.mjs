#!/usr/bin/env node
/**
 * Replaces the `ngx-mat-select-search` dependency in an Angular consumer app's
 * package.json with a local `file:` reference to a candidate tarball (.tgz).
 *
 * Usage:
 *   node set-tarball-dep.mjs <package-json-path> <tarball-path>
 */
import fs from 'node:fs';
import path from 'node:path';
import { sanitizeFilePath } from './sanitize.mjs';

const [rawPkgPath, rawTgzPath] = process.argv.slice(2);
if (!rawPkgPath || !rawTgzPath) {
  console.error('Usage: node set-tarball-dep.mjs <package-json-path> <tarball-path>');
  process.exit(1);
}

const pkgPath = sanitizeFilePath(rawPkgPath, 'package-json-path');
const tgzPath = sanitizeFilePath(rawTgzPath, 'tarball-path');

const resolvedPkg = sanitizeFilePath(path.resolve(pkgPath), 'resolved package-json-path');
const resolvedTgz = sanitizeFilePath(path.resolve(tgzPath), 'resolved tarball-path');

if (path.basename(resolvedPkg) !== 'package.json') {
  console.error('Refusing target file that is not package.json');
  process.exit(1);
}
if (!resolvedTgz.endsWith('.tgz')) {
  console.error('Refusing tarball path that does not end with .tgz');
  process.exit(1);
}
if (!fs.existsSync(resolvedTgz) || !fs.statSync(resolvedTgz).isFile()) {
  console.error(`Tarball not found: ${resolvedTgz}`);
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(resolvedPkg, 'utf8'));
pkg.dependencies = pkg.dependencies || {};
pkg.dependencies['ngx-mat-select-search'] = `file:${resolvedTgz}`;
fs.writeFileSync(resolvedPkg, `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`Updated ${resolvedPkg} -> ngx-mat-select-search: file:${resolvedTgz}`);
