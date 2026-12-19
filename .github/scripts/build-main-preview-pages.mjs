#!/usr/bin/env node
/**
 * Assembles an atomic GitHub Pages artifact for the main repository that preserves
 * the live `master` demo at `/` while placing a pre-built, symlink-checked
 * candidate demo under `/<SUBPATH>/`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { assertNoSymlinks, filePath, subpath } from './validate.mjs';

const masterDir = filePath(process.env['MASTER_DIR'] || '', 'MASTER_DIR');
const candidateDistDir = filePath(process.env['CANDIDATE_DIST_DIR'] || '', 'CANDIDATE_DIST_DIR');
const sub = subpath(process.env['SUBPATH'] || '', 'SUBPATH');
const outDir = filePath(process.env['OUT_DIR'] || path.join(process.cwd(), 'pages-site'), 'OUT_DIR');

const candidateIndex = path.join(candidateDistDir, 'index.html');
if (!fs.existsSync(candidateIndex) || !fs.lstatSync(candidateIndex).isFile()) {
  console.error(`::error::Expected regular index.html inside CANDIDATE_DIST_DIR (${candidateDistDir})`);
  process.exit(1);
}
assertNoSymlinks(candidateDistDir, 'CANDIDATE_DIST_DIR');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, sub), { recursive: true });

console.log('Building production master demo for /ngx-mat-select-search/ ...');
execFileSync('npm', ['ci'], { cwd: masterDir, stdio: 'inherit' });
execFileSync('npm', ['run', 'build.ci'], { cwd: masterDir, stdio: 'inherit' });
fs.cpSync(path.join(masterDir, 'dist', 'browser'), outDir, { recursive: true });

console.log(`Copying pre-built candidate demo into /ngx-mat-select-search/${sub}/ ...`);
fs.cpSync(candidateDistDir, path.join(outDir, sub), { recursive: true });
console.log(`Combined GitHub Pages site ready at ${outDir} (root=/ and preview=/${sub}/)`);
