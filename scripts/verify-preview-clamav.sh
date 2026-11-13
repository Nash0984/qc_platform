#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary

# @file Verifies the Replit preview scanner over trusted TLS with clean and EICAR test content.
# @module scripts/verify-preview-clamav
# @remarks
# Data handled: clean synthetic bytes and the harmless EICAR test string, uploaded only into a throwaway embedded test database.
# Access: synthetic-only check after scripts/start-preview-with-clamav.sh starts the local scanner; external database URLs are cleared.
set -euo pipefail
cd "$(dirname "$0")/.."

engine_version="$(clamscan --version | awk 'NR == 1 {print $2}' | cut -d/ -f1)"
if [[ "$engine_version" != "1.4.6" ]]; then
  echo "Expected ClamAV 1.4.6 for the preview smoke test; found $engine_version." >&2
  exit 1
fi
if [[ -z "${NODE_EXTRA_CA_CERTS:-}" || ! -r "$NODE_EXTRA_CA_CERTS" ]]; then
  echo "NODE_EXTRA_CA_CERTS must name the trusted local preview scanner certificate." >&2
  exit 1
fi

node --import tsx --input-type=module <<'NODE'
import assert from 'node:assert/strict';
import {scanForViruses} from './server/domain/documents/virus_scan.ts';

const setting = {url: 'tls://127.0.0.1:3310', timeoutMs: 30_000};
const allowedHosts = ['127.0.0.1:3310'];
const clean = await scanForViruses(
  Buffer.from('QC Platform synthetic ClamAV TLS smoke test\n'),
  setting,
  allowedHosts,
);
assert.deepEqual(clean, {outcome: 'clean'}, 'clean test content must be accepted');

const eicar =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const infected = await scanForViruses(
  Buffer.from(eicar),
  setting,
  allowedHosts,
);
assert.equal(infected.outcome, 'virus_found', 'EICAR must be detected');
if (infected.outcome !== 'virus_found') throw new Error('EICAR was not detected');
assert.ok(
  infected.signatures.includes('Eicar-Test-Signature'),
  'ClamAV must report Eicar-Test-Signature',
);
console.log(
  `ClamAV ${process.env.CLAMAV_EXPECTED_VERSION ?? '1.4.6'} TLS checks passed: clean content accepted; Eicar-Test-Signature detected.`,
);
NODE

# The service-level test must never inherit a development or production database.
unset DATABASE_URL DATABASE_URL_DIRECT TEST_DATABASE_URL TEST_DATABASE_URL_DIRECT
export QCP_PREVIEW_CLAMAV_URL='tls://127.0.0.1:3310'
export QCP_PREVIEW_CLAMAV_HOST='127.0.0.1:3310'
node --import tsx --test test/virus_scan.test.ts
