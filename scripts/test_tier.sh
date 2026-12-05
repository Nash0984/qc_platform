#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Runs one tier of the tests: "fast" is every test that does not start the whole application, plus the access matrix and the every-route guard; "slow" is the tests that start the whole application; "all" is both.
# @module scripts/test_tier
# @remarks
# Data handled: none; it runs the tests, which use synthetic data only.
# Access: run by a developer or CI job; needs local node tooling and no credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
tier="${1:-all}"
keep='access.matrix|routes.guard'
fast() {
  grep -LE "apiEnv|bootWorld" test/*.test.ts
  grep -lE "$keep" test/*.test.ts | grep -E "$keep"
}
all() { ls test/*.test.ts; }
case "$tier" in
fast) files=$(fast | sort -u) ;;
slow) files=$(comm -23 <(all | sort -u) <(fast | sort -u)) ;;
all) files=$(all) ;;
*)
  echo "usage: test_tier.sh fast|slow|all" >&2
  exit 2
  ;;
esac
# shellcheck disable=SC2086
exec node --import tsx --test --test-concurrency=3 $files
