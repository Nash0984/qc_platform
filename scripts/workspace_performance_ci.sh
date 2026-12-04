#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Runs every workspace performance profile sequentially and retains failure diagnostics.
# @module scripts/workspace_performance_ci
# @remarks Data handled: fictional fixture measurements and build/test logs only; no deployment credentials.
# Access: CI or developer command; database isolation is enforced by browser_tests.sh.
set -euo pipefail
cd "$(dirname "$0")/.."
reports=generated-artifacts/workspace-performance
mkdir -p "$reports"
rm -f "$reports/current.json" "$reports/run.log"
# Prevent a developer's partial rerun setting from weakening the CI gate.
unset WORKSPACE_PERF_PROFILES
export WORKSPACE_PERF_REPORT="$reports/current.json"
timeout 25m npm run test:workspace-performance 2>&1 | tee "$reports/run.log"
