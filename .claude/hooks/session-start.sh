#!/bin/bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Claude Code SessionStart hook for cloud sessions: installs Node from .nvmrc (checksum checked), npm from devEngines, pnpm from packageManager in portal/package.json, the Python lint tools pinned in requirements-dev.txt, the npm and portal packages (only when a lockfile changed), the git hooks and the Chromium build the locked playwright-core needs, logs the Codacy CLI in when CODACY_API_TOKEN is set, and puts Node, PLAYWRIGHT_BROWSERS_PATH and LANG in the session environment.
# @module .claude/hooks/session-start
# @see README.md "Run it"
# @remarks
# Data handled: none; it reads CODACY_API_TOKEN from the environment and never prints it.
# Access: none - runs as the session user in a Claude Code cloud container.
set -euo pipefail
# Install logs go to stderr: SessionStart adds a hook's stdout to Claude's context.
exec 1>&2

# Cloud sessions only; a developer machine follows README.md "Run it".
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"
cache="${HOME}/.cache/qc-platform"
mkdir -p "$cache"

# Node: the version in .nvmrc, checked against nodejs.org's SHASUMS256.txt.
node_version="$(tr -d '[:space:]' <.nvmrc)"
node_dir="$cache/node-v${node_version}-linux-x64"
if [ ! -x "$node_dir/bin/node" ]; then
  tarball="node-v${node_version}-linux-x64.tar.xz"
  base="https://nodejs.org/dist/v${node_version}"
  (cd "$cache" &&
    curl -fsSLO "$base/$tarball" &&
    curl -fsSL "$base/SHASUMS256.txt" | grep " ${tarball}\$" | sha256sum -c - &&
    tar -xJf "$tarball" && rm -f "$tarball")
fi
export PATH="$node_dir/bin:$PATH"

# npm: the version in devEngines in package.json. pnpm: the version in packageManager in portal/package.json.
npm_version="$(node -p 'require("./package.json").devEngines.packageManager.version')"
pnpm_version="$(node -p 'require("./portal/package.json").packageManager.split("@")[1]')"
if [ "$(npm -v)" != "$npm_version" ]; then
  npm install -g "npm@${npm_version}"
fi
if [ "$(pnpm --dir portal -v 2>/dev/null || true)" != "$pnpm_version" ]; then
  npm install -g "pnpm@${pnpm_version}"
fi

# Lint and coverage tools the pre-commit hook and npm run verify need, at the versions in requirements-dev.txt.
# The hash file sits in the Python package folder, so a new container without the packages installs again.
pyhashes="$(python3 -I -c 'import sysconfig; print(sysconfig.get_path("purelib"))')/.qc-platform-session-start.sha256"
if ! sha256sum --check --status "$pyhashes" 2>/dev/null; then
  rm -f "$pyhashes"
  python3 -m pip install --quiet -r requirements-dev.txt
  sha256sum "$PWD/requirements-dev.txt" >"$pyhashes"
fi
# The pinned tools come right after Node on PATH, ahead of any older copy (such as one in ~/.local/bin).
py_scripts="$(python3 -I -c 'import sysconfig; print(sysconfig.get_path("scripts"))')"
export PATH="$node_dir/bin:$py_scripts:$PATH"

# Packages: install only when a lockfile or this script changed since the last good install.
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm ci
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json >"$hashes"
fi
portal_hashes=portal/node_modules/.session-start.sha256
if ! sha256sum --check --status "$portal_hashes" 2>/dev/null; then
  rm -f "$portal_hashes"
  pnpm --dir portal install --frozen-lockfile
  sha256sum .claude/hooks/session-start.sh portal/package.json portal/pnpm-lock.yaml >"$portal_hashes"
fi

# The pre-commit checks in .githooks/.
npm run --silent hooks

# Chromium for the letter PDF tests, at the build the locked playwright-core expects.
export PLAYWRIGHT_BROWSERS_PATH="$cache/pw"
npx --no-install playwright-core install chromium >/dev/null

# Codacy CLI login, only when the environment supplies the token. The token is never printed.
if [ -n "${CODACY_API_TOKEN:-}" ]; then
  command -v codacy >/dev/null || npm install -g @codacy/codacy-cloud-cli @codacy/analysis-cli
  codacy login --token "$CODACY_API_TOKEN" >/dev/null
fi

# Every session needs these on its PATH and environment.
{
  echo "export PATH=\"$node_dir/bin:$py_scripts:\$PATH\""
  echo "export PLAYWRIGHT_BROWSERS_PATH=\"$cache/pw\""
  echo 'export LANG=C.UTF-8'
} >>"${CLAUDE_ENV_FILE:-/dev/null}"
