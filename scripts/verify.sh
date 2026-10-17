#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file The single check gate for the project: typechecks the server and web packages, builds the web app into a temporary folder, and runs every test, stopping at the first failure and naming the step. Each step has a time limit, and the test counts are checked as well as the exit code.
# @module scripts/verify
# @remarks
# Data handled: none; it runs code checks only and writes logs to a temporary folder that is deleted on exit.
# Access: run by a developer or CI job in the foreground; needs local node tooling and write access to a temp directory, with no credentials.
set -u
cd "$(dirname "$0")/.." || exit 1
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
step() { # name, seconds, command...
  local name="$1" secs="$2"
  shift 2
  local t0=$SECONDS
  if timeout "$secs" "$@" >"$OUT/$name.log" 2>&1; then
    echo "ok    $name ($((SECONDS - t0))s)"
  else
    echo "FAIL  $name (exit $?, $((SECONDS - t0))s) -- last lines:"
    tail -n 25 "$OUT/$name.log"
    exit 1
  fi
}
step "headers" 60 npx tsx scripts/check-headers.ts
step "scripts-listed" 60 npx tsx scripts/check-scripts.ts
for tool in ruff shellcheck shfmt; do command -v "$tool" >/dev/null 2>&1 || {
  echo "FAIL  lint: $tool is not installed (pipx install ruff shellcheck-py shfmt-py)"
  exit 1
}; done
step "format" 120 npm run --silent format:check
step "lint-python" 120 npm run --silent lint:py
step "lint-shell" 60 npm run --silent lint:sh
step "dead-code" 300 npm run --silent lint:dead
step "api-lint" 120 npm run --silent lint:api
command -v reuse >/dev/null 2>&1 || {
  echo "FAIL  reuse-lint: the reuse tool is not installed (pipx install reuse)"
  exit 1
}
step "reuse-lint" 300 reuse lint
step "scan-secrets" 60 npm run --silent scan:secrets
step "typecheck-server" 120 npx tsc --noEmit
step "typecheck-web" 180 npx --prefix web tsc -p web/tsconfig.app.json --noEmit
# The web build goes to a temporary folder so public/ (tracked) is not rewritten by a check.
# Tailwind and PostCSS resolve paths from the web folder, so the build runs from there.
step "build-web" 240 bash -c "cd web && node_modules/.bin/vite build --outDir '$OUT/web-dist' --emptyOutDir"
step "tests" 900 npm test --silent
# Report the counts rather than trusting the exit code alone.
grep -E "^# (tests|pass|fail|cancelled|skipped|todo)" "$OUT/tests.log" | tr '\n' ' '
echo
grep -q "^# fail 0" "$OUT/tests.log" || {
  echo "FAIL  tests reported failures"
  exit 1
}
echo "verify: all steps passed"
