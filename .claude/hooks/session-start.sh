#!/bin/bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Claude Code SessionStart hook for cloud sessions: saves the session environment as soon as Node is in place, then installs Node from .nvmrc (checksum checked), npm from devEngines, pnpm from packageManager in portal/package.json, the hash-pinned Python lint tools from requirements-dev.txt into .venv, the npm and portal packages (only when a lockfile changed), the Chromium build the locked playwright-core needs, and the tesseract and poppler packages the scanned-document tests call and, when the Postgres server software is present, its pgvector package (apt, not version-pinned; a failed install is noted in the summary line); puts Node, PLAYWRIGHT_BROWSERS_PATH and LANG in the session environment. Its stdout is one line for Claude: the tool versions it set up, or the line where it failed.
# @module .claude/hooks/session-start
# @see README.md "Run it"
# @remarks
# Data handled: none.
# Access: none - runs as the session user in a Claude Code cloud container.
set -euo pipefail
# Install logs go to stderr. Stdout (kept on fd 3) carries one summary line, which SessionStart adds to Claude's context.
exec 3>&1 1>&2
trap 'echo "session-start: failed at line $LINENO; the session may not have the tools in .nvmrc, package.json and requirements-dev.txt" >&3' ERR

# Cloud sessions only; a developer machine follows README.md "Run it".
if [[ "${CLAUDE_CODE_REMOTE:-}" != "true" ]]; then
  echo "session-start: not a cloud session (CLAUDE_CODE_REMOTE is not true); set up the tools by hand per README.md" >&3
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"
cache="${HOME}/.cache/qc-platform"
mkdir -p "$cache"

# Node: the version in .nvmrc, checked against nodejs.org's SHASUMS256.txt.
node_version="$(tr -d '[:space:]' <.nvmrc)"
case "$(uname -m)" in
x86_64 | amd64) node_arch=x64 ;;
aarch64 | arm64) node_arch=arm64 ;;
*)
  echo "session-start: no Node build for CPU type $(uname -m); install Node from .nvmrc by hand" >&2
  exit 1
  ;;
esac
node_dir="$cache/node-v${node_version}-linux-${node_arch}"
if [[ ! -x "$node_dir/bin/node" ]]; then
  tarball="node-v${node_version}-linux-${node_arch}.tar.xz"
  base="https://nodejs.org/dist/v${node_version}"
  (cd "$cache" &&
    curl --proto '=https' --tlsv1.2 -fsSLO "$base/$tarball" &&
    curl --proto '=https' --tlsv1.2 -fsSL "$base/SHASUMS256.txt" | grep " ${tarball}\$" | sha256sum -c - &&
    tar -xJf "$tarball" && rm -f "$tarball")
fi
export PATH="$node_dir/bin:$PATH"
# Save the environment now, before any later step can fail, so the session still gets this Node.
env_file="${CLAUDE_ENV_FILE:-/dev/null}"
{
  echo "export PATH=\"$node_dir/bin:$PWD/.venv/bin:\$PATH\""
  echo "export PLAYWRIGHT_BROWSERS_PATH=\"$cache/pw\""
  echo 'export LANG=C.UTF-8'
} >"$env_file"

# npm: optional version in devEngines in package.json. pnpm: the version in packageManager in portal/package.json.
npm_version="$(node -p 'require("./package.json").devEngines?.packageManager?.version ?? ""')"
pnpm_version="$(node -p 'require("./portal/package.json").packageManager.split("@")[1]')"
if [[ -n "$npm_version" ]] && [[ "$(npm -v)" != "$npm_version" ]]; then
  npm install -g "npm@${npm_version}"
fi
if [[ "$(pnpm --dir portal -v 2>/dev/null || true)" != "$pnpm_version" ]]; then
  npm install -g "pnpm@${pnpm_version}"
fi

# Lint and coverage tools npm run verify needs: npm run tools:python makes .venv and
# installs requirements-dev.txt with pip --require-hashes. Runs again only when that file or this script changes.
pyhashes=.venv/.session-start.sha256
if ! sha256sum --check --status "$pyhashes" 2>/dev/null; then
  rm -f "$pyhashes"
  npm run --silent tools:python
  sha256sum .claude/hooks/session-start.sh requirements-dev.txt >"$pyhashes"
fi
export PATH="$node_dir/bin:$PWD/.venv/bin:$PATH"

# Packages: install only when a lockfile or this script changed since the last good install.
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm ci --ignore-scripts
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json >"$hashes"
fi
portal_hashes=portal/node_modules/.session-start.sha256
if ! sha256sum --check --status "$portal_hashes" 2>/dev/null; then
  rm -f "$portal_hashes"
  pnpm --dir portal install --frozen-lockfile --ignore-scripts
  sha256sum .claude/hooks/session-start.sh portal/package.json portal/pnpm-lock.yaml >"$portal_hashes"
fi

# Chromium for the letter PDF tests, at the build the locked playwright-core expects.
export PLAYWRIGHT_BROWSERS_PATH="$cache/pw"
npx --no-install playwright-core install chromium >/dev/null

# tesseract (English and Spanish) and poppler-utils (pdftoppm): the wage-image and mailroom tests call them
# (server/domain/documents/wage_extraction.ts, server/domain/mailroom/neural_reader.ts). The package names match the Dockerfile.
# Without tesseract, test/case_evidence_review.test.ts "one monthly QC figure" fails with status "unavailable".
# These come from the Ubuntu package archive, which apt checks by signature. Unlike Node and the Python tools they are not pinned
# by version or hash, because the Dockerfile installs the same packages the same way. Only two tests need them, so a failed
# install adds a note to the summary line and the rest of the session still starts.
# One apt step for every package this hook adds. env sets the variable on the apt-get command itself: sudo resets the environment, so an export would not reach it.
apt_install() {
  local as_root=()
  [[ "$(id -u)" = 0 ]] || as_root=(sudo)
  "${as_root[@]}" env DEBIAN_FRONTEND=noninteractive apt-get update -qq &&
    "${as_root[@]}" env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends "$@"
}
tesseract_langs="$(tesseract --list-langs 2>/dev/null || true)"
ocr_note=""
if ! command -v tesseract >/dev/null || ! command -v pdftoppm >/dev/null ||
  ! grep -qx eng <<<"$tesseract_langs" || ! grep -qx spa <<<"$tesseract_langs"; then
  # The note goes in the summary line on fd 3, the only output Claude reads.
  apt_install poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-spa || ocr_note=", OCR install failed (tesseract and poppler-utils; scanned-image tests will fail)"
fi

# pgvector for the Postgres server software, when the session has it: test/hosted_postgres_setup.test.ts starts a throwaway server
# and runs CREATE EXTENSION vector. Without the extension files, six tests fail with 'extension "vector" is not available'.
# The server counts as installed the way binDir in test/hosted_cluster.ts decides it: the folder QCP_PG_BIN names, else the one
# pg_config reports, holds both initdb and pg_ctl. pg_config alone is not enough: libpq-dev provides it too, and the pgvector
# package would pull in a whole server. The package name carries the server's major version. Ubuntu's build is older than the
# pgvector/pgvector image .semaphore/semaphore.yml uses, and the tests pass on it.
pgvector_note=""
if command -v pg_config >/dev/null; then
  pg_bin="${QCP_PG_BIN:-$(pg_config --bindir)}"
  if [[ -x "$pg_bin/initdb" && -x "$pg_bin/pg_ctl" && ! -e "$(pg_config --sharedir)/extension/vector.control" ]]; then
    pg_major="$(pg_config --version | sed -E 's/^PostgreSQL ([0-9]+).*/\1/')"
    apt_install "postgresql-${pg_major}-pgvector" || pgvector_note=", pgvector install failed (postgresql-${pg_major}-pgvector; hosted Postgres setup tests will fail)"
  fi
fi

# The versions the session now has, checked against the pinned ones.
[[ "$(node -v)" = "v${node_version}" ]] && [[ "$(npm -v)" = "$npm_version" ]] && [[ "$(pnpm --dir portal -v)" = "$pnpm_version" ]]
echo "session-start: ready: node $(node -v), npm $(npm -v), pnpm $(pnpm --dir portal -v), $(.venv/bin/reuse --version | head -1), $(.venv/bin/ruff --version), $(command -v tesseract >/dev/null && tesseract --version 2>&1 | head -1 || echo "no tesseract")${ocr_note}${pgvector_note}" >&3
