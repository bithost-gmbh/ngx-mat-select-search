#!/usr/bin/env node
/**
 * Verifies and installs a candidate ngx-mat-select-search `.tgz` into an
 * Angular consumer snapshot (dropping its historical lockfile so npm resolves
 * the local tarball cleanly) and runs its production AOT build.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { filePath, findTarball } from './validate.mjs';
import { verifyTarball } from './verify-tarball-safe.mjs';

const appDir = filePath(process.env['APP_DIR'] || '', 'APP_DIR');
const tgz = path.resolve(findTarball(process.env['TGZ_DIR'] || '', 'TGZ_DIR'));
verifyTarball(tgz);

const pkgPath = path.join(appDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.dependencies = pkg.dependencies || {};
pkg.dependencies['ngx-mat-select-search'] = `file:${tgz}`;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
console.log(`Updated ${pkgPath} -> ngx-mat-select-search: file:${tgz}`);

fs.rmSync(path.join(appDir, 'package-lock.json'), { force: true });
execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: appDir, stdio: 'inherit' });
execFileSync('npm', ['run', 'build'], { cwd: appDir, stdio: 'inherit' });
