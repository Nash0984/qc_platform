#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Sets up a self-hosted GitHub Actions runner for this repository on a fresh Ubuntu 24.04 virtual machine (ARM64 or x64), such as an Oracle Cloud Always Free Ampere A1 machine. It installs Docker Engine from Docker's apt repository, makes the runner user qcp-ci in the docker group, allowed to run only apt-get as root through sudo, downloads the pinned runner release for the CPU type and checks its SHA-256, registers it unattended with the label qcp-ci, and installs and starts it as a systemd service with the runner's own svc.sh. Running it again skips what is done. Usage: sudo bash scripts/ci_runner_setup.sh <registration token>, or with the token in ACTIONS_RUNNER_INPUT_TOKEN (sudo --preserve-env=ACTIONS_RUNNER_INPUT_TOKEN).
# @module scripts/ci_runner_setup
# @remarks
# Data handled: no personal data. The one-time runner registration token is passed to config.sh in an environment variable only; it is never written to a file, put on a command line or printed.
# Access: run as root (sudo) by the repository owner on the runner machine; the token comes from repository Settings, Actions, Runners (admin access to the repository). Needs network access to download.docker.com, the Ubuntu mirrors and github.com.
set -euo pipefail

# Version pins. The runner release and the SHA-256 GitHub publishes for each Linux build in its
# release notes (github.com/actions/runner/releases/tag/v2.338.2, the latest release, read
# 2026-11-08; both hashes also matched the downloaded files). To update, change all three together
# from one release's notes. A configured runner updates itself after that (GitHub docs, "Self-hosted
# runners", automatic updates), so the pin sets the first install only.
RUNNER_VERSION=2.338.2
RUNNER_SHA256_X64=baebf204307bac6193480852732f0aba2ae97b6c5597c244f4d5558390147c40
RUNNER_SHA256_ARM64=670adb2f268fe21dcbb58b3db0e0aa9d5b3bddfe2c651481336e561ff86de945
# The runner label, the runner's Linux user and the repository it serves. Graham O'Neill approved
# the label qcp-ci on 2026-11-08; the user takes the same name and the runner lives in its home.
# .github/workflows/verify.yml reads the label from the repository variable QCP_RUNNER.
RUNNER_LABEL=qcp-ci
RUNNER_USER=$RUNNER_LABEL
REPO_URL=https://github.com/Nash0984/qc_platform
# Docker Engine from Docker's own apt repository (docs.docker.com/engine/install/ubuntu, read 2026-11-08).
DOCKER_APT_URL=https://download.docker.com/linux/ubuntu
DOCKER_PACKAGES=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin)
# git for actions/checkout; python3-venv and libmagic1 for npm run tools:python (reuse imports
# python-magic); a Java runtime for the Codacy coverage reporter's Java build, which verify.yml
# runs on ARM64 because Codacy publishes no checksum for its ARM build.
BASE_PACKAGES=(ca-certificates curl git python3-venv libmagic1 default-jre-headless)

fail() {
  echo "ci_runner_setup: $*" >&2
  exit 1
}

[ "$(id -u)" -eq 0 ] || fail "run it with sudo: sudo bash ci_runner_setup.sh <registration token>"
# shellcheck source=/dev/null
. /etc/os-release
[ "${ID:-}" = ubuntu ] || fail "this script supports Ubuntu only; this machine runs ${ID:-an unknown system}"
case "$(uname -m)" in
x86_64 | amd64) runner_arch=x64 runner_sha=$RUNNER_SHA256_X64 ;;
aarch64 | arm64) runner_arch=arm64 runner_sha=$RUNNER_SHA256_ARM64 ;;
*) fail "GitHub publishes no Linux runner for CPU type $(uname -m)" ;;
esac
# The token comes from the first argument or from ACTIONS_RUNNER_INPUT_TOKEN, the name the runner's
# config.sh reads itself (src/Runner.Listener/CommandSettings.cs, v2.338.2). It reaches config.sh
# only through that variable, so it is never on a command line, in a file or in the output.
token="${1:-${ACTIONS_RUNNER_INPUT_TOKEN:-}}"
unset ACTIONS_RUNNER_INPUT_TOKEN

export DEBIAN_FRONTEND=noninteractive
echo "== System packages"
apt-get update -q
apt-get install -y -q "${BASE_PACKAGES[@]}"

echo "== Docker Engine"
install -m 0755 -d /etc/apt/keyrings
if [ ! -s /etc/apt/keyrings/docker.asc ]; then
  curl -fsSL "$DOCKER_APT_URL/gpg" -o /etc/apt/keyrings/docker.asc
fi
chmod a+r /etc/apt/keyrings/docker.asc
cat >/etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: $DOCKER_APT_URL
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
apt-get update -q
apt-get install -y -q "${DOCKER_PACKAGES[@]}"
systemctl enable --now docker

echo "== Runner user $RUNNER_USER"
id -u "$RUNNER_USER" >/dev/null 2>&1 || useradd --create-home --shell /bin/bash "$RUNNER_USER"
usermod -aG docker "$RUNNER_USER"
# sudo for the runner user is apt-get only, with no password (Graham O'Neill, 2026-11-08). The
# workflow's self-hosted Chromium step installs the system packages Playwright lists with
# sudo apt-get. Playwright's own --with-deps runs sudo -- sh -c, and a rule for sh is full root.
# The drop-in is checked with visudo before it replaces the old one; an older full-sudo entry
# from an earlier run of this script is overwritten.
sudoers="/etc/sudoers.d/$RUNNER_USER"
apt_get="$(command -v apt-get)"
echo "$RUNNER_USER ALL=(root) NOPASSWD: $apt_get" >"$sudoers.new"
chmod 0440 "$sudoers.new"
visudo -cf "$sudoers.new" >/dev/null || {
  rm -f "$sudoers.new"
  fail "the sudoers entry for $RUNNER_USER did not pass visudo; nothing was changed"
}
mv "$sudoers.new" "$sudoers"
home="$(getent passwd "$RUNNER_USER" | cut -d: -f6)"
dir="$home/actions-runner"
as_runner() { runuser -u "$RUNNER_USER" -- "$@"; }

if [ -f "$dir/.runner" ]; then
  echo "== Runner already configured in $dir; it keeps itself up to date"
else
  echo "== GitHub Actions runner $RUNNER_VERSION ($runner_arch)"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  tarball="actions-runner-linux-$runner_arch-$RUNNER_VERSION.tar.gz"
  curl -fsSL -o "$tmp/$tarball" \
    "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/$tarball"
  echo "$runner_sha  $tmp/$tarball" | sha256sum --check --strict
  install -d -o "$RUNNER_USER" -g "$RUNNER_USER" "$dir"
  as_runner tar -xzf "$tmp/$tarball" -C "$dir"
  # The runner's own list of the system libraries it needs (.NET).
  (cd "$dir" && ./bin/installdependencies.sh)
  [ -n "$token" ] || fail "give the registration token: sudo bash ci_runner_setup.sh <token> (repository Settings, Actions, Runners, New self-hosted runner)"
  echo "== Registering with $REPO_URL, label $RUNNER_LABEL"
  (cd "$dir" && ACTIONS_RUNNER_INPUT_TOKEN="$token" as_runner ./config.sh \
    --url "$REPO_URL" --labels "$RUNNER_LABEL" --work _work --unattended --replace)
fi
token=""

echo "== Service"
cd "$dir"
[ -f .service ] || ./svc.sh install "$RUNNER_USER"
./svc.sh start
