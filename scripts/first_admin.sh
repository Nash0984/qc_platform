#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Creates the first system administrator in a hosted Postgres (Neon) database. It asks for the connection string without echoing it, makes a data key if none is saved, saves both to ./qcp-secrets.env with mode 600, and runs the admin:create script. The database migrates itself on first connect. Usage: bash scripts/first_admin.sh "Full Name" you@example.com
# @module scripts/first_admin
# @remarks
# Data handled: the database connection string and the data key, written only to a local file readable by its owner; the administrator's name and email.
# Access: run by whoever deploys the system, on their own computer; the secrets file is git-ignored and must never be committed.
set -euo pipefail
NAME="${1:?usage: first_admin.sh \"Full Name\" email}"
EMAIL="${2:?usage: first_admin.sh \"Full Name\" email}"
FILE=./qcp-secrets.env
# shellcheck source=/dev/null
if [ -f "$FILE" ]; then
  echo "Using saved $FILE"
  set -a
  . "$FILE"
  set +a
else
  read -r -s -p "Paste the Neon connection string (input hidden): " DATABASE_URL
  echo
  QCP_DATA_KEY="$(openssl rand -hex 32)"
  (
    umask 077
    printf "DATABASE_URL='%s'\nQCP_DATA_KEY='%s'\n" "$DATABASE_URL" "$QCP_DATA_KEY" >"$FILE"
  )
  echo "Saved $FILE. Keep it: the server needs the same two values. Never commit it."
  export DATABASE_URL QCP_DATA_KEY
fi
npm run -s admin:create -- --email "$EMAIL" --name "$NAME"
