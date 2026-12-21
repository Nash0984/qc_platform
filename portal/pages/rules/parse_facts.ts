// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Parses the Try it facts box (name=value per line) into typed values and error messages.
 * @module pages/rules/parse_facts
 * @remarks
 * Data handled: Handles only the facts text the user typed; nothing is stored.
 * Access: none - pure computation.
 */
/** true/false/null and numbers are typed; anything else is text. */
export function parseFactValue(raw: string): number | boolean | string | null {
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw === "null") return null;
  return raw !== "" && Number.isFinite(Number(raw)) ? Number(raw) : raw;
}

/** "earned=120000" per line. */
export function parseFacts(text: string): {
  facts: Record<string, number | boolean | string | null>;
  errors: string[];
} {
  const facts: Record<string, number | boolean | string | null> = {};
  const errors: string[] = [];
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .forEach((l, i) => {
      const eq = l.indexOf("=");
      if (eq < 1) {
        errors.push(`Line ${i + 1}: write it as name=value`);
        return;
      }
      const k = l.slice(0, eq).trim();
      const raw = l.slice(eq + 1).trim();
      Object.defineProperty(facts, k, {
        value: parseFactValue(raw),
        enumerable: true,
        configurable: true,
      });
    });
  return { facts, errors };
}
