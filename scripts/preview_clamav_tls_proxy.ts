// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file TLS-terminates the local synthetic preview connection and forwards the ClamAV protocol to loopback clamd.
 * @module scripts/preview_clamav_tls_proxy
 * @remarks
 * Data handled: scanner protocol bytes, including synthetic clean and EICAR smoke-test content. Never exposed on a public interface.
 * Access: child process of scripts/start-preview-with-clamav.sh only.
 */
import {readFileSync} from 'node:fs';
import {connect} from 'node:net';
import {createServer} from 'node:tls';

const certificatePath = process.env.CLAMAV_TLS_CERT;
const keyPath = process.env.CLAMAV_TLS_KEY;
const tcpPort = Number(process.env.CLAMAV_TCP_PORT ?? 3311);
const tlsPort = Number(process.env.CLAMAV_TLS_PORT ?? 3310);
if (!certificatePath || !keyPath)
  throw new Error('CLAMAV_TLS_CERT and CLAMAV_TLS_KEY must be set.');

const server = createServer(
  {
    cert: readFileSync(certificatePath),
    key: readFileSync(keyPath),
    minVersion: 'TLSv1.2',
  },
  secureSocket => {
    const scannerSocket = connect({host: '127.0.0.1', port: tcpPort});
    secureSocket.pipe(scannerSocket);
    scannerSocket.pipe(secureSocket);
    const closeBoth = () => {
      secureSocket.destroy();
      scannerSocket.destroy();
    };
    secureSocket.on('error', closeBoth);
    scannerSocket.on('error', closeBoth);
    secureSocket.on('close', () => scannerSocket.destroy());
    scannerSocket.on('close', () => secureSocket.destroy());
  },
);
server.on('error', error => {
  console.error(`Local ClamAV TLS proxy failed: ${error.message}`);
  process.exitCode = 1;
});
server.listen(tlsPort, '127.0.0.1', () => {
  console.log(`Local ClamAV TLS proxy listening on 127.0.0.1:${tlsPort}`);
});
