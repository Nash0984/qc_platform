// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Makes a keyed HMAC-SHA256 hash of a phone number so callers can be matched without storing or logging the raw number.
 * @module domain/call_hash
 * @remarks
 * Data handled: phone numbers are reduced to a keyed hash (key from CALL_HASH_KEY); the raw number is not kept; returns null when no key is set.
 * Access: none - pure computation; caller decides who may use it.
 */
import { createHmac } from "node:crypto";

/** Keyed hash of a phone number, so callers can be matched without storing or logging the raw number. Returns null when no key is set. */
export function callerHash(
  number: string,
  key = process.env.CALL_HASH_KEY,
): string | null {
  if (!key) return null;
  const digits = number.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length < 7
    ? null
    : createHmac("sha256", key).update(digits).digest("hex");
}
