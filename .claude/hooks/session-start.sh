#!/bin/bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Claude Code SessionStart hook for cloud sessions: saves the session environment as soon as Node is in place, then installs Node from .nvmrc (checksum checked), npm from devEngines, pnpm from packageManager in portal/package.json, the hash-pinned Python lint tools from requirements-dev.txt into .venv, the npm and portal packages (only when a lockfile changed), the git hooks and the Chromium build the locked playwright-core needs and puts Node, PLAYWRIGHT_BROWSERS_PATH and LANG in the session environment. Its stdout is one line for Claude: the tool versions it set up, or the line where it failed.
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
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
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
if [ ! -x "$node_dir/bin/node" ]; then
  tarball="node-v${node_version}-linux-${node_arch}.tar.xz"
  base="https://nodejs.org/dist/v${node_version}"
  (cd "$cache" &&
    curl -fsSLO "$base/$tarball" &&
    curl -fsSL "$base/SHASUMS256.txt" | grep " ${tarball}\$" | sha256sum -c - &&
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

# npm: the version in devEngines in package.json. pnpm: the version in packageManager in portal/package.json.
npm_version="$(node -p 'require("./package.json").devEngines.packageManager.version')"
pnpm_version="$(node -p 'require("./portal/package.json").packageManager.split("@")[1]')"
if [ "$(npm -v)" != "$npm_version" ]; then
  npm install -g "npm@${npm_version}"
fi
if [ "$(pnpm --dir portal -v 2>/dev/null || true)" != "$pnpm_version" ]; then
  npm install -g "pnpm@${pnpm_version}"
fi

# Lint and coverage tools the pre-commit hook and npm run verify need: npm run tools:python makes .venv and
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
  npm ci
  sha256sum .claude/hooks/session-start.sh package.json package-lock.json >"$hashes"
fi
portal_hashes=portal/node_modules/.session-start.sha256
if ! sha256sum --check --status "$portal_hashes" 2>/dev/null; then
  rm -f "$portal_hashes"
  pnpm --dir portal install --frozen-lockfile
  sha256sum .claude/hooks/session-start.sh portal/package.json portal/pnpm-lock.yaml >"$portal_hashes"
fi

# The pre-commit checks in .githooks/ (git config needs a git checkout).
if git rev-parse --git-dir >/dev/null 2>&1; then
  npm run --silent hooks
fi

# Chromium for the letter PDF tests, at the build the locked playwright-core expects.
export PLAYWRIGHT_BROWSERS_PATH="$cache/pw"
npx --no-install playwright-core install chromium >/dev/null

# The versions the session now has, checked against the pinned ones.
[ "$(node -v)" = "v${node_version}" ] && [ "$(npm -v)" = "$npm_version" ] && [ "$(pnpm --dir portal -v)" = "$pnpm_version" ]
echo "session-start: ready: node $(node -v), npm $(npm -v), pnpm $(pnpm --dir portal -v), $(.venv/bin/reuse --version | head -1), $(.venv/bin/ruff --version)" >&3
