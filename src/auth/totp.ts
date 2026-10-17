// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Time-based one-time password helpers: create a secret, check a code with replay information, and make recovery codes and a QR image.
 * @module auth/totp
 * @see RFC 6238 (named in docs/AUTH_DESIGN.md)
 * @remarks
 * Data handled: TOTP secrets and one-time codes held in memory. Protection: none here; the caller seals the secret before storing it.
 * Access: none - pure computation.
 */
import * as OTPAuth from "otpauth";
import QRCode from "qrcode";
import { randomBytes } from "node:crypto";

export function newTotp(issuer: string, label: string) {
  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret,
  });
  return { secretBase32: secret.base32, uri: totp.toString(), totp };
}
export function totpFrom(
  secretBase32: string,
  issuer = "QC Platform",
  label = "user",
) {
  return new OTPAuth.TOTP({
    issuer,
    label,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}
/** Returns the matched time-step counter or null. The caller must reject any counter <= the last accepted one (replay). */
export function checkTotp(
  secretBase32: string,
  code: string,
  nowMs = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const t = totpFrom(secretBase32);
  const delta = t.validate({ token: code, timestamp: nowMs, window: 1 });
  if (delta === null) return null;
  return Math.floor(nowMs / 1000 / 30) + delta;
}
export function currentCode(secretBase32: string, nowMs = Date.now()): string {
  return totpFrom(secretBase32).generate({ timestamp: nowMs });
}
export async function qrDataUrl(uri: string) {
  return QRCode.toDataURL(uri, { margin: 1, width: 220 });
}

export function newRecoveryCodes(n: number): string[] {
  return Array.from({ length: n }, () => {
    const b = randomBytes(5).toString("hex");
    return `${b.slice(0, 5)}-${b.slice(5)}`;
  });
}
