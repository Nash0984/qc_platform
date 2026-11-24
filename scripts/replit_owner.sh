#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Sets up the first persistent software owner in an isolated, unseeded Replit development database, claims an existing operator-identified account, or rebuilds and starts that copy. Never promotes a demo fixture.
# @module scripts/replit_owner
# @see scripts/create_admin.ts
# @remarks
# Data handled: account name, email and an initial password stored only as a hash. Both setup modes read a Replit Secret without printing it.
# Access: trusted workspace operator, not a public registration endpoint. Development only; cannot select an external database.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "${NODE_ENV:-}" = production ]; then
  echo "This command is for an isolated development copy, not production." >&2
  exit 1
fi
mode="${1:-}"
case "$mode" in
owner)
  if [ "$#" -ne 2 ]; then
    echo 'Usage: bash scripts/replit_owner.sh owner email' >&2
    exit 2
  fi
  ;;
setup | setup-secret)
  if [ "$#" -ne 3 ] && { [ "$#" -ne 4 ] || [ "$4" != --security-manager ]; }; then
    echo 'Usage: bash scripts/replit_owner.sh setup "Full Name" email [--security-manager]' >&2
    exit 2
  fi
  ;;
start)
  if [ "$#" -ne 1 ]; then
    echo 'Usage: bash scripts/replit_owner.sh start' >&2
    exit 2
  fi
  ;;
*)
  echo 'Use: bash scripts/replit_owner.sh setup "Full Name" email [--security-manager]' >&2
  echo 'Or:  bash scripts/replit_owner.sh owner email' >&2
  echo 'Or:  bash scripts/replit_owner.sh start' >&2
  exit 2
  ;;
esac
if [ "$mode" = setup ] || [ "$mode" = setup-secret ]; then
  if [ -z "${QCP_OWNER_INITIAL_PASSWORD:-}" ]; then
    echo "Set the initial password using Replit Secrets before running setup." >&2
    exit 1
  fi
fi
# Fixed destination: neither injected credentials nor a caller's QCP_DB_DIR may redirect this command.
unset DATABASE_URL DATABASE_URL_DIRECT TEST_DATABASE_URL
export NODE_ENV=development QCP_ALLOW_DEV_KEY=1 QCP_DB_DIR=data/replit-owner
export QCP_SOFTWARE_OWNER_SOLO=1 QCP_SOFTWARE_OWNER_LOCAL=1
export HOST=0.0.0.0 PORT=5000 BASE_URL="https://${REPLIT_DEV_DOMAIN:?Run this command inside the Replit workspace}"
# shellcheck source=scripts/replit_env.sh
source scripts/replit_env.sh
if [ "$mode" = owner ] || [ "$mode" = setup ] || [ "$mode" = setup-secret ]; then
  npm run -s agency:configure
fi
if [ "$mode" = owner ]; then
  node --import tsx scripts/claim_software_owner.ts --email "$2" --confirm-software-ownership
elif [ "$mode" = setup ] || [ "$mode" = setup-secret ]; then
  extra=()
  if [ "$#" -eq 4 ]; then extra=(--security-manager); fi
  extra+=(--password-from-env)
  node --import tsx scripts/create_admin.ts --name "$2" --email "$3" "${extra[@]}"
  if [ "$#" -eq 3 ]; then
    node --import tsx scripts/claim_software_owner.ts --email "$3" --confirm-software-ownership
  fi
  echo 'This copy uses data/replit-owner. It did not change the demo preview.'
  echo 'To use it in preview, change Start application to: bash scripts/replit_owner.sh start'
else
  # Reject accidental public scanner mappings before opening any listeners.
  python3 -I scripts/check_replit_network.py
  if [ ! -d "$QCP_DB_DIR" ]; then
    echo "Set up the first account in a private Shell before starting this copy." >&2
    exit 1
  fi
  # The running app does not need the temporary bootstrap credential.
  unset QCP_OWNER_INITIAL_PASSWORD
  # public/ is generated and deliberately untracked. Rebuild from the checked-out
  # portal so a fresh clone or branch change cannot serve missing or stale assets.
  # A failed build stops startup instead of leaving a misleading API-only preview.
  NODE_ENV=production npm run build
  # The preview scanner is local, TLS-wrapped, version-checked and tested with
  # synthetic clean and EICAR content before the app starts. Uploads still fail
  # closed if the optional scanner cannot be started.
  exec bash scripts/start-preview-with-clamav.sh
fi
