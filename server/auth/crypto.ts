// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Cryptographic helpers: the data-encryption key, AES-256-GCM seal and open, SHA-256 and random tokens, the password policy check, and PBKDF2-HMAC-SHA-512 password hashing (with checking of earlier scrypt hashes).
 * @module auth/crypto
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Passwords and secrets such as TOTP seeds. Protection: sealed with AES-256-GCM with a full 16-byte tag (a shorter tag is refused), passwords hashed with PBKDF2-HMAC-SHA-512 and a random salt, compared in constant time. Every primitive here is in the OpenSSL FIPS provider except the scrypt check kept for earlier hashes.
 * Access: none - pure computation; the data key must be supplied by the environment (QCP_DATA_KEY). The generated developer key (QCP_ALLOW_DEV_KEY=1) is refused in production.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  pbkdf2 as pbkdf2Cb,
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

const pbkdf2 = promisify(pbkdf2Cb);
const scrypt = promisify(scryptCb) as (
  pw: string,
  salt: Buffer,
  len: number,
  opts: object,
) => Promise<Buffer>;

/** Data-encryption key for secrets at rest (TOTP seeds). Production: QCP_DATA_KEY (64 hex chars) from a KMS/secret store. Dev: generated file under data/, refused when NODE_ENV or the State's environment (from server/config.ts, passed by the caller) is production. */
export function loadDataKey(environment?: string): Buffer {
  const env = process.env.QCP_DATA_KEY;
  if (env) {
    if (!/^[0-9a-f]{64}$/i.test(env))
      throw new Error("QCP_DATA_KEY must be 64 hex characters");
    return Buffer.from(env, "hex");
  }
  // Fail closed: a generated key file is only for a developer machine that opted in, never an unset environment.
  if (process.env.QCP_ALLOW_DEV_KEY !== "1")
    throw new Error(
      "QCP_DATA_KEY is required (64 hex chars). For local development only, set QCP_ALLOW_DEV_KEY=1 to use a generated key under data/.",
    );
  if (process.env.NODE_ENV === "production" || environment === "production")
    throw new Error(
      "QCP_ALLOW_DEV_KEY is for a developer machine only. A production server must get its key from QCP_DATA_KEY (64 hex chars) from your secret store. Set QCP_DATA_KEY and remove QCP_ALLOW_DEV_KEY.",
    );
  const dir = new URL("../../data/", import.meta.url);
  const f = new URL(".devkey", dir);
  if (!existsSync(f)) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(f, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return Buffer.from(readFileSync(f, "utf8").trim(), "hex");
}

/** The GCM authentication tag length seal() writes and open() requires. */
const GCM_TAG_BYTES = 16;

export function seal(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [
    iv.toString("base64"),
    c.getAuthTag().toString("base64"),
    ct.toString("base64"),
  ].join(".");
}
export function open(key: Buffer, sealed: string): string {
  const [iv, tag, ct] = sealed.split(".").map((x) => Buffer.from(x, "base64"));
  // A GCM tag shorter than 16 bytes is refused on every Node version (DEP0182, end of life in Node 26).
  const d = createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: GCM_TAG_BYTES,
  });
  d.setAuthTag(tag);
  return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
}

export const sha256 = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const token = (bytes = 32) => randomBytes(bytes).toString("base64url");

const COMMON = new Set([
  "password",
  "password1",
  "passw0rd",
  "letmein",
  "qwerty",
  "welcome",
  "changeme",
  "administrator",
  "iloveyou",
  "abc123",
  "123456",
  "12345678",
  "snap",
  "medicaid",
]);

export function checkPasswordPolicy(
  pw: string,
  email: string,
  minLength: number,
  denyCommon: boolean,
): string[] {
  const issues: string[] = [];
  if (pw.length < minLength)
    issues.push(`Use at least ${minLength} characters`);
  if (pw.length > 256) issues.push("Password is too long");
  const lower = pw.toLowerCase();
  if (denyCommon && [...COMMON].some((c) => lower.includes(c)))
    issues.push("Password contains a very common word or pattern");
  const local = email.split("@")[0].toLowerCase();
  if (local.length >= 4 && lower.includes(local))
    issues.push("Password must not contain your email name");
  if (/^(.)\1+$/.test(pw))
    issues.push("Password must not be one repeated character");
  return issues;
}

/** Iterations when the configuration gives none: OWASP Password Storage Cheat Sheet figure for PBKDF2-HMAC-SHA-512. NIST SP 800-63B-4 sec. 3.1.1.2 asks for a cost "as high as practical". */
export const PBKDF2_DEFAULT_ITERATIONS = 210_000;

/**
 * pbkdf2-sha512$iterations$salt$hash. PBKDF2 with HMAC-SHA-512 is a FIPS-approved key derivation (NIST SP 800-132) and runs inside the OpenSSL FIPS provider; scrypt does not.
 * Salt is 16 random bytes (SP 800-63B-4 asks for at least 32 bits); the hash is 64 bytes, the SHA-512 output length.
 */
export async function hashPassword(
  pw: string,
  iterations = PBKDF2_DEFAULT_ITERATIONS,
): Promise<string> {
  const salt = randomBytes(16);
  const h = await pbkdf2(pw, salt, iterations, 64, "sha512");
  return [
    "pbkdf2-sha512",
    iterations,
    salt.toString("base64"),
    h.toString("base64"),
  ].join("$");
}

/** Checks a password against a stored hash. Accepts the current PBKDF2 form and the earlier scrypt form, so accounts made before the change still sign in and are rehashed (see `needsRehash`). */
export async function verifyPassword(
  pw: string,
  stored: string | null | undefined,
  iterations = PBKDF2_DEFAULT_ITERATIONS,
): Promise<boolean> {
  // Always do comparable work so unknown users and wrong passwords are not distinguishable by timing.
  const dummy = `pbkdf2-sha512$${iterations}$AAAAAAAAAAAAAAAAAAAAAA==$${Buffer.alloc(64).toString("base64")}`;
  const s = (stored ?? dummy).split("$");
  let got: Buffer, expected: Buffer;
  try {
    if (s[0] === "pbkdf2-sha512" && s.length === 4) {
      expected = Buffer.from(s[3], "base64");
      got = await pbkdf2(
        pw,
        Buffer.from(s[2], "base64"),
        +s[1],
        expected.length,
        "sha512",
      );
    } else if (s[0] === "scrypt" && s.length === 6) {
      // Earlier form. Fails (and returns false) on a host running the OpenSSL FIPS provider, which has no scrypt.
      const [, N, r, p, salt, hash] = s;
      expected = Buffer.from(hash, "base64");
      got = await scrypt(pw, Buffer.from(salt, "base64"), expected.length, {
        N: +N,
        r: +r,
        p: +p,
        maxmem: 128 * +N * +r * 2,
      });
    } else return false;
  } catch {
    return false;
  }
  return (
    !!stored && got.length === expected.length && timingSafeEqual(got, expected)
  );
}

/** True when a stored hash should be replaced at the next successful sign-in: an earlier scheme, or fewer iterations than the configuration now asks for. */
export function needsRehash(stored: string, iterations: number): boolean {
  const s = stored.split("$");
  return s[0] !== "pbkdf2-sha512" || +s[1] < iterations;
}
