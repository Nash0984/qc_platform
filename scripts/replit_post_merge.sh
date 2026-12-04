#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Restores locked dependencies and rebuilds the existing portal after a Replit task merge. Never migrates, seeds or opens a database.
# @module scripts/replit_post_merge
# @remarks
# Data handled: dependency manifests and compiled public assets; no personal data.
# Access: local workspace setup only.
set -euo pipefail
cd "$(dirname "$0")/.."
unset DATABASE_URL DATABASE_URL_DIRECT TEST_DATABASE_URL
# shellcheck source=scripts/replit_env.sh
source scripts/replit_env.sh
npm ci
pnpm --dir portal install --frozen-lockfile
# Restore the tracked Python lock through Replit's existing package manager.
# Explicit language selection avoids choosing the root Node application.
upm -l python3-uv install
npm run build
npm run typecheck
