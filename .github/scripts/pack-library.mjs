#!/usr/bin/env node
/**
 * Builds the Angular library (`ng-packagr` -> `dist-lib/`) and packs it into
 * a `.tgz` tarball, writing validated `version` and `tgz_path` to `GITHUB_OUTPUT`.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { filePath, findTarball, semver, writeOutputs } from './validate.mjs';

const outputDir = filePath(
  process.env['OUTPUT_DIR'] || path.join(process.cwd(), 'artifacts'),
  'OUTPUT_DIR'
);
fs.mkdirSync(outputDir, { recursive: true });

execFileSync('npm', ['run', 'build-lib'], { stdio: 'inherit' });
execFileSync('npm', ['pack', '--pack-destination', outputDir], {
  cwd: path.join(process.cwd(), 'dist-lib'),
  stdio: 'inherit',
});

const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'dist-lib', 'package.json'), 'utf8'));
const version = semver(pkg.version, 'dist-lib/package.json version', { allowBuild: false });
const tgzPath = findTarball(outputDir, 'OUTPUT_DIR');

console.log(`Packed ngx-mat-select-search@${version} -> ${tgzPath}`);
writeOutputs({ version, tgz_path: tgzPath });
