// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Hard-blocks external side effects, real agency configuration disclosure, disk writes, and live operator mutations for practice sessions.
 * @module practice/sandbox_guard
 * @remarks Data handled: HTTP method and normalized route path only.
 * Access: enforced in the request gate before route handlers execute.
 */
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Prefixes that are never exposed to practice sessions (live operator, agency admin/config, emergency, security notices, SCIM, and real agency user endpoints). */
const ALWAYS_BLOCKED_PREFIXES = [
  '/api/ops',
  '/api/break-glass',
  '/api/admin',
  '/api/users',
  '/api/config/white-label',
  '/api/config/deployment',
  '/api/white-label',
  '/api/security/notices',
  '/api/access-reviews',
  '/api/scim',
  '/api/access',
  '/api/iee',
] as const;

/** Prefixes where practice visitors may inspect screens read-only, while mutations that transmit, mail, notify, write to agency disk directories, or alter global settings are blocked. */
const WRITE_BLOCKED_PREFIXES = [
  '/api/transmittals',
  '/api/notifications',
  '/api/letters',
  '/api/letter-templates',
  '/api/letter-batches',
  '/api/second-look',
  '/api/language-access/public-glossary',
  '/api/public-glossary',
  '/api/model-sources',
  '/api/config',
] as const;

export function practiceBlockedReason(
  method: string,
  url: string,
): string | null {
  const path = url.split('?')[0];
  for (const prefix of ALWAYS_BLOCKED_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) {
      return 'Live agency administration, configuration, emergency access, and operator controls are blocked in the practice sandbox.';
    }
  }
  if (!READ_METHODS.has(method.toUpperCase())) {
    for (const prefix of WRITE_BLOCKED_PREFIXES) {
      if (path === prefix || path.startsWith(`${prefix}/`)) {
        return 'This action is blocked in the practice sandbox because it sends external communications, creates federal filings, or changes live platform settings.';
      }
    }
  }
  return null;
}
