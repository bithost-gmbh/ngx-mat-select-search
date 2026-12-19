#!/usr/bin/env node
/**
 * Asserts that `git rev-parse HEAD` in the current working directory matches
 * `EXPECTED_SHA` (TOCTOU guard executed before `npm ci` on candidate checkouts).
 */
import { execFileSync } from 'node:child_process';
import { hexSha } from './validate.mjs';

const expected = hexSha(process.env['EXPECTED_SHA'] || '', 'EXPECTED_SHA');
const actual = hexSha(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), 'HEAD');

if (actual !== expected) {
  console.error(`::error::Checked-out commit changed before build (expected ${expected}, got ${actual})`);
  process.exit(1);
}
console.log(`Verified HEAD matches ${expected}`);
