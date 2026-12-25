// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Defines source-provenance data shared by rule storage and review screens, and tells a person's approval of a rule from a check only software made.
 * @module rules/provenance
 * @remarks
 * Data handled: type declarations for source locators, hashes, and captured copies, and the text that says who checked a rule.
 * Access: pure functions and shared types; no reads, writes, or authorization decisions.
 */

/** The software that has checked rule text for this project, as the start of a "checked by" entry names it. */
const SOFTWARE_CHECKER = /^(claude|replit agent|codex)\b/i;
/** "signed off by" or "approved by" and a name, later in an entry that software opens. "To be signed off by", "not approved by" and a software name do not count. */
const PERSON_APPROVED =
  /(?<!\b(?:be|not|yet) )\b(?:signed off|approved) by (?!(?:claude|replit agent|codex)\b)\S/i;

/**
 * A rule's "checked by" entry when a person approved the rule, or null. An entry that starts with software counts only when it
 * also says who signed off or approved. A check made "for" a person, or with sign-off pending, is not that person's approval.
 */
export function personApproval(checkedBy?: string | null): string | null {
  const entry = checkedBy?.trim() ?? "";
  if (!entry) return null;
  return SOFTWARE_CHECKER.test(entry) && !PERSON_APPROVED.test(entry)
    ? null
    : entry;
}

export interface RuleSourceOccurrence {
  sourceKey?: string;
  sourceId: string;
  sourcePath: string;
  exportName?: string;
  sourcePointer?: string | { sheet: string; row: number };
  revision?: string;
  revisions?: string[];
  branches: string[];
  sourceBodySha256: string;
  sourceRegistryBodySha256?: string;
  recordSha256: string;
}

export interface RuleSourceCopy {
  family: "registry_z3" | "workbook_z3";
  sourceKey: string;
  sourceId: string;
  sourcePath: string;
  sourcePointer?: string | { sheet: string; row: number };
  sourcePayloadSha256: string;
  captureRecordSha256: string;
  payloadJson: string;
}

/** Provenance does not establish legal authority, applicability, or approval. */
export interface RuleOrigin {
  repository: string;
  sourceId: string;
  locator: string;
  versionSha256: string;
  sourceTaxYear?: number;
  effectiveDateBasis?: "source_date" | "source_tax_year";
  sourcePayloadSha256?: string;
  captureSourceRecordSha256?: string;
  sourceRecordJson?: string;
  sourceRecordCopies?: RuleSourceCopy[];
  sourceOccurrences?: RuleSourceOccurrence[];
}
