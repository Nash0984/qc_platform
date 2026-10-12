import { createHmac } from 'node:crypto';

/** Keyed hash of a phone number, so callers can be matched without storing or logging the raw number. Returns null when no key is set. */
export function callerHash(number: string, key = process.env.CALL_HASH_KEY): string | null {
  if (!key) return null;
  const digits = number.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return digits.length < 7 ? null : createHmac('sha256', key).update(digits).digest('hex');
}
