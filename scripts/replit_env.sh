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
# The upstream executable needs the C++ runtime supplied by Replit's Nix package.
if command -v patchelf >/dev/null && command -v gcc >/dev/null; then
  patchelf --set-rpath "$(dirname "$(gcc -print-file-name=libstdc++.so.6)"):$(dirname "$(gcc -print-file-name=libgcc_s.so.1)")" "$node_dir/bin/node"
fi
# Replit's installed npm/pnpm are separate from the npm bundled in the archive.
export PATH="$PWD/.config/npm/node_global/bin:$node_dir/bin:$PATH"
node --input-type=module -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 26 || (major === 26 && minor < 13)) {
    throw new Error("QC Platform requires Node 26.13 or newer.");
  }
'
