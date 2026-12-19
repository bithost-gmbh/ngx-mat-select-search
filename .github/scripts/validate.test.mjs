#!/usr/bin/env node
/**
 * Unit and adversarial tests for `validate.mjs` and `verify-tarball-safe.mjs`.
 *
 * Run with:
 *   node --test .github/scripts/*.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertNoSymlinks,
  bool,
  buildStamp,
  digits,
  enumValue,
  filePath,
  findTarball,
  gitRef,
  githubLogin,
  hexSha,
  hexShaPrefix,
  httpsUrl,
  isoTimestamp,
  npmTag,
  plainText,
  port,
  relPath,
  repoSlug,
  semver,
  semverRange,
  semverRangeUnion,
  subpath,
  writeOutputs,
} from './validate.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const VERIFY_TARBALL = path.join(SCRIPT_DIR, 'verify-tarball-safe.mjs');

test('validate.mjs accepts valid domain inputs and rejects adversarial payloads', () => {
  assert.equal(digits('42', 'd', { positive: true }), '42');
  for (const bad of ['', '0', '01', '-1', '42\n', '42\0', '４２']) {
    assert.throws(() => digits(bad, 'd', { positive: true }));
  }

  assert.equal(port('4200'), 4200);
  for (const bad of ['0', '65536', '-80', '4200\n']) assert.throws(() => port(bad));

  const sha = 'A1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
  assert.equal(hexSha(sha), sha.toLowerCase());
  assert.equal(hexShaPrefix('A1B2C3D'), 'a1b2c3d');
  for (const bad of ['', 'abc123', 'g'.repeat(40), `${'a'.repeat(40)}\n`, `а${'a'.repeat(39)}`]) {
    assert.throws(() => hexSha(bad));
    assert.throws(() => hexShaPrefix(bad));
  }

  assert.equal(isoTimestamp('2026-12-19T11:00:00Z'), '2026-12-19T11:00:00Z');
  assert.equal(isoTimestamp('2026-12-19T11:00:00.123Z'), '2026-12-19T11:00:00.123Z');
  for (const bad of ['', '2026-12-19', '2026-12-19T11:00:00+00:00', '2026-12-19T11:00:00Z\n', '2026-99-99T00:00:00Z']) {
    assert.throws(() => isoTimestamp(bad));
  }

  assert.equal(repoSlug('bithost-gmbh/ngx-mat-select-search'), 'bithost-gmbh/ngx-mat-select-search');
  for (const bad of ['a', 'a/b/c', '-owner/repo', 'owner/..', 'owner/repo\n', 'owner/re..po']) {
    assert.throws(() => repoSlug(bad));
  }

  assert.equal(githubLogin('macjohnny'), 'macjohnny');
  assert.equal(githubLogin('dependabot[bot]', 'login', { allowBot: true }), 'dependabot[bot]');
  for (const bad of ['', '-bad', 'bad-', 'bad--name', 'dependabot[bot]', 'user\n']) {
    assert.throws(() => githubLogin(bad));
  }

  assert.equal(subpath('pr-657', 'sub', { lowercaseOnly: true }), 'pr-657');
  assert.equal(subpath('prerelease'), 'prerelease');
  for (const bad of ['', 'master', 'MASTER', '-bad', '_bad', 'a/b', '..', 'pr-1\n', 'PR-1']) {
    assert.throws(() => subpath(bad, 'sub', { lowercaseOnly: true }));
  }

  assert.equal(gitRef('refs/pull/657/head'), 'refs/pull/657/head');
  assert.equal(gitRef('release-please--branches--master'), 'release-please--branches--master');
  for (const bad of ['', '-flag', '/abs', 'a//b', 'a/../b', 'foo.lock', 'a@{0}', 'main\n', 'main;id']) {
    assert.throws(() => gitRef(bad));
  }

  assert.equal(semver('9.1.0'), '9.1.0');
  assert.equal(semver('9.2.0-rc.1+build.01'), '9.2.0-rc.1+build.01');
  assert.throws(() => semver('9.2.0+build.1', 'v', { allowBuild: false }));
  for (const bad of ['', '1.2', '01.2.3', '1.2.3-01', '1.2.3-', '9.1.0\n', '9.1.0\0']) {
    assert.throws(() => semver(bad));
  }

  assert.equal(semverRange('^2.9.1'), '^2.9.1');
  assert.equal(semverRange('~2.9.1'), '~2.9.1');
  assert.equal(
    semverRangeUnion('^17.0.0 || ^18.0.0 || ^22.0.0'),
    '^17.0.0 || ^18.0.0 || ^22.0.0'
  );
  for (const bad of ['', '*', 'https://evil.com/a.tgz', '^17.0.0 | ^18.0.0', '^17.0.0 || ', '^22.0.0-rc.1', ' ^17.0.0']) {
    assert.throws(() => semverRangeUnion(bad));
  }

  assert.equal(npmTag('latest'), 'latest');
  assert.equal(npmTag('next-22'), 'next-22');
  for (const bad of ['', '-tag', '.tag', 'a..b', 'tag\n', 'tag;id']) assert.throws(() => npmTag(bad));

  assert.equal(
    httpsUrl('https://bithost-gmbh.github.io/ngx-mat-select-search-example/prerelease/', 'u', {
      allowedHosts: ['bithost-gmbh.github.io'],
    }),
    'https://bithost-gmbh.github.io/ngx-mat-select-search-example/prerelease/'
  );
  assert.equal(
    httpsUrl('https://avatars.githubusercontent.com/u/42?v=4', 'u', {
      allowedHosts: ['avatars.githubusercontent.com'],
      allowSearch: true,
    }),
    'https://avatars.githubusercontent.com/u/42?v=4'
  );
  for (const bad of [
    'http://github.com/a',
    'https://evil.com/a',
    'https://user:pass@github.com/a',
    'https://github.com:443/a',
    'https://github.com/a?x=1',
    'https://github.com/a#frag',
    'https://github.com/../etc',
    'https://github.com//a',
    'https://github.com/a\n',
  ]) {
    assert.throws(() => httpsUrl(bad, 'u', { allowedHosts: ['github.com'] }));
  }

  assert.equal(relPath('package/fesm2022/ngx-mat-select-search.mjs'), 'package/fesm2022/ngx-mat-select-search.mjs');
  for (const bad of ['', '/abs', 'a//b', '../a', 'a/./b', 'a/', 'a\0b']) assert.throws(() => relPath(bad));

  assert.equal(filePath('/tmp/artifacts/pkg.tgz'), '/tmp/artifacts/pkg.tgz');
  for (const bad of ['', '-rf', '/a/../b', 'a b', 'a\nb', 'a\0b']) assert.throws(() => filePath(bad));
  assert.throws(() => filePath('/abs', 'p', { allowAbsolute: false }));

  assert.equal(plainText('Angular Compatibility Matrix'), 'Angular Compatibility Matrix');
  for (const bad of ['', ' lead', 'trail ', 'bad\nline', 'bad;cmd']) assert.throws(() => plainText(bad));

  assert.equal(enumValue('publish', 'm', ['publish', 'sync-example']), 'publish');
  assert.throws(() => enumValue('preview', 'm', ['publish', 'sync-example']));

  assert.equal(buildStamp('123456789-1'), '123456789-1');
  for (const bad of ['', '0-1', '123-0', '123-1-2', '123-1\n']) assert.throws(() => buildStamp(bad));

  assert.equal(bool('true'), 'true');
  assert.throws(() => bool('yes'));
});

test('writeOutputs, findTarball, and assertNoSymlinks enforce safety invariants', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'validate-helpers-test-'));
  try {
    const outFile = path.join(tmpDir, 'github_output');
    writeOutputs({ foo_bar: '123', baz: 'ok' }, { outputFile: outFile, required: true });
    assert.equal(fs.readFileSync(outFile, 'utf8'), 'foo_bar=123\nbaz=ok\n');
    assert.throws(() => writeOutputs({ bad_val: 'a\nb' }, { outputFile: outFile }));
    assert.throws(() => writeOutputs({ 'BAD-KEY': 'x' }, { outputFile: outFile }));

    const tgzDir = path.join(tmpDir, 'pkgs');
    fs.mkdirSync(tgzDir);
    fs.writeFileSync(path.join(tgzDir, 'ngx-mat-select-search-9.1.0.tgz'), 'stub');
    assert.equal(findTarball(tgzDir), path.join(tgzDir, 'ngx-mat-select-search-9.1.0.tgz'));

    const cleanDir = path.join(tmpDir, 'clean');
    fs.mkdirSync(path.join(cleanDir, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(cleanDir, 'sub', 'a.txt'), 'ok');
    assert.doesNotThrow(() => assertNoSymlinks(cleanDir));

    fs.symlinkSync('/etc/hosts', path.join(cleanDir, 'sub', 'link'));
    assert.throws(() => assertNoSymlinks(cleanDir));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('verify-tarball-safe.mjs accepts valid library tarball and rejects malicious tarballs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-tarball-test-'));
  const buildTarball = (name, mutate) => {
    const root = path.join(tmpDir, name);
    const pkgDir = path.join(root, 'package');
    fs.mkdirSync(path.join(pkgDir, 'fesm2022'), { recursive: true });
    fs.writeFileSync(
      path.join(pkgDir, 'package.json'),
      JSON.stringify({
        name: 'ngx-mat-select-search',
        version: '9.1.0',
        dependencies: { tslib: '^2.9.1' },
        peerDependencies: { '@angular/material': '^17.0.0 || ^18.0.0 || ^22.0.0' },
        directories: {},
      })
    );
    fs.writeFileSync(path.join(pkgDir, 'fesm2022', 'ngx-mat-select-search.mjs'), 'export {};\n');
    if (mutate) mutate(pkgDir);
    const tgz = path.join(tmpDir, `${name}.tgz`);
    execFileSync('tar', ['-czf', tgz, '-C', root, 'package']);
    return tgz;
  };

  try {
    const goodTgz = buildTarball('good');
    assert.equal(
      execFileSync('node', [VERIFY_TARBALL], {
        env: { ...process.env, TGZ_PATH: goodTgz, EXPECTED_VERSION: '9.1.0' },
        encoding: 'utf8',
      }),
      '9.1.0\n'
    );

    const badCases = [
      buildTarball('symlink', (d) => fs.symlinkSync('/etc/passwd', path.join(d, 'fesm2022', 'evil.mjs'))),
      buildTarball('unexpected', (d) => fs.writeFileSync(path.join(d, 'evil.sh'), '#!/bin/sh\n')),
      buildTarball('scripts', (d) =>
        fs.writeFileSync(
          path.join(d, 'package.json'),
          JSON.stringify({ name: 'ngx-mat-select-search', version: '9.1.0', scripts: { postinstall: 'id' } })
        )
      ),
      buildTarball('extra-dep', (d) =>
        fs.writeFileSync(
          path.join(d, 'package.json'),
          JSON.stringify({ name: 'ngx-mat-select-search', version: '9.1.0', dependencies: { tslib: '^2.9.1', evil: '1.0.0' } })
        )
      ),
      buildTarball('evil-peer', (d) =>
        fs.writeFileSync(
          path.join(d, 'package.json'),
          JSON.stringify({
            name: 'ngx-mat-select-search',
            version: '9.1.0',
            peerDependencies: { '@angular/material': 'https://evil.example/a.tgz' },
          })
        )
      ),
      buildTarball('forbidden-schematics', (d) =>
        fs.writeFileSync(
          path.join(d, 'package.json'),
          JSON.stringify({ name: 'ngx-mat-select-search', version: '9.1.0', schematics: './fesm2022/a.json' })
        )
      ),
      buildTarball('forbidden-directories', (d) =>
        fs.writeFileSync(
          path.join(d, 'package.json'),
          JSON.stringify({ name: 'ngx-mat-select-search', version: '9.1.0', directories: { bin: 'fesm2022' } })
        )
      ),
    ];

    for (const tgz of badCases) {
      assert.throws(() =>
        execFileSync('node', [VERIFY_TARBALL], { env: { ...process.env, TGZ_PATH: tgz }, stdio: 'pipe' })
      );
    }

    // Duplicate tar entry path (shadowing attack)
    const dupRoot = path.join(tmpDir, 'dup-entry');
    const dupPkg = path.join(dupRoot, 'package');
    fs.mkdirSync(path.join(dupPkg, 'fesm2022'), { recursive: true });
    fs.writeFileSync(path.join(dupPkg, 'package.json'), JSON.stringify({ name: 'ngx-mat-select-search', version: '9.1.0' }));
    fs.writeFileSync(path.join(dupPkg, 'fesm2022', 'ngx-mat-select-search.mjs'), 'export {};\n');
    const dupTar = path.join(tmpDir, 'dup.tar');
    const dupTgz = path.join(tmpDir, 'dup.tgz');
    execFileSync('tar', ['-cf', dupTar, '-C', dupRoot, 'package']);
    execFileSync('tar', ['-rf', dupTar, '-C', dupRoot, 'package/fesm2022/ngx-mat-select-search.mjs']);
    execFileSync('gzip', ['-c', dupTar], { stdio: ['ignore', fs.openSync(dupTgz, 'w'), 'pipe'] });
    assert.throws(() =>
      execFileSync('node', [VERIFY_TARBALL], { env: { ...process.env, TGZ_PATH: dupTgz }, stdio: 'pipe' })
    );

    // EXPECTED_VERSION mismatch / newline injection
    assert.throws(() =>
      execFileSync('node', [VERIFY_TARBALL], {
        env: { ...process.env, TGZ_PATH: goodTgz, EXPECTED_VERSION: '9.1.0\nfoo=bar' },
        stdio: 'pipe',
      })
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
