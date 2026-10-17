// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Parses the Try it facts box (name=value per line) into typed values and error messages.
 * @module pages/rules/parseFacts
 * @remarks
 * Data handled: Handles only the facts text the user typed; nothing is stored.
 * Access: none - pure computation.
 */
/** "earned=120000" per line. true/false/null and numbers are typed; anything else is text. */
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
      facts[k] =
        raw === "true"
          ? true
          : raw === "false"
            ? false
            : raw === "null"
              ? null
              : raw !== "" && Number.isFinite(Number(raw))
                ? Number(raw)
                : raw;
    });
  return { facts, errors };
}
