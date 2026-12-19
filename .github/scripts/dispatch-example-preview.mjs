#!/usr/bin/env node
/**
 * Dispatches `preview-and-e2e.yml` on `bithost-gmbh/ngx-mat-select-search-example`
 * to deploy an online GitHub Pages preview under `/<SUBPATH>/` and run live
 * Playwright E2E against it, polling until completion.
 *
 * Security:
 *   Must ONLY run from a clean, trusted job whose scripts were checked out from
 *   `master` (never from an untrusted PR head) so PR code cannot access `EXAMPLE_REPO_TOKEN`.
 */
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { digits, gitRef, hexSha, httpsUrl, semver, subpath, writeOutputs } from './validate.mjs';

const token = process.env['EXAMPLE_REPO_TOKEN'] || '';
if (!token) {
  writeOutputs({ online_deployed: 'false' });
  console.log('::notice::EXAMPLE_REPO_TOKEN is not configured; falling back to local Playwright E2E.');
  process.exit(0);
}

const libRef = gitRef(process.env['LIB_REF'] || '', 'LIB_REF');
const expectedSha = process.env['EXPECTED_SHA'] ? hexSha(process.env['EXPECTED_SHA'], 'EXPECTED_SHA') : '';
const expectedVersion = process.env['EXPECTED_VERSION']
  ? semver(process.env['EXPECTED_VERSION'], 'EXPECTED_VERSION', { allowBuild: false })
  : '';
const sub = subpath(process.env['SUBPATH'] || 'prerelease', 'SUBPATH');

const exampleRepo = 'bithost-gmbh/ngx-mat-select-search-example';
const ghEnv = { ...process.env, GH_TOKEN: token };
const startedAt = new Date(Date.now() - 5000).toISOString().replace(/\.\d{3}Z$/, 'Z');

execFileSync(
  'gh',
  [
    'workflow',
    'run',
    'preview-and-e2e.yml',
    '-R',
    exampleRepo,
    '--ref',
    'master',
    '-f',
    `lib_ref=${libRef}`,
    '-f',
    `expected_sha=${expectedSha}`,
    '-f',
    `expected_version=${expectedVersion}`,
    '-f',
    `subpath=${sub}`,
    '-f',
    'deploy_pages=true',
  ],
  { stdio: 'inherit', env: ghEnv }
);

const expectedTitle = `Preview & E2E (${sub} @ ${expectedSha || libRef})`;
let runId = '';

for (let i = 0; i < 24; i++) {
  await delay(5000);
  let data;
  try {
    const raw = execFileSync(
      'gh',
      ['api', '--', `repos/${exampleRepo}/actions/workflows/preview-and-e2e.yml/runs?event=workflow_dispatch&per_page=10`],
      { encoding: 'utf8', env: ghEnv }
    );
    data = JSON.parse(raw);
  } catch {
    continue;
  }
  const recent = Array.isArray(data?.workflow_runs)
    ? data.workflow_runs.filter((r) => typeof r?.created_at === 'string' && r.created_at >= startedAt)
    : [];
  const match =
    recent.find((r) => r.display_title === expectedTitle) ||
    (recent.some((r) => String(r.display_title || '').startsWith('Preview & E2E (')) ? null : recent[0]);
  if (match && typeof match.id === 'number') {
    runId = digits(String(match.id), 'RUN_ID', { maxLen: 20, positive: true });
    break;
  }
}

if (!runId) {
  console.error(`::error::Timed out waiting for preview-and-e2e.yml run to appear in ${exampleRepo}`);
  process.exit(1);
}

const runUrl = httpsUrl(`https://github.com/${exampleRepo}/actions/runs/${runId}`, 'RUN_URL', {
  allowedHosts: ['github.com'],
});
const previewUrl = httpsUrl(
  `https://bithost-gmbh.github.io/ngx-mat-select-search-example/${sub}/`,
  'PREVIEW_URL',
  { allowedHosts: ['bithost-gmbh.github.io'] }
);
console.log(`Triggered preview run: ${runUrl}`);
writeOutputs({ run_url: runUrl, preview_url: previewUrl });

const checkWord = (val, name) => {
  const s = String(val ?? 'null');
  if (!/^[a-z_]{1,32}$/.test(s)) throw new Error(`Invalid ${name}`);
  return s;
};

let status = '';
let conclusion = '';
for (let i = 0; i < 90; i++) {
  const info = JSON.parse(
    execFileSync('gh', ['api', '--', `repos/${exampleRepo}/actions/runs/${runId}`], {
      encoding: 'utf8',
      env: ghEnv,
    })
  );
  status = checkWord(info.status || 'unknown', 'run_status');
  conclusion = checkWord(info.conclusion ?? 'null', 'run_conclusion');
  console.log(`Preview run status: ${status} (conclusion: ${conclusion})`);
  if (status === 'completed') break;
  await delay(10000);
}

if (status !== 'completed' || conclusion !== 'success') {
  console.error(`::error::Online preview & E2E failed (status=${status}, conclusion=${conclusion}). See ${runUrl}`);
  process.exit(1);
}

writeOutputs({ online_deployed: 'true' });
