#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Builds a native-auth browser fixture and runs isolated synthetic UI tests.
# @module scripts/browser_tests
# @remarks Data handled: synthetic test accounts and records only; no stored credentials are read or changed.
# Access: developer command; database and Clerk connections are removed from the child process only.
set -euo pipefail
npm run --silent build:browser-fixture
exec env -u DATABASE_URL -u DATABASE_URL_DIRECT \
  -u TEST_DATABASE_URL -u TEST_DATABASE_URL_DIRECT \
  -u CLERK_SECRET_KEY -u CLERK_PUBLISHABLE_KEY \
  -u VITE_CLERK_PUBLISHABLE_KEY \
  CALL_HASH_KEY=synthetic-browser-call-hash-key \
  QCP_BROWSER_BUILD_DIR=generated-artifacts/browser-build \
  node --import tsx --test --test-concurrency=1 "$@"
