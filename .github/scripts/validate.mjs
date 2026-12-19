/**
 * Zero-dependency input validation and CI output helpers.
 * Uses strict anchored ASCII regexes that fail closed on NUL, CR/LF, control
 * chars, non-ASCII, traversal (`..`), leading `-` flags, and disallowed hosts.
 */
import fs from 'node:fs';
import path from 'node:path';

const fail = (name, reason) => { throw new Error(`Invalid ${name}: ${reason}`); };

const check = (raw, name, re, reason, min = 1, max = 256) => {
  if (typeof raw !== 'string') fail(name, `expected string, got ${typeof raw}`);
  if (raw.length < min || raw.length > max) fail(name, `length ${raw.length} outside [${min}, ${max}]`);
  if (re && !re.test(raw)) fail(name, reason);
  return raw;
};

export const digits = (raw, name = 'digits', { minLen = 1, maxLen = 20, positive = false } = {}) => {
  const s = check(raw, name, /^[0-9]+$/, 'expected ASCII digits', minLen, maxLen);
  if (positive && s.startsWith('0')) fail(name, 'must be a positive integer without leading zeros');
  return s;
};

export const port = (raw, name = 'port') => {
  const n = Number(digits(raw, name, { maxLen: 5, positive: true }));
  if (!Number.isInteger(n) || n < 1 || n > 65535) fail(name, 'out of range 1..65535');
  return n;
};

export const hexSha = (raw, name = 'sha') =>
  check(raw, name, /^[0-9a-fA-F]{40}$/, 'expected 40-char hex SHA', 40, 40).toLowerCase();

export const hexShaPrefix = (raw, name = 'sha_prefix', { minLen = 7, maxLen = 40 } = {}) =>
  check(raw, name, /^[0-9a-fA-F]+$/, 'expected hex SHA prefix', minLen, maxLen).toLowerCase();

export const isoTimestamp = (raw, name = 'timestamp') => {
  const s = check(raw, name, /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{3})?Z$/, 'malformed UTC ISO-8601', 20, 24);
  if (!Number.isFinite(Date.parse(s))) fail(name, 'invalid calendar timestamp');
  return s;
};

export const repoSlug = (raw, name = 'repository') => {
  const s = check(raw, name, /^[A-Za-z0-9._-]{1,39}\/[A-Za-z0-9._-]{1,100}$/, 'expected owner/repo', 3, 140);
  if (s.split('/').some((seg) => seg.startsWith('-') || seg.startsWith('.') || seg.endsWith('.') || seg.includes('..'))) {
    fail(name, 'disallowed owner/repo segment');
  }
  return s;
};

export const githubLogin = (raw, name = 'login', { allowBot = false } = {}) => {
  const s = check(raw, name, null, '', 1, allowBot ? 44 : 39);
  const base = allowBot && s.endsWith('[bot]') ? s.slice(0, -5) : s;
  check(base, name, /^[A-Za-z0-9](?:-?[A-Za-z0-9])*$/, 'invalid GitHub login', 1, 39);
  return s;
};

export const subpath = (raw, name = 'subpath', { lowercaseOnly = false, forbidMaster = true } = {}) => {
  const re = lowercaseOnly ? /^[a-z0-9][a-z0-9_-]{0,63}$/ : /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
  const s = check(raw, name, re, 'invalid subpath', 1, 64);
  if (forbidMaster && s.toLowerCase() === 'master') fail(name, "'master' is reserved");
  return s;
};

export const gitRef = (raw, name = 'git_ref') => {
  const s = check(raw, name, /^[A-Za-z0-9._/-]+$/, 'invalid git ref', 1, 256);
  if (s.startsWith('-') || s.startsWith('/') || s.endsWith('/') || s.includes('//')) fail(name, 'disallowed ref syntax');
  if (s.split('/').some((seg) => seg.startsWith('.') || seg.endsWith('.') || seg.includes('..') || seg.endsWith('.lock'))) {
    fail(name, 'disallowed ref segment');
  }
  return s;
};

const SEMVER_RE = /^(?:0|[1-9][0-9]{0,9})\.(?:0|[1-9][0-9]{0,9})\.(?:0|[1-9][0-9]{0,9})(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

export const semver = (raw, name = 'semver', { allowBuild = true } = {}) => {
  const s = check(raw, name, SEMVER_RE, 'invalid SemVer 2.0.0', 5, 128);
  const plus = s.indexOf('+');
  if (!allowBuild && plus !== -1) fail(name, 'build metadata not allowed');
  const noBuild = plus === -1 ? s : s.slice(0, plus);
  const dash = noBuild.indexOf('-');
  if (dash !== -1 && noBuild.slice(dash + 1).split('.').some((p) => /^0[0-9]+$/.test(p))) {
    fail(name, 'numeric prerelease identifier has leading zero');
  }
  return s;
};

export const semverRange = (raw, name = 'semver_range') => {
  const s = check(raw, name, null, '', 5, 129);
  semver(s[0] === '^' || s[0] === '~' ? s.slice(1) : s, name, { allowBuild: false });
  return s;
};

export const semverRangeUnion = (raw, name = 'semver_range_union', { allowPrerelease = false, maxTerms = 20 } = {}) => {
  const s = check(raw, name, /^[0-9A-Za-z.^~ |-]+$/, 'invalid semver range union', 5, 512);
  if (s !== s.trim()) fail(name, 'leading/trailing whitespace forbidden');
  const terms = s.split('||');
  if (terms.length > maxTerms) fail(name, `too many terms (max ${maxTerms})`);
  return terms.map((term) => {
    const t = term.trim();
    if (!t || t.includes('|')) fail(name, 'malformed union term');
    const clean = semverRange(t, name);
    if (!allowPrerelease && clean.includes('-')) fail(name, 'prerelease range forbidden');
    return clean;
  }).join(' || ');
};

export const npmTag = (raw, name = 'npm_tag') => {
  const s = check(raw, name, /^[A-Za-z0-9._-]+$/, 'invalid npm dist-tag', 1, 128);
  if (s.startsWith('-') || s.startsWith('.') || s.endsWith('.') || s.includes('..')) fail(name, 'disallowed tag');
  return s;
};

export const httpsUrl = (raw, name = 'url', { allowedHosts, allowSearch = false } = {}) => {
  if (!Array.isArray(allowedHosts) || allowedHosts.length === 0) fail(name, 'allowedHosts required');
  const hosts = new Set(allowedHosts.map((h) => check(String(h).toLowerCase(), `${name}.allowedHost`, /^[a-z0-9.-]+$/, 'invalid host', 1, 253)));
  const s = check(raw, name, allowSearch ? /^https:\/\/[A-Za-z0-9._~/?=&-]+$/ : /^https:\/\/[A-Za-z0-9._~/-]+$/, 'invalid https URL', 9, 2048);
  if (s.includes('..') || s.includes('/./') || s.endsWith('/.')) fail(name, 'disallowed dot-segment');
  let u;
  try { u = new URL(s); } catch { fail(name, 'malformed URL'); }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash || !hosts.has(host)) fail(name, 'disallowed URL host or components');
  if (u.pathname.includes('//') || u.pathname.split('/').some((seg) => seg === '.' || seg === '..')) fail(name, 'disallowed URL pathname');
  if (u.search && (!allowSearch || !/^\?[A-Za-z0-9._=&-]+$/.test(u.search))) fail(name, 'disallowed URL query');
  const clean = `https://${host}${u.pathname}${u.search}`;
  if (s.toLowerCase() !== clean.toLowerCase() && `${s.toLowerCase()}/` !== clean.toLowerCase()) fail(name, 'URL normalization mismatch');
  return clean;
};

export const relPath = (raw, name = 'rel_path', { allowTrailingSlash = false, maxLen = 512 } = {}) => {
  const s = check(raw, name, /^[A-Za-z0-9._/-]+$/, 'invalid relative path', 1, maxLen);
  if (s.startsWith('/') || s.includes('//')) fail(name, 'disallowed leading or empty segment');
  const body = s.endsWith('/') ? (allowTrailingSlash ? s.slice(0, -1) : fail(name, 'trailing slash forbidden')) : s;
  if (!body || body.split('/').some((seg) => seg === '.' || seg === '..')) fail(name, 'disallowed dot segment');
  return s;
};

export const filePath = (raw, name = 'path', { allowAbsolute = true, maxLen = 512 } = {}) => {
  const s = check(raw, name, /^[A-Za-z0-9._/@+-]+$/, 'invalid file path', 1, maxLen);
  if (s.startsWith('-') || (!allowAbsolute && s.startsWith('/')) || s.split('/').includes('..')) fail(name, 'disallowed file path');
  return s;
};

export const plainText = (raw, name = 'text', { minLen = 1, maxLen = 128 } = {}) => {
  const s = check(raw, name, /^[A-Za-z0-9 ._-]+$/, 'invalid plain text', minLen, maxLen);
  if (s !== s.trim()) fail(name, 'leading/trailing whitespace forbidden');
  return s;
};

export const enumValue = (raw, name, allowed) =>
  typeof raw === 'string' && allowed.includes(raw) ? raw : fail(name, 'value not in allowlist');

export const buildStamp = (raw, name = 'build_stamp') =>
  check(raw, name, /^[1-9][0-9]{0,19}-[1-9][0-9]{0,9}$/, 'expected <run_id>-<run_attempt>', 3, 31);

export const bool = (raw, name = 'bool') => enumValue(raw, name, ['true', 'false']);

export const writeOutputs = (map, { outputFile = process.env['GITHUB_OUTPUT'] || '', required = false } = {}) => {
  if (!outputFile) { if (required) fail('GITHUB_OUTPUT', 'must be set'); return; }
  const target = filePath(outputFile, 'GITHUB_OUTPUT');
  const lines = Object.entries(map).map(([k, v]) => {
    const key = check(k, 'output_key', /^[a-z0-9_]{1,64}$/, 'invalid output key', 1, 64);
    const val = String(v);
    if (/[\0\r\n]/.test(val)) fail(key, 'output value contains control chars');
    return `${key}=${val}`;
  });
  if (lines.length > 0) fs.appendFileSync(target, `${lines.join('\n')}\n`);
};

export const findTarball = (dir, name = 'TGZ_DIR') => {
  const cleanDir = filePath(dir, name);
  const entry = fs.readdirSync(cleanDir).sort().find((f) => f.endsWith('.tgz'));
  if (!entry) fail(name, 'no .tgz tarball found');
  check(entry, 'tarball', /^[A-Za-z0-9_][A-Za-z0-9._-]{0,123}\.tgz$/, 'invalid .tgz filename', 5, 128);
  if (entry.includes('..')) fail('tarball', "'..' forbidden in filename");
  const full = filePath(path.join(cleanDir, entry), 'tarball');
  if (!fs.lstatSync(full).isFile()) fail('tarball', 'expected regular .tgz file');
  return full;
};

export const assertNoSymlinks = (dir, name = 'dir') => {
  if (fs.lstatSync(dir).isSymbolicLink()) fail(name, 'refusing symbolic link');
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) fail(name, 'refusing directory containing symbolic links');
    if (entry.isDirectory()) assertNoSymlinks(path.join(dir, entry.name), name);
  }
};
