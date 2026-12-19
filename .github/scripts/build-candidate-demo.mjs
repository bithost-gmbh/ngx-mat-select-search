#!/usr/bin/env node
/**
 * Builds the candidate PR demo app bundle under `/ngx-mat-select-search/<SUBPATH>/`
 * inside an isolated zero-secret build VM.
 */
import { execFileSync } from 'node:child_process';
import { subpath } from './validate.mjs';

const sub = subpath(process.env['SUBPATH'] || '', 'SUBPATH');
execFileSync('npm', ['ci'], { stdio: 'inherit' });
execFileSync(
  'npm',
  ['run', 'build', '--', '--progress=false', `--base-href=/ngx-mat-select-search/${sub}/`],
  { stdio: 'inherit' }
);
