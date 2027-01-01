#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: MIT

# @file The single check gate for the project: checks locked packages for known vulnerabilities and licenses (osv-scanner), typechecks the server, typechecks and builds the web app into public/, runs every test with coverage and fails when the lines a branch adds or changes are under 90 percent covered (diff-cover against origin/main), stopping at the first failure and naming the step. Each step has a time limit, and the test counts are checked as well as the exit code. With no argument it runs everything; "checks" runs every step but the tests; "tests 2/3" runs one part of the test files (Node's --test-shard), so CI can run the parts on separate machines at once; a third argument, a file path, also writes an lcov coverage report of the server and script code there. When TEST_RESULTS_FILE is set, the tests also write a JUnit report there for CI.
# @module scripts/verify
# @remarks
# Data handled: none; it runs code checks only and writes logs to a temporary folder that is deleted on exit.
# Access: run by a developer from the repository root; and by .github/workflows/verify.yml on each pull request. Needs local Node tooling, write access to a temp directory, and network access to download osv-scanner once into ~/.cache/qc-platform. When TEST_DATABASE_URL is set, tests connect to that disposable Postgres server (docs/CONVENTIONS.md, "Running the tests"). TEST_RESULTS_FILE names a JUnit report file to write.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
# The pinned Python tools live in .venv (npm run tools:python).
if [[ -d .venv/bin ]]; then PATH="$PWD/.venv/bin:$PATH"; fi
part="${1:-all}"
shard="${2:-}"
coverage_file="${3:-}"
case "$part" in
all | checks) ;;
tests)
  [[ "$shard" =~ ^[1-9][0-9]*/[1-9][0-9]*$ ]] || {
    echo "usage: verify.sh [checks | tests <index>/<total> [coverage-file]]" >&2
    exit 2
  }
  ;;
*)
  echo "usage: verify.sh [checks | tests <index>/<total> [coverage-file]]" >&2
  exit 2
  ;;
esac
OUT="$(mktemp -d)"
normalize_junit() {
  local file="${TEST_RESULTS_FILE:-}"
  [[ -n "$file" ]] && [[ -s "$file" ]] || return 0
  # Node's built-in junit reporter places top-level test() calls directly under <testsuites>;
  # JUnit consumers such as store_test_results need every <testcase> inside a <testsuite>.
  python3 -I - "$file" <<'PY'
import os
import sys
import xml.etree.ElementTree as ET

path = sys.argv[1]
tree = ET.parse(path)
root = tree.getroot()
if root.tag != "testsuites":
    sys.exit(0)
loose = [child for child in list(root) if child.tag == "testcase"]
if not loose:
    sys.exit(0)
groups = {}
for tc in loose:
    root.remove(tc)
    raw = tc.attrib.get("file") or "node-test"
    name = os.path.relpath(raw) if os.path.isabs(raw) else raw
    groups.setdefault(name, []).append(tc)
for name, cases in groups.items():
    failures = sum(1 for tc in cases if tc.find("failure") is not None)
    skipped = sum(1 for tc in cases if tc.find("skipped") is not None)
    total_time = sum(float(tc.attrib.get("time", 0) or 0) for tc in cases)
    suite = ET.SubElement(
        root,
        "testsuite",
        {
            "name": name,
            "tests": str(len(cases)),
            "failures": str(failures),
            "errors": "0",
            "skipped": str(skipped),
            "time": f"{total_time:.6f}",
        },
    )
    for tc in cases:
        suite.append(tc)
tmp = f"{path}.tmp"
tree.write(tmp, encoding="utf-8", xml_declaration=True)
os.replace(tmp, path)
PY
}
cleanup() {
  normalize_junit || true
  rm -rf "$OUT"
}
trap cleanup EXIT
step() { # name, seconds, command...
  local name="$1" secs="$2"
  shift 2
  local t0=$SECONDS
  if timeout "$secs" "$@" >"$OUT/$name.log" 2>&1; then
    echo "ok    $name ($((SECONDS - t0))s)"
  else
    local code=$?
    echo "FAIL  $name (exit $code, $((SECONDS - t0))s)"
    [[ "$code" -eq 124 ]] && echo "-- stopped at the $secs s time limit while the step was still running; the last lines below show how far it got"
    # Each failed test prints "not ok" in TAP, then its error in a block that ends with "...". TODO and SKIP lines are not failures.
    local failed
    failed=$(grep -E '^ *not ok' "$OUT/$name.log" | grep -cvE '# (TODO|SKIP)')
    if [[ "$failed" -gt 0 ]]; then
      echo "-- $failed failed (tests and the suites that hold them):"
      # The block ends at "..." indented 2 more than its "not ok" line; an assert diff can hold a bare "..." of its own.
      awk '/^ *not ok/ && !/# (TODO|SKIP)/ { show = 1; match($0, /^ */); end = substr($0, 1, RLENGTH) "  ..." } show { print } show && $0 == end { show = 0 }' "$OUT/$name.log"
    fi
    # A file that fails outside a test reports only "test failed". Node prints what it wrote, stack included, as "# " comment lines.
    if grep -qF "error: 'test failed'" "$OUT/$name.log"; then
      echo "-- messages written while the tests ran:"
      grep -E '^ *# ' "$OUT/$name.log" | grep -vE '^ *# (Subtest:|(tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) [0-9])'
    fi
    echo "-- last lines:"
    tail -n 25 "$OUT/$name.log"
    exit 1
  fi
}
# osv-scanner: the version and the SHA-256 Google publishes for each Linux build (osv-scanner_SHA256SUMS,
# amd64 read 2026-10-31, arm64 read 2026-11-05). To update, change all three together from that release's file.
OSV_SCANNER_VERSION=2.7.0
OSV_SCANNER_SHA256_AMD64=160c6253e2922e9e0a6a9771c5c4c40a4b3c6090b34a3cdd5e80c96cc2e4218b
OSV_SCANNER_SHA256_ARM64=4061ef4c021ed3c47f203b818f337e351336cc5cd67c0274fc36bd1dfc728dd7
# Permissive licenses, as SPDX ids. Copyleft licenses stay off the list; osv-scanner.toml names each package allowed as an exception.
ALLOWED_LICENSES=MIT,MIT-0,ISC,0BSD,BSD-2-Clause,BSD-3-Clause,Apache-2.0,BlueOak-1.0.0,Zlib,CC0-1.0,CC-BY-3.0,OFL-1.1,PSF-2.0
osv_check() {
  local dir="${XDG_CACHE_HOME:-$HOME/.cache}/qc-platform"
  local arch sha
  case "$(uname -m)" in
  x86_64 | amd64) arch=amd64 sha=$OSV_SCANNER_SHA256_AMD64 ;;
  aarch64 | arm64) arch=arm64 sha=$OSV_SCANNER_SHA256_ARM64 ;;
  *)
    echo "osv-scanner: no published Linux build for CPU type $(uname -m)" >&2
    return 1
    ;;
  esac
  local bin="$dir/osv-scanner-$OSV_SCANNER_VERSION-$arch"
  if [[ ! -x "$bin" ]]; then
    mkdir -p "$dir" || return 1
    curl --proto '=https' --tlsv1.2 --fail --silent --show-error --location --output "$bin.download" \
      "https://github.com/google/osv-scanner/releases/download/v${OSV_SCANNER_VERSION}/osv-scanner_linux_${arch}" || return 1
    echo "${sha}  $bin.download" | sha256sum --check --strict || return 1
    chmod +x "$bin.download" && mv "$bin.download" "$bin"
  fi
  "$bin" scan source --config=osv-scanner.toml --licenses="$ALLOWED_LICENSES" \
    --lockfile=package-lock.json --lockfile=portal/pnpm-lock.yaml &&
    "$bin" scan source --config=osv-scanner.toml --lockfile=uv.lock
}
migration_immutability_check() {
  if ! git rev-parse --verify --quiet refs/remotes/origin/main >/dev/null; then
    printf 'migration-immutability: refs/remotes/origin/main is missing; fetch origin/main before running verify (e.g. git fetch origin main)\n' >&2
    return 1
  fi
  local base
  base="$(git merge-base HEAD refs/remotes/origin/main)" || return 1
  local changed=()
  local file
  while IFS= read -r -d '' file; do
    if [[ "$file" == "server/db/schema.sql" || "$file" =~ ^server/db/[0-9]+_[^/]+\.sql$ ]]; then
      if [[ ! -f "$file" ]] || ! git diff --quiet "$base" -- "$file"; then
        changed+=("$file")
      fi
    fi
  done < <(git ls-tree -r -z --name-only "$base" -- server/db)
  if [[ "${#changed[@]}" -gt 0 ]]; then
    printf 'Already-merged migration file(s) changed against origin/main:\n' >&2
    printf '  %s\n' "${changed[@]}" >&2
    printf 'Applied migrations are byte-immutable (docs/DATABASE.md). Revert edits and add a new numbered migration instead.\n' >&2
    return 1
  fi
}
# step runs its command through timeout, which cannot call a shell function, so the function and its settings are exported for bash -c.
export OSV_SCANNER_VERSION OSV_SCANNER_SHA256_AMD64 OSV_SCANNER_SHA256_ARM64 ALLOWED_LICENSES
export -f osv_check migration_immutability_check
if [[ "$part" != tests ]]; then
  step "migration-immutability" 60 bash -c migration_immutability_check
  step "doc-links" 120 npm run --silent check:links
  for tool in ruff shellcheck shfmt; do command -v "$tool" >/dev/null 2>&1 || {
    echo "FAIL  lint: $tool is not installed (npm run tools:python)"
    exit 1
  }; done
  step "format" 180 npm run --silent format:check
  step "lint-python" 120 npm run --silent lint:py
  step "ml-tests" 120 npm run --silent ml:test
  step "lint-shell" 60 npm run --silent lint:sh
  step "dead-code" 300 npm run --silent lint:dead
  step "api-lint" 120 npm run --silent lint:api
  command -v reuse >/dev/null 2>&1 || {
    echo "FAIL  reuse-lint: the reuse tool is not installed (npm run tools:python)"
    exit 1
  }
  step "reuse-lint" 300 reuse lint
  step "scan-secrets" 60 npm run --silent scan:secrets
  step "dependency-check" 300 bash -c osv_check
  step "typecheck-server" 120 npm run --silent typecheck
  # The portal package's own build typechecks it (tsc -b) and writes public/, which git ignores.
  step "build-web" 300 npm run --silent build
fi
if [[ "$part" = checks ]]; then
  echo "verify: all checks passed (tests not run)"
  exit 0
fi
# Limit for the test step, about 25 percent above the measured time: a full run takes 567 s on a Postgres server (TEST_DATABASE_URL set, 720 s) and 992 s on the embedded database (1240 s).
# One part of 3 on a Postgres server took at most 369 s on a prior CI run, so a part gets 460 s. With the coverage report it took 445 s, so a part with coverage gets 1800 s: GitHub's runners for private repositories have 2 CPUs, and a part of 3 did not finish in 560 s there (2026-12-25). A part on the embedded database is not measured and keeps the full-run limit.
# A full run now writes coverage (about 25 percent slower: 445 s against 367 s for one part with and without it), so its limits are 2110 s on the embedded database (1689 s measured on 4 CPUs, 2026-12-25) and 900 s on a Postgres server.
tests_secs=1240
[[ -n "${TEST_DATABASE_URL:-}" ]] && tests_secs=720
[[ "$part" = all ]] && tests_secs=2110
[[ "$part" = all ]] && [[ -n "${TEST_DATABASE_URL:-}" ]] && tests_secs=900
[[ -n "${TEST_DATABASE_URL:-}" ]] && [[ -n "$shard" ]] && tests_secs=460
[[ -n "${TEST_DATABASE_URL:-}" ]] && [[ -n "$shard" ]] && [[ -n "$coverage_file" ]] && tests_secs=1800
# The counts below are read from TAP output. Node 23 and later print the spec format by default, also when stdout is not a terminal, so ask for TAP on stdout.
# A --test-reporter already in NODE_OPTIONS is removed first: Node needs one destination per reporter.
node_options=$(printf '%s' "${NODE_OPTIONS:-}" | sed -E 's/--test-reporter(-destination)?(=| )[^ ]+//g')
[[ -n "$shard" ]] && node_options="$node_options --test-shard=$shard"
reporters="--test-reporter=tap --test-reporter-destination=stdout"
# Coverage comes from c8 (the test:coverage script), which reads V8's coverage and the source maps tsx writes, so lines are TypeScript lines. Node's own --experimental-test-coverage marks lines of a function that never ran as covered without --enable-source-maps, and with it writes "undefined" line numbers that diff-cover cannot read (Node 24.22.2 and 26.13.0, measured 2026-10-30). c8 writes coverage/lcov.info with repository-relative paths; the file is moved to the path given.
# A full run (no part given) always writes coverage/lcov.info, so the changed-line coverage check below can read it.
[[ "$part" = all ]] && [[ -z "$coverage_file" ]] && coverage_file=coverage/lcov.info
test_script="test"
[[ -n "$coverage_file" ]] && test_script=test:coverage && mkdir -p "$(dirname "$coverage_file")"
# A JUnit report lets CI list each test with its result and time (Node docs, "Test runner", junit reporter). TEST_RESULTS_FILE names the file; unset, none is written.
if [[ -n "${TEST_RESULTS_FILE:-}" ]]; then
  mkdir -p "$(dirname "$TEST_RESULTS_FILE")"
  reporters="$reporters --test-reporter=junit --test-reporter-destination=$TEST_RESULTS_FILE"
fi
NODE_OPTIONS="$node_options $reporters" step "tests" "$tests_secs" npm run --silent "$test_script"
# Report the counts rather than trusting the exit code alone.
grep -E "^# (tests|pass|fail|cancelled|skipped|todo)" "$OUT/tests.log" | tr '\n' ' '
echo
grep -q "^# fail 0" "$OUT/tests.log" || {
  echo "FAIL  tests reported failures"
  exit 1
}
if [[ -n "$coverage_file" ]] && [[ "$coverage_file" != coverage/lcov.info ]]; then mv coverage/lcov.info "$coverage_file"; fi
# Changed-line coverage: the lines this branch adds or changes, compared with origin/main, must be at least 90 percent covered (Google Testing Blog, "Code coverage best practices", August 2020). On main the diff is empty and the check passes.
if [[ "$part" = all ]]; then
  command -v diff-cover >/dev/null 2>&1 || {
    echo "FAIL  coverage-check: diff-cover is not installed (npm run tools:python)"
    exit 1
  }
  git fetch --quiet origin +refs/heads/main:refs/remotes/origin/main || {
    echo "FAIL  coverage-check: could not fetch origin/main, so changed lines would be compared with an old base"
    exit 1
  }
  step "coverage-check" 120 diff-cover coverage/lcov.info --compare-branch=origin/main --fail-under=90
fi
echo "verify: all steps passed"
