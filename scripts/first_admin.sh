#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Creates the first agency administrator, or with --security-manager the first security manager (gate HG-14), in a hosted Postgres (Neon) database. When qcp-secrets.env (in the repository root) does not exist yet, it asks for the connection string without echoing it, refuses an empty or non-Postgres one, and saves only the connection string to that file with mode 600. It requires QCP_DATA_KEY (64 hex characters, the key the server uses) in the environment and never writes it to disk. It explicitly configures agency metadata before creating the account. Production schema migrations must be run separately with npm run db:migrate. Usage: bash scripts/first_admin.sh "Full Name" you@example.com [--security-manager]
# @module scripts/first_admin
# @remarks
# Data handled: the database connection string and the data key, written only to a local file readable by its owner; the administrator's or security manager's name and email.
# Access: run by whoever deploys the system, on their own computer; the secrets file is git-ignored and must never be committed.
set -euo pipefail
NAME="${1:?usage: first_admin.sh \"Full Name\" email}"
EMAIL="${2:?usage: first_admin.sh \"Full Name\" email}"
ROLE="${3:-}"
if [[ -z "${QCP_OWNER_INITIAL_PASSWORD:-}" ]]; then
  echo "Set QCP_OWNER_INITIAL_PASSWORD securely before setup. No account was created." >&2
  exit 2
fi
if [[ -n "$ROLE" ]] && [[ "$ROLE" != "--security-manager" ]]; then
  echo "The third word may only be --security-manager." >&2
  exit 2
fi
cd "$(dirname "$0")/.."
FILE=qcp-secrets.env
if [[ -f "$FILE" ]]; then
  echo "Using saved $FILE"
  set -a
  # shellcheck source=/dev/null
  . "./$FILE"
  set +a
else
  read -r -s -p "Paste the Neon connection string (input hidden): " DATABASE_URL
  echo
  case "$DATABASE_URL" in
  postgres://* | postgresql://*) ;;
  *)
    echo "That is not a Postgres connection string. It must start with postgres:// or postgresql://. Nothing was saved." >&2
    exit 1
    ;;
  esac
  case "$DATABASE_URL" in
  *"'"* | *$'\n'*)
    echo "The connection string has a quote or a line break, which this file cannot hold safely. Nothing was saved." >&2
    exit 1
    ;;
  esac
  (
    umask 077
    printf "DATABASE_URL='%s'\n" "$DATABASE_URL" >"$FILE"
  )
  echo "Saved $FILE with the connection string only. Never commit it."
  export DATABASE_URL
fi
if [[ -z "${QCP_DATA_KEY:-}" ]]; then
  echo "QCP_DATA_KEY is not set. Take the 64 hex character key from your secret store and export it, then run this again. The server must use the same key." >&2
  exit 1
fi
if ! printf '%s' "$QCP_DATA_KEY" | grep -Eq '^[0-9a-fA-F]{64}$'; then
  echo "QCP_DATA_KEY must be 64 hex characters. Set the same key the server uses, then run this again." >&2
  exit 1
fi
export QCP_DATA_KEY
if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "$FILE has no DATABASE_URL, so the administrator would be made in the local database. Fix the file and run this again." >&2
  exit 1
fi
npm run -s agency:configure
if [[ -n "$ROLE" ]]; then
  npm run -s admin:create -- --email "$EMAIL" --name "$NAME" --security-manager --password-from-env
else
  npm run -s admin:create -- --email "$EMAIL" --name "$NAME" --password-from-env
  echo "Next: make the agency's first security manager, who approves privileged roles (gate HG-14), with another person's name and email:"
  echo "  bash scripts/first_admin.sh \"Full Name\" email --security-manager"
fi
