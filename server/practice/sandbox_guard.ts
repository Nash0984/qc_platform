// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Hard-blocks external side effects, real agency configuration disclosure, disk writes, and live operator mutations for practice sessions.
 * @module practice/sandbox_guard
 * @remarks Data handled: HTTP method and normalized route path only.
 * Access: enforced in the request gate before route handlers execute.
 */
const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Prefixes that are never exposed to practice sessions (live operator, agency admin/config, emergency, security notices, SCIM, second-look disk directory, and real agency user endpoints). */
const ALWAYS_BLOCKED_PREFIXES = [
  "/api/ops",
  "/api/break-glass",
  "/api/admin",
  "/api/users",
  "/api/config/white-label",
  "/api/config/deployment",
  "/api/white-label",
  "/api/security/notices",
  "/api/access-reviews",
  "/api/scim",
  "/api/access",
  "/api/iee",
  "/api/second-look",
] as const;

/** Prefixes where practice visitors may inspect screens read-only, while mutations that transmit, mail, notify, or alter global settings are blocked. */
const WRITE_BLOCKED_PREFIXES = [
  "/api/transmittals",
  "/api/notifications",
  "/api/letter-batches",
  "/api/letter-templates",
  "/api/language-access/public-glossary",
  "/api/public-glossary",
  "/api/model-sources",
  "/api/rule-changes",
  "/api/config",
] as const;

/** Specific external-mailing actions on letters that stay blocked while local preview/generation works inside the sandbox. */
const BLOCKED_LETTER_WRITE_RE =
  /^\/api\/letters\/[^/]+\/(?:certified-mail|returned|address-review)$/;

export function practiceBlockedReason(
  method: string,
  url: string,
): string | null {
  const path = url.split("?")[0];
  for (const prefix of ALWAYS_BLOCKED_PREFIXES) {
    if (path === prefix || path.startsWith(`${prefix}/`)) {
      return "Live agency administration, configuration, emergency access, and operator controls are blocked in the practice sandbox.";
    }
  }
  if (!READ_METHODS.has(method.toUpperCase())) {
    if (BLOCKED_LETTER_WRITE_RE.test(path)) {
      return "External letter mailing actions are blocked in the practice sandbox; local letter previews and drafts remain available.";
    }
    for (const prefix of WRITE_BLOCKED_PREFIXES) {
      if (path === prefix || path.startsWith(`${prefix}/`)) {
        return "This action is blocked in the practice sandbox because it sends external communications, creates federal filings, or changes live rules or platform settings.";
      }
    }
  }
  return null;
}
