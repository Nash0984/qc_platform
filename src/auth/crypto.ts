// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Cryptographic helpers: the data-encryption key, AES-256-GCM seal and open, SHA-256 and random tokens, the password policy check, and scrypt password hashing.
 * @module auth/crypto
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Passwords and secrets such as TOTP seeds. Protection: sealed with AES-256-GCM, passwords hashed with scrypt and salt, compared in constant time.
 * Access: none - pure computation; the data key must be supplied by the environment (QCP_DATA_KEY).
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>;

/** Data-encryption key for secrets at rest (TOTP seeds). Production: QCP_DATA_KEY (64 hex chars) from a KMS/secret store. Dev: generated file under data/. */
export function loadDataKey(): Buffer {
  const env = process.env.QCP_DATA_KEY;
  if (env) {
    if (!/^[0-9a-f]{64}$/i.test(env)) throw new Error('QCP_DATA_KEY must be 64 hex characters');
    return Buffer.from(env, 'hex');
  }
  // Fail closed: a generated key file is only for a developer machine that opted in, never an unset environment.
  if (process.env.QCP_ALLOW_DEV_KEY !== '1') throw new Error('QCP_DATA_KEY is required (64 hex chars). For local development only, set QCP_ALLOW_DEV_KEY=1 to use a generated key under data/.');
  const dir = new URL('../../data/', import.meta.url);
  const f = new URL('.devkey', dir);
  if (!existsSync(f)) { mkdirSync(dir, { recursive: true }); writeFileSync(f, randomBytes(32).toString('hex'), { mode: 0o600 }); }
  return Buffer.from(readFileSync(f, 'utf8').trim(), 'hex');
}

export function seal(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return [iv.toString('base64'), c.getAuthTag().toString('base64'), ct.toString('base64')].join('.');
}
export function open(key: Buffer, sealed: string): string {
  const [iv, tag, ct] = sealed.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
}

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');

const COMMON = new Set(['password', 'password1', 'passw0rd', 'letmein', 'qwerty', 'welcome', 'changeme', 'administrator', 'iloveyou', 'abc123', '123456', '12345678', 'snap', 'medicaid']);

export function checkPasswordPolicy(pw: string, email: string, minLength: number, denyCommon: boolean): string[] {
  const issues: string[] = [];
  if (pw.length < minLength) issues.push(`Use at least ${minLength} characters`);
  if (pw.length > 256) issues.push('Password is too long');
  const lower = pw.toLowerCase();
  if (denyCommon && [...COMMON].some((c) => lower.includes(c))) issues.push('Password contains a very common word or pattern');
  const local = email.split('@')[0].toLowerCase();
  if (local.length >= 4 && lower.includes(local)) issues.push('Password must not contain your email name');
  if (/^(.)\1+$/.test(pw)) issues.push('Password must not be one repeated character');
  return issues;
}

/** scrypt$N$r$p$salt$hash */
export async function hashPassword(pw: string, N = 32768): Promise<string> {
  const salt = randomBytes(16);
  const r = 8, p = 1;
  const h = await scrypt(pw, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });
  return ['scrypt', N, r, p, salt.toString('base64'), h.toString('base64')].join('$');
}
export async function verifyPassword(pw: string, stored: string | null | undefined): Promise<boolean> {
  // Always do comparable work so unknown users and wrong passwords are not distinguishable by timing.
  const dummy = 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');
  const s = (stored ?? dummy).split('$');
  const [, N, r, p, salt, hash] = s;
  const expected = Buffer.from(hash, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), expected.length, { N: +N, r: +r, p: +p, maxmem: 128 * +N * +r * 2 });
  return !!stored && timingSafeEqual(got, expected);
}
