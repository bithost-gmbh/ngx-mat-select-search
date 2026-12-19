/**
 * Zero-dependency copy-by-allowlist input sanitization library for CI scripts.
 *
 * Security model (de-tainting by character-by-character reconstruction):
 *   - Every sanitizer reconstructs its output strictly by copying canonical
 *     character literals out of immutable lookup Maps — never returning slices
 *     of untrusted input or relying on regex tests alone.
 *   - Fails closed on any disallowed byte or code unit (including NUL `\0`,
 *     CR/LF, C0/C1 control characters, non-ASCII, Unicode homoglyphs/surrogates,
 *     whitespace, and shell metacharacters) without echoing raw untrusted input
 *     in error messages.
 */

/**
 * Builds an immutable Map mapping each explicitly allowed printable ASCII
 * character literal to itself.
 *
 * @param {string} allowedAsciiChars
 * @returns {Map<string, string>}
 */
export function makeCharMap(allowedAsciiChars) {
  if (typeof allowedAsciiChars !== 'string' || allowedAsciiChars.length === 0) {
    throw new Error('Allowed character set must be a non-empty string');
  }
  const map = new Map();
  for (let i = 0; i < allowedAsciiChars.length; i++) {
    const ch = allowedAsciiChars.charAt(i);
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code > 0x7e) {
      throw new Error(`Refusing non-printable-ASCII char 0x${code.toString(16)} in allowlist`);
    }
    map.set(ch, ch);
  }
  for (const method of ['set', 'delete', 'clear']) {
    Object.defineProperty(map, method, {
      value() {
        throw new TypeError(`Cannot call ${method}() on an immutable character map`);
      },
      writable: false,
      configurable: false,
    });
  }
  return Object.freeze(map);
}

const DIGITS = '0123456789';
const LOWER = 'abcdefghijklmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ALNUM = `${DIGITS}${UPPER}${LOWER}`;

export const CHAR_MAPS = Object.freeze({
  DIGITS: makeCharMap(DIGITS),
  HEX: makeCharMap(`${DIGITS}abcdefABCDEF`),
  LOWER_HEX: makeCharMap(`${DIGITS}abcdef`),
  LOGIN: makeCharMap(`${ALNUM}-`),
  REPO_SEGMENT: makeCharMap(`${ALNUM}._-`),
  SUBPATH: makeCharMap(`${ALNUM}_-`),
  SUBPATH_LOWER: makeCharMap(`${DIGITS}${LOWER}_-`),
  GIT_REF_SEGMENT: makeCharMap(`${ALNUM}._-`),
  SEMVER: makeCharMap(`${ALNUM}.+-`),
  SEMVER_NO_BUILD: makeCharMap(`${ALNUM}.-`),
  SEMVER_IDENT: makeCharMap(`${ALNUM}-`),
  NPM_TAG: makeCharMap(`${ALNUM}._-`),
  NPM_PKG_NAME: makeCharMap(`${DIGITS}${LOWER}._-`),
  NPM_SCOPED_PKG_NAME: makeCharMap(`${DIGITS}${LOWER}@/._-`),
  PATH_SEGMENT: makeCharMap(`${ALNUM}._-`),
  FILE_PATH: makeCharMap(`${ALNUM}._/@+-`),
  PLAIN_TEXT: makeCharMap(`${ALNUM} ._-`),
  HOST: makeCharMap(`${DIGITS}${LOWER}.-`),
  URL_NO_QUERY: makeCharMap(`${ALNUM}._~:/-`),
  URL_WITH_QUERY: makeCharMap(`${ALNUM}._~:/?=&-`),
  URL_PATH: makeCharMap(`${ALNUM}._~/-`),
  URL_QUERY: makeCharMap(`${ALNUM}?._=&-`),
});

const HEX_LOWER_MAP = (() => {
  const map = new Map();
  for (const ch of `${DIGITS}abcdef`) {
    map.set(ch, ch);
  }
  map.set('A', 'a');
  map.set('B', 'b');
  map.set('C', 'c');
  map.set('D', 'd');
  map.set('E', 'e');
  map.set('F', 'f');
  for (const method of ['set', 'delete', 'clear']) {
    Object.defineProperty(map, method, {
      value() {
        throw new TypeError(`Cannot call ${method}() on an immutable character map`);
      },
      writable: false,
      configurable: false,
    });
  }
  return Object.freeze(map);
})();

const RANGE_PREFIX_MAP = makeCharMap('^~');

/**
 * Copies every character of `raw` through `allowedMap`, failing closed on any
 * character not present in the map or any length outside `[minLen, maxLen]`.
 *
 * @param {unknown} raw
 * @param {Map<string, string>} allowedMap
 * @param {{ name?: string, minLen?: number, maxLen?: number }} [options]
 * @returns {string}
 */
export function copyAllowedChars(
  raw,
  allowedMap,
  { name = 'input', minLen = 1, maxLen = 256 } = {}
) {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${name}: expected string, got ${typeof raw}`);
  }
  if (raw.length < minLen || raw.length > maxLen) {
    throw new Error(
      `Invalid ${name}: length ${raw.length} outside allowed range [${minLen}, ${maxLen}]`
    );
  }
  const copied = new Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charAt(i);
    const canonical = allowedMap.get(ch);
    if (canonical === undefined) {
      const hex = raw.charCodeAt(i).toString(16).padStart(4, '0');
      throw new Error(`Invalid ${name}: disallowed character at index ${i} (0x${hex})`);
    }
    copied[i] = canonical;
  }
  const clean = copied.join('');
  if (clean.length !== raw.length || clean !== raw) {
    throw new Error(`Invalid ${name}: canonical reconstruction mismatch`);
  }
  return clean;
}

/**
 * Copies ASCII decimal digits (`0-9`) only.
 *
 * @param {unknown} raw
 * @param {string} [name='digits']
 * @param {{ minLen?: number, maxLen?: number, positive?: boolean }} [options]
 * @returns {string}
 */
export function sanitizeDigits(
  raw,
  name = 'digits',
  { minLen = 1, maxLen = 20, positive = false } = {}
) {
  const clean = copyAllowedChars(raw, CHAR_MAPS.DIGITS, { name, minLen, maxLen });
  if (positive && (clean === '0' || clean.startsWith('0'))) {
    throw new Error(`Invalid ${name}: must be a positive integer without leading zeros`);
  }
  return clean;
}

/**
 * Validates and copies a TCP port number (`1..65535`).
 *
 * @param {unknown} raw
 * @param {string} [name='port']
 * @returns {number}
 */
export function sanitizePort(raw, name = 'port') {
  const clean = sanitizeDigits(raw, name, { minLen: 1, maxLen: 5, positive: true });
  const port = Number(clean);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid ${name}: port out of range 1..65535`);
  }
  return port;
}

/**
 * Validates an exact 40-char ASCII hex SHA and canonicalizes it to lowercase `0-9a-f`.
 *
 * @param {unknown} raw
 * @param {string} [name='sha']
 * @returns {string}
 */
export function sanitizeHexSha(raw, name = 'sha') {
  const copied = copyAllowedChars(raw, CHAR_MAPS.HEX, { name, minLen: 40, maxLen: 40 });
  const lower = new Array(40);
  for (let i = 0; i < 40; i++) {
    const mapped = HEX_LOWER_MAP.get(copied.charAt(i));
    if (mapped === undefined) {
      throw new Error(`Invalid ${name}: disallowed hex character at index ${i}`);
    }
    lower[i] = mapped;
  }
  const clean = lower.join('');
  if (clean.length !== 40) {
    throw new Error(`Invalid ${name}: canonical SHA length mismatch`);
  }
  return clean;
}

/**
 * Validates a hex commit SHA prefix (default 7..40 chars) and canonicalizes it
 * to lowercase `0-9a-f`.
 *
 * @param {unknown} raw
 * @param {string} [name='sha_prefix']
 * @param {{ minLen?: number, maxLen?: number }} [options]
 * @returns {string}
 */
export function sanitizeHexShaPrefix(
  raw,
  name = 'sha_prefix',
  { minLen = 7, maxLen = 40 } = {}
) {
  const copied = copyAllowedChars(raw, CHAR_MAPS.HEX, { name, minLen, maxLen });
  const lower = new Array(copied.length);
  for (let i = 0; i < copied.length; i++) {
    const mapped = HEX_LOWER_MAP.get(copied.charAt(i));
    if (mapped === undefined) {
      throw new Error(`Invalid ${name}: disallowed hex character at index ${i}`);
    }
    lower[i] = mapped;
  }
  const clean = lower.join('');
  if (clean.length !== copied.length) {
    throw new Error(`Invalid ${name}: canonical SHA prefix length mismatch`);
  }
  return clean;
}

const ISO_TS_CHAR_MAP = makeCharMap(`${DIGITS}-:TZ.`);

/**
 * Validates and reconstructs a strict UTC ISO-8601 timestamp (`YYYY-MM-DDTHH:MM:SS(.sss)?Z`).
 *
 * @param {unknown} raw
 * @param {string} [name='timestamp']
 * @returns {string}
 */
export function sanitizeIsoTimestamp(raw, name = 'timestamp') {
  const clean = copyAllowedChars(raw, ISO_TS_CHAR_MAP, { name, minLen: 20, maxLen: 24 });
  if (
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{3})?Z$/.test(clean) ||
    !Number.isFinite(Date.parse(clean))
  ) {
    throw new Error(`Invalid ${name}: malformed UTC ISO-8601 timestamp`);
  }
  return clean;
}

/**
 * Validates and reconstructs a GitHub `owner/repo` slug.
 *
 * @param {unknown} raw
 * @param {string} [name='repository']
 * @returns {string}
 */
export function sanitizeRepoSlug(raw, name = 'repository') {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${name}: expected string, got ${typeof raw}`);
  }
  if (raw.length < 3 || raw.length > 201) {
    throw new Error(`Invalid ${name}: length ${raw.length} outside allowed range [3, 201]`);
  }
  const parts = raw.split('/');
  if (parts.length !== 2) {
    throw new Error(`Invalid ${name}: expected exact owner/repo format`);
  }
  const cleanOwner = copyAllowedChars(parts[0], CHAR_MAPS.REPO_SEGMENT, {
    name: `${name}.owner`,
    minLen: 1,
    maxLen: 39,
  });
  const cleanRepo = copyAllowedChars(parts[1], CHAR_MAPS.REPO_SEGMENT, {
    name: `${name}.repo`,
    minLen: 1,
    maxLen: 100,
  });
  for (const [label, seg] of [
    [`${name}.owner`, cleanOwner],
    [`${name}.repo`, cleanRepo],
  ]) {
    if (
      seg === '.' ||
      seg === '..' ||
      seg.includes('..') ||
      seg.startsWith('-') ||
      seg.startsWith('.') ||
      seg.endsWith('.')
    ) {
      throw new Error(`Invalid ${label}: disallowed segment structure`);
    }
  }
  const clean = `${cleanOwner}/${cleanRepo}`;
  if (clean !== raw) {
    throw new Error(`Invalid ${name}: canonical reconstruction mismatch`);
  }
  return clean;
}

/**
 * Validates and reconstructs a GitHub login (`[A-Za-z0-9-]`, max 39 chars).
 * Only permits the exact literal `[bot]` suffix when `allowBot: true`.
 *
 * @param {unknown} raw
 * @param {string} [name='login']
 * @param {{ allowBot?: boolean }} [options]
 * @returns {string}
 */
export function sanitizeGithubLogin(raw, name = 'login', { allowBot = false } = {}) {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${name}: expected string, got ${typeof raw}`);
  }
  const maxTotal = allowBot ? 44 : 39;
  if (raw.length < 1 || raw.length > maxTotal) {
    throw new Error(`Invalid ${name}: length ${raw.length} outside allowed range [1, ${maxTotal}]`);
  }
  let isBot = false;
  let baseRaw = raw;
  if (allowBot && raw.endsWith('[bot]')) {
    isBot = true;
    baseRaw = raw.slice(0, -5);
  }
  const cleanBase = copyAllowedChars(baseRaw, CHAR_MAPS.LOGIN, {
    name,
    minLen: 1,
    maxLen: 39,
  });
  if (cleanBase.startsWith('-') || cleanBase.endsWith('-') || cleanBase.includes('--')) {
    throw new Error(`Invalid ${name}: disallowed hyphen placement`);
  }
  const clean = isBot ? `${cleanBase}[bot]` : cleanBase;
  if (clean !== raw) {
    throw new Error(`Invalid ${name}: canonical reconstruction mismatch`);
  }
  return clean;
}

/**
 * Validates and reconstructs a single-segment preview subpath (`[A-Za-z0-9_-]`, max 64 chars).
 *
 * @param {unknown} raw
 * @param {string} [name='subpath']
 * @param {{ lowercaseOnly?: boolean, forbidMaster?: boolean }} [options]
 * @returns {string}
 */
export function sanitizeSubpath(
  raw,
  name = 'subpath',
  { lowercaseOnly = false, forbidMaster = true } = {}
) {
  const map = lowercaseOnly ? CHAR_MAPS.SUBPATH_LOWER : CHAR_MAPS.SUBPATH;
  const clean = copyAllowedChars(raw, map, { name, minLen: 1, maxLen: 64 });
  if (clean === '.' || clean === '..' || clean.startsWith('-') || clean.startsWith('_')) {
    throw new Error(`Invalid ${name}: disallowed leading character or segment`);
  }
  if (forbidMaster && clean.toLowerCase() === 'master') {
    throw new Error(`Invalid ${name}: 'master' is reserved`);
  }
  return clean;
}

/**
 * Validates and reconstructs a Git ref (branch, tag, SHA, or `refs/pull/<N>/head`).
 *
 * @param {unknown} raw
 * @param {string} [name='git_ref']
 * @returns {string}
 */
export function sanitizeGitRef(raw, name = 'git_ref') {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${name}: expected string, got ${typeof raw}`);
  }
  if (raw.length < 1 || raw.length > 256) {
    throw new Error(`Invalid ${name}: length ${raw.length} outside allowed range [1, 256]`);
  }
  if (raw.startsWith('/') || raw.endsWith('/') || raw.includes('//') || raw.includes('@{')) {
    throw new Error(`Invalid ${name}: disallowed ref syntax`);
  }
  const segments = raw.split('/');
  const cleanSegments = new Array(segments.length);
  for (let i = 0; i < segments.length; i++) {
    const cleanSeg = copyAllowedChars(segments[i], CHAR_MAPS.GIT_REF_SEGMENT, {
      name: `${name}[${i}]`,
      minLen: 1,
      maxLen: 256,
    });
    if (
      cleanSeg === '.' ||
      cleanSeg === '..' ||
      cleanSeg.includes('..') ||
      cleanSeg.startsWith('.') ||
      cleanSeg.endsWith('.') ||
      cleanSeg.endsWith('.lock')
    ) {
      throw new Error(`Invalid ${name}: disallowed ref segment at index ${i}`);
    }
    cleanSegments[i] = cleanSeg;
  }
  const clean = cleanSegments.join('/');
  if (clean.startsWith('-') || clean.length > 256 || clean !== raw) {
    throw new Error(`Invalid ${name}: disallowed ref structure`);
  }
  return clean;
}

/**
 * Validates and reconstructs a strict SemVer 2.0.0 version string.
 *
 * @param {unknown} raw
 * @param {string} [name='semver']
 * @param {{ allowBuild?: boolean }} [options]
 * @returns {string}
 */
export function sanitizeSemver(raw, name = 'semver', { allowBuild = true } = {}) {
  const allowedMap = allowBuild ? CHAR_MAPS.SEMVER : CHAR_MAPS.SEMVER_NO_BUILD;
  const clean = copyAllowedChars(raw, allowedMap, { name, minLen: 5, maxLen: 128 });

  const plusParts = clean.split('+');
  if (plusParts.length > 2) {
    throw new Error(`Invalid ${name}: multiple '+' build metadata delimiters`);
  }
  const withoutBuild = plusParts[0];
  let cleanBuildParts = null;
  if (plusParts.length === 2) {
    const rawBuildParts = plusParts[1].split('.');
    cleanBuildParts = rawBuildParts.map((part, idx) =>
      copyAllowedChars(part, CHAR_MAPS.SEMVER_IDENT, {
        name: `${name}.build[${idx}]`,
        minLen: 1,
        maxLen: 64,
      })
    );
  }

  const dashIndex = withoutBuild.indexOf('-');
  const coreRaw = dashIndex === -1 ? withoutBuild : withoutBuild.slice(0, dashIndex);
  let cleanPreParts = null;
  if (dashIndex !== -1) {
    const preRaw = withoutBuild.slice(dashIndex + 1);
    const rawPreParts = preRaw.split('.');
    cleanPreParts = rawPreParts.map((part, idx) => {
      const cleanPart = copyAllowedChars(part, CHAR_MAPS.SEMVER_IDENT, {
        name: `${name}.prerelease[${idx}]`,
        minLen: 1,
        maxLen: 64,
      });
      // SemVer 2.0.0: numeric prerelease identifiers MUST NOT include leading zeroes
      let allDigits = true;
      for (let i = 0; i < cleanPart.length; i++) {
        if (!CHAR_MAPS.DIGITS.has(cleanPart.charAt(i))) {
          allDigits = false;
          break;
        }
      }
      if (allDigits && cleanPart.length > 1 && cleanPart.startsWith('0')) {
        throw new Error(`Invalid ${name}: numeric prerelease identifier has leading zero`);
      }
      return cleanPart;
    });
  }

  const coreParts = coreRaw.split('.');
  if (coreParts.length !== 3) {
    throw new Error(`Invalid ${name}: expected MAJOR.MINOR.PATCH`);
  }
  const cleanCore = coreParts.map((part, idx) => {
    const digits = copyAllowedChars(part, CHAR_MAPS.DIGITS, {
      name: `${name}.core[${idx}]`,
      minLen: 1,
      maxLen: 10,
    });
    if (digits.length > 1 && digits.startsWith('0')) {
      throw new Error(`Invalid ${name}: numeric version component has leading zero`);
    }
    return digits;
  });

  let rebuilt = `${cleanCore[0]}.${cleanCore[1]}.${cleanCore[2]}`;
  if (cleanPreParts !== null) {
    rebuilt += `-${cleanPreParts.join('.')}`;
  }
  if (cleanBuildParts !== null) {
    rebuilt += `+${cleanBuildParts.join('.')}`;
  }
  if (rebuilt !== raw) {
    throw new Error(`Invalid ${name}: canonical reconstruction mismatch`);
  }
  return rebuilt;
}

/**
 * Validates and reconstructs a single-version npm semver range (`^X.Y.Z`, `~X.Y.Z`, or `X.Y.Z`).
 *
 * @param {unknown} raw
 * @param {string} [name='semver_range']
 * @returns {string}
 */
export function sanitizeSemverRange(raw, name = 'semver_range') {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${name}: expected string, got ${typeof raw}`);
  }
  if (raw.length < 5 || raw.length > 129) {
    throw new Error(`Invalid ${name}: length ${raw.length} outside allowed range [5, 129]`);
  }
  const prefix = RANGE_PREFIX_MAP.get(raw.charAt(0));
  const versionRaw = prefix !== undefined ? raw.slice(1) : raw;
  const cleanVersion = sanitizeSemver(versionRaw, name, { allowBuild: false });
  const clean = prefix !== undefined ? `${prefix}${cleanVersion}` : cleanVersion;
  if (clean !== raw) {
    throw new Error(`Invalid ${name}: canonical reconstruction mismatch`);
  }
  return clean;
}

const SEMVER_UNION_CHAR_MAP = makeCharMap(`${ALNUM}.-^~ |`);

/**
 * Validates and reconstructs a `||`-separated union of single-version npm semver
 * ranges (e.g. `^17.0.0 || ^18.0.0 || ^22.0.0`). Rejects URLs, `npm:`/`file:`/`git:`
 * specifiers, wildcards, and (by default) prerelease identifiers.
 *
 * @param {unknown} raw
 * @param {string} [name='semver_range_union']
 * @param {{ allowPrerelease?: boolean, maxTerms?: number }} [options]
 * @returns {string}
 */
export function sanitizeSemverRangeUnion(
  raw,
  name = 'semver_range_union',
  { allowPrerelease = false, maxTerms = 20 } = {}
) {
  const preClean = copyAllowedChars(raw, SEMVER_UNION_CHAR_MAP, {
    name,
    minLen: 5,
    maxLen: 512,
  });
  if (preClean !== preClean.trim()) {
    throw new Error(`Invalid ${name}: leading or trailing whitespace is forbidden`);
  }
  const rawTerms = preClean.split('||');
  if (rawTerms.length < 1 || rawTerms.length > maxTerms) {
    throw new Error(`Invalid ${name}: term count ${rawTerms.length} outside [1, ${maxTerms}]`);
  }
  const cleanTerms = new Array(rawTerms.length);
  for (let i = 0; i < rawTerms.length; i++) {
    const term = rawTerms[i].trim();
    if (term.length === 0 || term.includes('|')) {
      throw new Error(`Invalid ${name}: malformed union term at index ${i}`);
    }
    const cleanTerm = sanitizeSemverRange(term, `${name}[${i}]`);
    if (!allowPrerelease && cleanTerm.includes('-')) {
      throw new Error(`Invalid ${name}: prerelease range is forbidden at index ${i}`);
    }
    cleanTerms[i] = cleanTerm;
  }
  return cleanTerms.join(' || ');
}

/**
 * Validates and reconstructs an npm dist-tag (`[A-Za-z0-9._-]`, max 128 chars).
 *
 * @param {unknown} raw
 * @param {string} [name='npm_tag']
 * @returns {string}
 */
export function sanitizeNpmTag(raw, name = 'npm_tag') {
  const clean = copyAllowedChars(raw, CHAR_MAPS.NPM_TAG, { name, minLen: 1, maxLen: 128 });
  if (
    clean.startsWith('-') ||
    clean.startsWith('.') ||
    clean.endsWith('.') ||
    clean.includes('..')
  ) {
    throw new Error(`Invalid ${name}: disallowed dist-tag structure`);
  }
  return clean;
}

/**
 * Validates and reconstructs an HTTPS URL restricted to an explicit host allowlist.
 * Rejects control characters, whitespace, NUL bytes, credentials, ports, fragments,
 * percent-encoding, and path traversal BEFORE and AFTER URL parsing.
 *
 * @param {unknown} raw
 * @param {string} [name='url']
 * @param {{ allowedHosts: string[], allowSearch?: boolean }} options
 * @returns {string}
 */
export function sanitizeHttpsUrl(raw, name = 'url', { allowedHosts, allowSearch = false } = {}) {
  if (!Array.isArray(allowedHosts) || allowedHosts.length === 0) {
    throw new Error(`Invalid ${name}: allowedHosts must be a non-empty array`);
  }
  const hostMap = new Map();
  for (const host of allowedHosts) {
    const cleanHost = copyAllowedChars(String(host).toLowerCase(), CHAR_MAPS.HOST, {
      name: `${name}.allowedHost`,
      minLen: 1,
      maxLen: 253,
    });
    hostMap.set(cleanHost, cleanHost);
  }

  // Strictly copy-validate BEFORE `new URL()` so WHATWG URL parsing cannot
  // silently strip control chars, newlines, tabs, or normalize `..` segments.
  const preMap = allowSearch ? CHAR_MAPS.URL_WITH_QUERY : CHAR_MAPS.URL_NO_QUERY;
  const preClean = copyAllowedChars(raw, preMap, { name, minLen: 9, maxLen: 2048 });
  if (!preClean.startsWith('https://')) {
    throw new Error(`Invalid ${name}: URL must use https:// scheme`);
  }
  if (preClean.includes('..') || preClean.includes('/./') || preClean.endsWith('/.')) {
    throw new Error(`Invalid ${name}: URL contains disallowed dot-segment`);
  }

  let parsed;
  try {
    parsed = new URL(preClean);
  } catch {
    throw new Error(`Invalid ${name}: malformed URL`);
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Invalid ${name}: protocol must be https:`);
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new Error(`Invalid ${name}: embedded URL credentials are forbidden`);
  }
  if (parsed.port !== '' || parsed.hash !== '') {
    throw new Error(`Invalid ${name}: custom URL ports and fragments are forbidden`);
  }

  const cleanHost = hostMap.get(parsed.hostname.toLowerCase());
  if (cleanHost === undefined) {
    throw new Error(`Invalid ${name}: host is not in allowlist`);
  }

  const cleanPath = copyAllowedChars(parsed.pathname, CHAR_MAPS.URL_PATH, {
    name: `${name}.pathname`,
    minLen: 1,
    maxLen: 1024,
  });
  if (cleanPath.includes('//')) {
    throw new Error(`Invalid ${name}: empty URL path segment`);
  }
  for (const seg of cleanPath.split('/')) {
    if (seg === '.' || seg === '..') {
      throw new Error(`Invalid ${name}: disallowed path segment`);
    }
  }

  let cleanSearch = '';
  if (parsed.search !== '') {
    if (!allowSearch) {
      throw new Error(`Invalid ${name}: query string is not allowed`);
    }
    cleanSearch = copyAllowedChars(parsed.search, CHAR_MAPS.URL_QUERY, {
      name: `${name}.search`,
      minLen: 2,
      maxLen: 256,
    });
    if (!cleanSearch.startsWith('?') || cleanSearch.slice(1).includes('?')) {
      throw new Error(`Invalid ${name}: malformed query string`);
    }
  }

  const cleanUrl = `https://${cleanHost}${cleanPath}${cleanSearch}`;
  const preLower = preClean.toLowerCase();
  const cleanLower = cleanUrl.toLowerCase();
  if (preLower !== cleanLower && `${preLower}/` !== cleanLower) {
    throw new Error(`Invalid ${name}: URL normalization mismatch`);
  }
  return cleanUrl;
}

/**
 * Validates and reconstructs a relative path (e.g. tar archive entry or static URL path).
 * Rejects leading `/`, `//`, `.`, `..`, control chars, whitespace, and non-ASCII.
 *
 * @param {unknown} raw
 * @param {string} [name='rel_path']
 * @param {{ allowTrailingSlash?: boolean, maxLen?: number }} [options]
 * @returns {string}
 */
export function sanitizeRelPath(
  raw,
  name = 'rel_path',
  { allowTrailingSlash = false, maxLen = 512 } = {}
) {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${name}: expected string, got ${typeof raw}`);
  }
  if (raw.length < 1 || raw.length > maxLen) {
    throw new Error(`Invalid ${name}: length ${raw.length} outside allowed range [1, ${maxLen}]`);
  }
  if (raw.startsWith('/') || raw.includes('//')) {
    throw new Error(`Invalid ${name}: disallowed absolute or empty path segment`);
  }
  let body = raw;
  let trailing = '';
  if (raw.endsWith('/')) {
    if (!allowTrailingSlash) {
      throw new Error(`Invalid ${name}: trailing slash is not allowed`);
    }
    body = raw.slice(0, -1);
    if (body.length === 0) {
      throw new Error(`Invalid ${name}: empty relative path`);
    }
    trailing = '/';
  }
  const segments = body.split('/');
  const cleanSegments = new Array(segments.length);
  for (let i = 0; i < segments.length; i++) {
    const cleanSeg = copyAllowedChars(segments[i], CHAR_MAPS.PATH_SEGMENT, {
      name: `${name}[${i}]`,
      minLen: 1,
      maxLen: 256,
    });
    if (cleanSeg === '.' || cleanSeg === '..') {
      throw new Error(`Invalid ${name}: disallowed dot segment at index ${i}`);
    }
    cleanSegments[i] = cleanSeg;
  }
  const clean = `${cleanSegments.join('/')}${trailing}`;
  if (clean !== raw) {
    throw new Error(`Invalid ${name}: canonical reconstruction mismatch`);
  }
  return clean;
}

/**
 * Validates and reconstructs a filesystem path (absolute or relative).
 * Rejects NUL bytes, control chars, whitespace, `..` traversal segments, and leading `-`.
 *
 * @param {unknown} raw
 * @param {string} [name='path']
 * @param {{ allowAbsolute?: boolean, maxLen?: number }} [options]
 * @returns {string}
 */
export function sanitizeFilePath(
  raw,
  name = 'path',
  { allowAbsolute = true, maxLen = 512 } = {}
) {
  const clean = copyAllowedChars(raw, CHAR_MAPS.FILE_PATH, { name, minLen: 1, maxLen });
  if (clean.startsWith('-')) {
    throw new Error(`Invalid ${name}: leading '-' is forbidden`);
  }
  if (!allowAbsolute && clean.startsWith('/')) {
    throw new Error(`Invalid ${name}: absolute path is forbidden`);
  }
  for (const seg of clean.split('/')) {
    if (seg === '..') {
      throw new Error(`Invalid ${name}: '..' traversal segment is forbidden`);
    }
  }
  return clean;
}

/**
 * Validates and reconstructs a short plain-text label (e.g. workflow name).
 *
 * @param {unknown} raw
 * @param {string} [name='text']
 * @param {{ minLen?: number, maxLen?: number }} [options]
 * @returns {string}
 */
export function sanitizePlainText(raw, name = 'text', { minLen = 1, maxLen = 128 } = {}) {
  const clean = copyAllowedChars(raw, CHAR_MAPS.PLAIN_TEXT, { name, minLen, maxLen });
  if (clean !== clean.trim()) {
    throw new Error(`Invalid ${name}: leading or trailing whitespace is forbidden`);
  }
  return clean;
}

/**
 * Matches `raw` against an explicit allowlist of literal string values and returns
 * the canonical constant from the allowlist.
 *
 * @param {unknown} raw
 * @param {string} name
 * @param {string[]} allowedValues
 * @returns {string}
 */
export function sanitizeEnum(raw, name, allowedValues) {
  if (typeof raw !== 'string') {
    throw new Error(`Invalid ${name}: expected string, got ${typeof raw}`);
  }
  const map = new Map();
  for (const val of allowedValues) {
    map.set(val, val);
  }
  const clean = map.get(raw);
  if (clean === undefined) {
    throw new Error(`Invalid ${name}: value is not in allowlist`);
  }
  return clean;
}
