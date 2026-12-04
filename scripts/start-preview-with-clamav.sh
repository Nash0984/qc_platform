#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Starts the synthetic Replit preview with a version-checked local ClamAV scanner behind a trusted local TLS proxy.
# @module scripts/start-preview-with-clamav
# @remarks
# Data handled: ClamAV signatures and synthetic clean/EICAR test bytes in the local cache; no user documents are used by the smoke test.
# Access: Replit development workflow only. Production must use an agency-managed scanner and certificate.
set -euo pipefail
cd "$(dirname "$0")/.."

readonly ALLOWED_CLAMAV_VERSION=1.4.6
readonly SCANNER_PORT=3311
readonly TLS_PORT=3310
readonly STATE_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/qc-platform/clamav-preview"
readonly DATABASE_DIR="$STATE_DIR/database"
readonly RUNTIME_DIR="$STATE_DIR/runtime"
readonly TLS_CERT="$RUNTIME_DIR/preview-scanner.crt"
readonly TLS_KEY="$RUNTIME_DIR/preview-scanner.key"

missing=()
for command_name in clamd clamscan freshclam openssl; do
  command -v "$command_name" >/dev/null 2>&1 || missing+=("$command_name")
done
if ! command -v flock >/dev/null 2>&1; then
  echo "Preview startup requires flock to protect the scanner certificate." >&2
  exit 1
fi
if (("${#missing[@]}")); then
  printf 'WARNING: local ClamAV preview scanner is unavailable (%s); starting the synthetic preview without it. Uploads remain fail-closed.\n' "${missing[*]}" >&2
  exec npm run dev
fi

version="$(clamscan --version | awk 'NR == 1 {print $2}' | cut -d/ -f1)"
if [[ "$version" != "$ALLOWED_CLAMAV_VERSION" ]]; then
  echo "Refusing to start the preview scanner: clamscan is $version; the allowed ClamAV version is $ALLOWED_CLAMAV_VERSION." >&2
  exit 1
fi
echo "Preview ClamAV engine: $ALLOWED_CLAMAV_VERSION (required)"

mkdir -p "$DATABASE_DIR" "$RUNTIME_DIR"
# Hold the lock through child shutdown so another start cannot rotate a live proxy's certificate.
exec 9>"$STATE_DIR/preview.lock"
if ! flock -n 9; then
  echo "Preview scanner is already running; stop its owning workflow before restarting." >&2
  exit 1
fi
cat >"$RUNTIME_DIR/freshclam.conf" <<EOF
DatabaseDirectory $DATABASE_DIR
DatabaseMirror database.clamav.net
UpdateLogFile $RUNTIME_DIR/freshclam.log
LogFileMaxSize 2M
EOF
cat >"$RUNTIME_DIR/clamd.conf" <<EOF
DatabaseDirectory $DATABASE_DIR
TemporaryDirectory $RUNTIME_DIR
LogFile $RUNTIME_DIR/clamd.log
LogFileMaxSize 2M
PidFile $RUNTIME_DIR/clamd.pid
Foreground yes
TCPSocket $SCANNER_PORT
TCPAddr 127.0.0.1
StreamMaxLength 25M
MaxThreads 4
EOF

if ! freshclam --config-file="$RUNTIME_DIR/freshclam.conf"; then
  echo "Refusing to start the preview scanner: FreshClam could not update signatures." >&2
  exit 1
fi

# This certificate is only a local trust anchor. Rotate it at each workflow
# start so a long-lived cache never leaves the preview with an expired cert.
rm -f "$TLS_CERT" "$TLS_KEY"
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout "$TLS_KEY" -out "$TLS_CERT" \
  -subj "/CN=QC Platform local preview scanner" \
  -addext "subjectAltName=IP:127.0.0.1" \
  -addext "basicConstraints=critical,CA:TRUE" \
  -addext "keyUsage=critical,digitalSignature,keyEncipherment,keyCertSign"
chmod 600 "$TLS_KEY"

clamd --config-file="$RUNTIME_DIR/clamd.conf" &
clamd_pid=$!
proxy_pid=""
app_pid=""
cleanup() {
  for pid in "$app_pid" "$proxy_pid" "$clamd_pid"; do
    if [[ -n "$pid" ]]; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

ready=0
for _ in {1..30}; do
  if ! kill -0 "$clamd_pid" 2>/dev/null; then
    echo "ClamAV daemon exited before becoming ready; see $RUNTIME_DIR/clamd.log." >&2
    exit 1
  fi
  if (echo >"/dev/tcp/127.0.0.1/$SCANNER_PORT") >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [[ "$ready" != 1 ]]; then
  echo "ClamAV daemon did not become ready; see $RUNTIME_DIR/clamd.log." >&2
  exit 1
fi

export CLAMAV_TLS_CERT="$TLS_CERT"
export CLAMAV_TLS_KEY="$TLS_KEY"
export CLAMAV_TCP_PORT="$SCANNER_PORT"
export CLAMAV_TLS_PORT="$TLS_PORT"
node --import tsx scripts/preview_clamav_tls_proxy.ts >"$RUNTIME_DIR/tls-proxy.log" 2>&1 &
proxy_pid=$!

tls_ready=0
for _ in {1..30}; do
  if ! kill -0 "$proxy_pid" 2>/dev/null; then
    echo "Local TLS proxy exited before becoming ready; see $RUNTIME_DIR/tls-proxy.log." >&2
    exit 1
  fi
  if (echo >"/dev/tcp/127.0.0.1/$TLS_PORT") >/dev/null 2>&1; then
    tls_ready=1
    break
  fi
  sleep 1
done
if [[ "$tls_ready" != 1 ]]; then
  echo "Local TLS proxy did not become ready; see $RUNTIME_DIR/tls-proxy.log." >&2
  exit 1
fi

export NODE_EXTRA_CA_CERTS="$TLS_CERT"
bash scripts/verify-preview-clamav.sh
QCP_ALLOW_DEV_KEY=1 node --import tsx server/server.ts &
app_pid=$!
wait "$app_pid"
