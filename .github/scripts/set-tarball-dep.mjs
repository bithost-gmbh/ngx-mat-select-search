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

const [pkgPath, tgzPath] = process.argv.slice(2);
if (!pkgPath || !tgzPath) {
  console.error('Usage: node set-tarball-dep.mjs <package-json-path> <tarball-path>');
  process.exit(1);
}

const resolvedPkg = path.resolve(pkgPath);
const resolvedTgz = path.resolve(tgzPath);
if (!fs.existsSync(resolvedTgz)) {
  console.error(`Tarball not found: ${resolvedTgz}`);
  process.exit(1);
}

const pkg = JSON.parse(fs.readFileSync(resolvedPkg, 'utf8'));
pkg.dependencies = pkg.dependencies || {};
pkg.dependencies['ngx-mat-select-search'] = `file:${resolvedTgz}`;
fs.writeFileSync(resolvedPkg, `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`Updated ${resolvedPkg} -> ngx-mat-select-search: file:${resolvedTgz}`);
