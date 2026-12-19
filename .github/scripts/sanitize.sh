# Zero-dependency copy-by-allowlist input sanitization library for Bash CI scripts.
# Source from .github/scripts/*.sh:
#   SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
#   source "${SCRIPT_DIR}/sanitize.sh"
#
# Security model (de-tainting by character-by-character copy):
#   - Copies ONLY explicitly allowed ASCII characters via `LC_ALL=C tr -cd -- "$charset"`
#     guarded by a trailing sentinel byte (`x`) so `$(...)` command substitution can
#     never silently eat trailing newlines.
#   - Fails closed whenever the copied length or content differs from the input, or
#     when domain invariants (no `..`, no leading `-`, strict host allowlist, etc.) fail.
#   - Never echoes raw untrusted input in `::error::` messages (prevents log/workflow
#     command injection).

_sanitize_fail() {
  local name="${1:-input}"
  local reason="${2:-validation failed}"
  printf '::error::Invalid %s: %s\n' "$name" "$reason" >&2
  return 1
}

# Core primitive: copy strictly allowed ASCII bytes and fail closed on any mismatch.
# Usage: sanitize_copy_allowed <raw> <charset> <name> [min_len=1] [max_len=256]
sanitize_copy_allowed() {
  local LC_ALL=C
  local raw="${1-}"
  local charset="${2-}"
  local name="${3:-input}"
  local min_len="${4:-1}"
  local max_len="${5:-256}"
  local raw_len="${#raw}"

  if [ -z "$charset" ]; then
    _sanitize_fail "$name" "empty allowlist charset"
    return 1
  fi
  if [ "$raw_len" -lt "$min_len" ] || [ "$raw_len" -gt "$max_len" ]; then
    _sanitize_fail "$name" "length ${raw_len} outside allowed range [${min_len}, ${max_len}]"
    return 1
  fi

  local clean_x clean
  clean_x="$(printf '%s' "$raw" | LC_ALL=C tr -cd -- "$charset"; printf 'x')"
  clean="${clean_x%x}"

  if [ "${#clean}" -ne "$raw_len" ] || [[ "$clean" != "$raw" ]]; then
    _sanitize_fail "$name" "contains disallowed characters"
    return 1
  fi

  printf '%s' "$clean"
}

# Copies ASCII digits 0-9 only.
# Usage: sanitize_digits <raw> <name> [min_len=1] [max_len=20] [positive=false]
sanitize_digits() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-digits}"
  local min_len="${3:-1}"
  local max_len="${4:-20}"
  local positive="${5:-false}"
  local clean

  clean="$(sanitize_copy_allowed "$raw" '0-9' "$name" "$min_len" "$max_len")" || return 1
  if [[ "$positive" == "true" ]]; then
    if [[ "$clean" == "0" ]] || [[ "$clean" == 0* ]]; then
      _sanitize_fail "$name" "must be a positive integer without leading zeros"
      return 1
    fi
  fi
  printf '%s' "$clean"
}

# Validates and copies a TCP port number (1..65535).
# Usage: sanitize_port <raw> <name>
sanitize_port() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-port}"
  local clean

  clean="$(sanitize_digits "$raw" "$name" 1 5 true)" || return 1
  if [ "$((10#$clean))" -lt 1 ] || [ "$((10#$clean))" -gt 65535 ]; then
    _sanitize_fail "$name" "port out of range 1..65535"
    return 1
  fi
  printf '%s' "$clean"
}

# Validates an exact 40-char ASCII hex SHA and canonicalizes it to lowercase 0-9a-f.
# Usage: sanitize_hex_sha <raw> <name>
sanitize_hex_sha() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-sha}"
  local copied lower_x clean

  copied="$(sanitize_copy_allowed "$raw" '0-9A-Fa-f' "$name" 40 40)" || return 1
  lower_x="$(printf '%s' "$copied" | LC_ALL=C tr 'A-F' 'a-f'; printf 'x')"
  clean="${lower_x%x}"
  clean="$(sanitize_copy_allowed "$clean" '0-9a-f' "$name" 40 40)" || return 1
  printf '%s' "$clean"
}

# Validates a hex commit SHA prefix (default 7..40 chars) and canonicalizes to lowercase 0-9a-f.
# Usage: sanitize_hex_sha_prefix <raw> <name> [min_len=7] [max_len=40]
sanitize_hex_sha_prefix() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-sha_prefix}"
  local min_len="${3:-7}"
  local max_len="${4:-40}"
  local copied lower_x clean

  copied="$(sanitize_copy_allowed "$raw" '0-9A-Fa-f' "$name" "$min_len" "$max_len")" || return 1
  lower_x="$(printf '%s' "$copied" | LC_ALL=C tr 'A-F' 'a-f'; printf 'x')"
  clean="${lower_x%x}"
  clean="$(sanitize_copy_allowed "$clean" '0-9a-f' "$name" "$min_len" "$max_len")" || return 1
  printf '%s' "$clean"
}

# Validates and reconstructs a GitHub owner/repo slug.
# Usage: sanitize_repo_slug <raw> <name>
sanitize_repo_slug() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-repository}"
  local raw_len="${#raw}"

  if [ "$raw_len" -lt 3 ] || [ "$raw_len" -gt 201 ]; then
    _sanitize_fail "$name" "length ${raw_len} outside allowed range [3, 201]"
    return 1
  fi

  local pre_clean owner rest clean_owner clean_repo
  pre_clean="$(sanitize_copy_allowed "$raw" 'A-Za-z0-9._/-' "$name" 3 201)" || return 1
  if [[ "$pre_clean" != */* ]]; then
    _sanitize_fail "$name" "expected exact owner/repo format"
    return 1
  fi
  owner="${pre_clean%%/*}"
  rest="${pre_clean#*/}"
  if [[ "$rest" == */* ]]; then
    _sanitize_fail "$name" "expected exact owner/repo format"
    return 1
  fi

  clean_owner="$(sanitize_copy_allowed "$owner" 'A-Za-z0-9._-' "${name}.owner" 1 39)" || return 1
  clean_repo="$(sanitize_copy_allowed "$rest" 'A-Za-z0-9._-' "${name}.repo" 1 100)" || return 1

  local seg
  for seg in "$clean_owner" "$clean_repo"; do
    if [[ "$seg" == "." ]] || [[ "$seg" == ".." ]] || [[ "$seg" == *..* ]] || \
       [[ "$seg" == -* ]] || [[ "$seg" == .* ]] || [[ "$seg" == *. ]]; then
      _sanitize_fail "$name" "disallowed owner/repo segment structure"
      return 1
    fi
  done

  local rebuilt="${clean_owner}/${clean_repo}"
  if [[ "$rebuilt" != "$raw" ]]; then
    _sanitize_fail "$name" "canonical reconstruction mismatch"
    return 1
  fi
  printf '%s' "$rebuilt"
}

# Validates and reconstructs a GitHub Pages preview subpath (lowercase [a-z0-9_-],
# max 64 chars, no leading '-' or '_', never 'master').
# Usage: sanitize_subpath <raw> <name>
sanitize_subpath() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-subpath}"
  local clean

  clean="$(sanitize_copy_allowed "$raw" 'a-z0-9_-' "$name" 1 64)" || return 1
  if [[ "$clean" == -* ]] || [[ "$clean" == _* ]] || [[ "$clean" == "master" ]]; then
    _sanitize_fail "$name" "disallowed subpath (use lowercase alphanumeric/hyphen/underscore and not 'master')"
    return 1
  fi
  printf '%s' "$clean"
}

# Validates and reconstructs a Git ref (branch, tag, SHA, or refs/pull/<N>/head).
# Usage: sanitize_git_ref <raw> <name>
sanitize_git_ref() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-git_ref}"
  local pre_clean

  pre_clean="$(sanitize_copy_allowed "$raw" 'A-Za-z0-9._/-' "$name" 1 256)" || return 1
  if [[ "$pre_clean" == /* ]] || [[ "$pre_clean" == */ ]] || [[ "$pre_clean" == *//* ]] || \
     [[ "$pre_clean" == -* ]] || [[ "$pre_clean" == *..* ]]; then
    _sanitize_fail "$name" "disallowed git ref structure"
    return 1
  fi

  local -a segments=()
  local -a clean_segments=()
  local IFS='/'
  read -r -a segments <<< "$pre_clean"

  local seg clean_seg
  for seg in "${segments[@]}"; do
    clean_seg="$(sanitize_copy_allowed "$seg" 'A-Za-z0-9._-' "${name} segment" 1 256)" || return 1
    if [[ "$clean_seg" == "." ]] || [[ "$clean_seg" == ".." ]] || [[ "$clean_seg" == *..* ]] || \
       [[ "$clean_seg" == .* ]] || [[ "$clean_seg" == *. ]] || [[ "$clean_seg" == *.lock ]]; then
      _sanitize_fail "$name" "disallowed git ref segment"
      return 1
    fi
    clean_segments+=("$clean_seg")
  done

  local rebuilt
  rebuilt="$(IFS='/'; printf '%s' "${clean_segments[*]}")"
  if [[ "$rebuilt" != "$raw" ]]; then
    _sanitize_fail "$name" "canonical reconstruction mismatch"
    return 1
  fi
  printf '%s' "$rebuilt"
}

# Validates and reconstructs a strict SemVer 2.0.0 version string.
# Usage: sanitize_semver <raw> <name> [allow_build=false]
sanitize_semver() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-semver}"
  local allow_build="${3:-false}"
  local charset='0-9A-Za-z.-'
  if [[ "$allow_build" == "true" ]]; then
    charset='0-9A-Za-z.+-'
  fi

  local pre_clean
  pre_clean="$(sanitize_copy_allowed "$raw" "$charset" "$name" 5 128)" || return 1

  local without_build="$pre_clean"
  local clean_build=""
  if [[ "$pre_clean" == *+* ]]; then
    without_build="${pre_clean%%+*}"
    local raw_build="${pre_clean#*+}"
    if [ -z "$raw_build" ] || [[ "$raw_build" == *+* ]] || \
       [[ "$raw_build" == .* ]] || [[ "$raw_build" == *. ]] || [[ "$raw_build" == *..* ]]; then
      _sanitize_fail "$name" "malformed semver build metadata"
      return 1
    fi
    local -a b_parts=()
    local -a b_clean=()
    local IFS='.'
    read -r -a b_parts <<< "$raw_build"
    local bp cbp
    for bp in "${b_parts[@]}"; do
      cbp="$(sanitize_copy_allowed "$bp" '0-9A-Za-z-' "${name}.build" 1 64)" || return 1
      b_clean+=("$cbp")
    done
    clean_build="$(IFS='.'; printf '%s' "${b_clean[*]}")"
  fi

  local core_raw="$without_build"
  local clean_pre=""
  if [[ "$without_build" == *-* ]]; then
    core_raw="${without_build%%-*}"
    local raw_pre="${without_build#*-}"
    if [ -z "$raw_pre" ] || [[ "$raw_pre" == .* ]] || [[ "$raw_pre" == *. ]] || [[ "$raw_pre" == *..* ]]; then
      _sanitize_fail "$name" "malformed semver prerelease"
      return 1
    fi
    local -a p_parts=()
    local -a p_clean=()
    local IFS='.'
    read -r -a p_parts <<< "$raw_pre"
    local pp cpp digits_x digits
    for pp in "${p_parts[@]}"; do
      cpp="$(sanitize_copy_allowed "$pp" '0-9A-Za-z-' "${name}.prerelease" 1 64)" || return 1
      digits_x="$(printf '%s' "$cpp" | LC_ALL=C tr -cd -- '0-9'; printf 'x')"
      digits="${digits_x%x}"
      if [ "${#digits}" -eq "${#cpp}" ] && [ "${#cpp}" -gt 1 ] && [[ "$cpp" == 0* ]]; then
        _sanitize_fail "$name" "numeric prerelease identifier has leading zero"
        return 1
      fi
      p_clean+=("$cpp")
    done
    clean_pre="$(IFS='.'; printf '%s' "${p_clean[*]}")"
  fi

  if [ -z "$core_raw" ] || [[ "$core_raw" == .* ]] || [[ "$core_raw" == *. ]] || [[ "$core_raw" == *..* ]]; then
    _sanitize_fail "$name" "expected MAJOR.MINOR.PATCH"
    return 1
  fi
  local -a c_parts=()
  local -a c_clean=()
  local IFS='.'
  read -r -a c_parts <<< "$core_raw"
  if [ "${#c_parts[@]}" -ne 3 ]; then
    _sanitize_fail "$name" "expected MAJOR.MINOR.PATCH"
    return 1
  fi
  local cp ccp
  for cp in "${c_parts[@]}"; do
    ccp="$(sanitize_copy_allowed "$cp" '0-9' "${name}.core" 1 10)" || return 1
    if [ "${#ccp}" -gt 1 ] && [[ "$ccp" == 0* ]]; then
      _sanitize_fail "$name" "numeric version component has leading zero"
      return 1
    fi
    c_clean+=("$ccp")
  done

  local rebuilt="${c_clean[0]}.${c_clean[1]}.${c_clean[2]}"
  if [ -n "$clean_pre" ]; then
    rebuilt="${rebuilt}-${clean_pre}"
  fi
  if [ -n "$clean_build" ]; then
    rebuilt="${rebuilt}+${clean_build}"
  fi
  if [[ "$rebuilt" != "$raw" ]]; then
    _sanitize_fail "$name" "canonical reconstruction mismatch"
    return 1
  fi
  printf '%s' "$rebuilt"
}

# Validates and reconstructs an npm dist-tag ([A-Za-z0-9._-], max 128 chars).
# Usage: sanitize_npm_tag <raw> <name>
sanitize_npm_tag() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-npm_tag}"
  local clean

  clean="$(sanitize_copy_allowed "$raw" 'A-Za-z0-9._-' "$name" 1 128)" || return 1
  if [[ "$clean" == -* ]] || [[ "$clean" == .* ]] || [[ "$clean" == *. ]] || [[ "$clean" == *..* ]]; then
    _sanitize_fail "$name" "disallowed npm dist-tag structure"
    return 1
  fi
  printf '%s' "$clean"
}

# Validates and reconstructs an HTTPS URL restricted to a comma-separated host allowlist.
# Usage: sanitize_https_url <raw> <name> <allowed_hosts_csv> [allow_search=false]
sanitize_https_url() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-url}"
  local allowed_hosts_csv="${3-}"
  local allow_search="${4:-false}"

  if [ -z "$allowed_hosts_csv" ]; then
    _sanitize_fail "$name" "allowed_hosts_csv must not be empty"
    return 1
  fi

  local pre_charset='A-Za-z0-9._~:/-'
  if [[ "$allow_search" == "true" ]]; then
    pre_charset='A-Za-z0-9._~:/?=&-'
  fi

  local pre_clean
  pre_clean="$(sanitize_copy_allowed "$raw" "$pre_charset" "$name" 9 2048)" || return 1

  if [[ "$pre_clean" != https://* ]]; then
    _sanitize_fail "$name" "URL must start with https://"
    return 1
  fi
  if [[ "$pre_clean" == *..* ]] || [[ "$pre_clean" == */./* ]] || [[ "$pre_clean" == */. ]]; then
    _sanitize_fail "$name" "URL contains disallowed dot-segment"
    return 1
  fi

  local rest="${pre_clean#https://}"
  if [ -z "$rest" ]; then
    _sanitize_fail "$name" "missing URL host"
    return 1
  fi

  local raw_host path_and_query
  if [[ "$rest" == */* ]]; then
    raw_host="${rest%%/*}"
    path_and_query="/${rest#*/}"
  else
    raw_host="$rest"
    path_and_query="/"
  fi

  local copied_host host_lower_x host_lower
  copied_host="$(sanitize_copy_allowed "$raw_host" 'A-Za-z0-9.-' "${name}.host" 1 253)" || return 1
  host_lower_x="$(printf '%s' "$copied_host" | LC_ALL=C tr 'A-Z' 'a-z'; printf 'x')"
  host_lower="${host_lower_x%x}"

  local clean_host=""
  local -a allowed_hosts=()
  local IFS=','
  read -r -a allowed_hosts <<< "$allowed_hosts_csv"
  local candidate candidate_clean
  for candidate in "${allowed_hosts[@]}"; do
    candidate_clean="$(sanitize_copy_allowed "$candidate" 'a-z0-9.-' "${name}.allowed_host" 1 253)" || return 1
    if [[ "$host_lower" == "$candidate_clean" ]]; then
      clean_host="$candidate_clean"
      break
    fi
  done
  if [ -z "$clean_host" ]; then
    _sanitize_fail "$name" "host is not in allowlist"
    return 1
  fi

  local raw_path="$path_and_query"
  local clean_query=""
  if [[ "$path_and_query" == *\?* ]]; then
    if [[ "$allow_search" != "true" ]]; then
      _sanitize_fail "$name" "query string is not allowed"
      return 1
    fi
    raw_path="${path_and_query%%\?*}"
    local raw_query="?${path_and_query#*\?}"
    if [[ "${raw_query#\?}" == *\?* ]]; then
      _sanitize_fail "$name" "malformed query string"
      return 1
    fi
    clean_query="$(sanitize_copy_allowed "$raw_query" '?A-Za-z0-9._=&-' "${name}.query" 2 256)" || return 1
  fi

  local clean_path
  clean_path="$(sanitize_copy_allowed "$raw_path" 'A-Za-z0-9._~/-' "${name}.path" 1 1024)" || return 1
  if [[ "$clean_path" == *//* ]]; then
    _sanitize_fail "$name" "empty URL path segment"
    return 1
  fi
  local -a path_segs=()
  IFS='/' read -r -a path_segs <<< "$clean_path"
  local seg
  for seg in "${path_segs[@]}"; do
    if [[ "$seg" == "." ]] || [[ "$seg" == ".." ]]; then
      _sanitize_fail "$name" "disallowed URL path segment"
      return 1
    fi
  done

  printf 'https://%s%s%s' "$clean_host" "$clean_path" "$clean_query"
}

# Validates and reconstructs a filesystem path (no whitespace, control chars, '..', or leading '-').
# Usage: sanitize_path <raw> <name> [max_len=512]
sanitize_path() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-path}"
  local max_len="${3:-512}"
  local clean

  clean="$(sanitize_copy_allowed "$raw" 'A-Za-z0-9._/@+-' "$name" 1 "$max_len")" || return 1
  if [[ "$clean" == -* ]]; then
    _sanitize_fail "$name" "leading '-' is forbidden"
    return 1
  fi

  local -a segs=()
  local IFS='/'
  read -r -a segs <<< "$clean"
  local seg
  for seg in "${segs[@]}"; do
    if [[ "$seg" == ".." ]]; then
      _sanitize_fail "$name" "'..' traversal segment is forbidden"
      return 1
    fi
  done

  printf '%s' "$clean"
}

# Validates and reconstructs a tarball path whose basename matches [A-Za-z0-9._-] ending in .tgz.
# Usage: sanitize_tarball_name <raw> <name>
sanitize_tarball_name() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-tarball}"
  local clean base clean_base

  clean="$(sanitize_path "$raw" "$name" 512)" || return 1
  base="${clean##*/}"
  clean_base="$(sanitize_copy_allowed "$base" 'A-Za-z0-9._-' "${name}.basename" 5 128)" || return 1
  if [[ "$clean_base" == -* ]] || [[ "$clean_base" == .* ]] || [[ "$clean_base" == *..* ]] || [[ "$clean_base" != *.tgz ]]; then
    _sanitize_fail "$name" "invalid .tgz filename"
    return 1
  fi
  printf '%s' "$clean"
}

# Validates and reconstructs a GitHub Actions build stamp (<run_id>-<run_attempt>).
# Usage: sanitize_build_stamp <raw> <name>
sanitize_build_stamp() {
  local LC_ALL=C
  local raw="${1-}"
  local name="${2:-build_stamp}"
  local pre_clean run_id attempt clean_id clean_attempt

  pre_clean="$(sanitize_copy_allowed "$raw" '0-9-' "$name" 3 32)" || return 1
  if [[ "$pre_clean" != *-* ]]; then
    _sanitize_fail "$name" "expected <run_id>-<run_attempt>"
    return 1
  fi
  run_id="${pre_clean%%-*}"
  attempt="${pre_clean#*-}"
  if [[ "$attempt" == *-* ]]; then
    _sanitize_fail "$name" "expected <run_id>-<run_attempt>"
    return 1
  fi
  clean_id="$(sanitize_digits "$run_id" "${name}.run_id" 1 20 true)" || return 1
  clean_attempt="$(sanitize_digits "$attempt" "${name}.run_attempt" 1 10 true)" || return 1
  printf '%s-%s' "$clean_id" "$clean_attempt"
}

# Validates a boolean string and outputs the literal constant 'true' or 'false'.
# Usage: sanitize_bool <raw> <name>
sanitize_bool() {
  local raw="${1-}"
  local name="${2:-boolean}"
  case "$raw" in
    true)  printf 'true' ;;
    false) printf 'false' ;;
    *)     _sanitize_fail "$name" "expected 'true' or 'false'"; return 1 ;;
  esac
}

# Matches raw against an explicit allowlist of literal values and outputs the matched constant.
# Usage: sanitize_enum <raw> <name> <val1> [val2 ...]
sanitize_enum() {
  local raw="${1-}"
  local name="${2:-enum}"
  shift 2
  local allowed
  for allowed in "$@"; do
    if [[ "$raw" == "$allowed" ]]; then
      printf '%s' "$allowed"
      return 0
    fi
  done
  _sanitize_fail "$name" "value is not in allowlist"
  return 1
}
