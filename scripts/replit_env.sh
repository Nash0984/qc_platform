#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Loads the required Node toolchain for Replit, downloading the official checksum-verified archive if missing. Source this file from the repository root.
# @module scripts/replit_env
# @remarks
# Data handled: public toolchain files only; no credentials.
# Access: local developer shell; never opens a database.
set -euo pipefail
version="$(tr -d '[:space:]' <.nvmrc)"
case "$(uname -m)" in
x86_64 | amd64) arch=x64 ;;
aarch64 | arm64) arch=arm64 ;;
*)
  echo "Unsupported CPU for the Replit Node setup." >&2
  exit 1
  ;;
esac
cache="$PWD/.local/qc-runtime"
node_dir="$cache/node-v${version}-linux-${arch}"
if [ ! -x "$node_dir/bin/node" ]; then
  mkdir -p "$cache"
  archive="node-v${version}-linux-${arch}.tar.xz"
  base="https://nodejs.org/dist/v${version}"
  (
    cd "$cache"
    curl -fsSLo "$archive" "$base/$archive"
    curl -fsSL "$base/SHASUMS256.txt" | grep " ${archive}\$" | sha256sum -c -
    tar -xJf "$archive"
    rm "$archive"
  )
fi
# The official Node archive uses Nix-provided C++ and atomic runtimes. Keep the
# archive unchanged and expose the exact libraries via the loader search path.
if ! command -v gcc >/dev/null; then
  echo "The Nix GCC runtime is missing; install gcc-unwrapped before starting Node." >&2
  exit 1
fi
runtime_dirs=()
for soname in libstdc++.so.6 libgcc_s.so.1 libatomic.so.1; do
  library="$(gcc -print-file-name="$soname")"
  if [ "$library" = "$soname" ] || [ ! -f "$library" ]; then
    echo "The Nix GCC runtime does not provide $soname." >&2
    exit 1
  fi
  runtime_dirs+=("$(dirname "$library")")
done
runtime_path="$(IFS=:; echo "${runtime_dirs[*]}")"
export LD_LIBRARY_PATH="$runtime_path${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
# Replit's installed npm/pnpm are separate from the npm bundled in the archive.
export PATH="$PWD/.config/npm/node_global/bin:$node_dir/bin:$PATH"
# Use Replit's installed system Chromium explicitly, without pretending it is
# a downloaded Playwright browser. A supplied override is never replaced.
if [ -z "${QCP_PDF_BROWSER_EXECUTABLE+x}" ] && command -v chromium >/dev/null; then
  export QCP_PDF_BROWSER_EXECUTABLE="$(command -v chromium)"
fi
node --input-type=module -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 26 || (major === 26 && minor < 13)) {
    throw new Error("QC Platform requires Node 26.13 or newer.");
  }
'
expected_npm="$(node -p 'require("./package.json").devEngines.packageManager.version')"
if [ "$(npm --version)" != "$expected_npm" ]; then
  echo "Expected npm $expected_npm; restore the pinned package manager before starting." >&2
  exit 1
fi
