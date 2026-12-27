// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Types and display helpers for rules: evidence tier and plain labels for the quote lock, issuing jurisdiction and date-span text, value formatting, plain words for units, kinds and statuses, and change-status colors.
 * @module pages/rules/rule_display
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none
 * Access: none - pure computation.
 */
import { fmtD, money } from "@/lib/api";
import { jurisdictionName } from "@/lib/terms";
import type { GoverningSource } from "../../../server/rules/governing";
import {
  personApproval,
  type RuleOrigin,
} from "../../../server/rules/provenance";

export interface RuleRow {
  id: string;
  title: string;
  jurisdiction: string;
  program: string;
  kind: string;
  status: string;
  tier: number;
  approvedBy: string | null;
  unit: string;
  from: string;
  to: string | null;
  citation: string;
  inForce: boolean;
  hash: "ok" | "missing" | "mismatch" | "none";
  problems: number;
}
/** One version of a rule as /api/rules/:id sends it. */
export interface RuleVersion {
  origin?: RuleOrigin;
  id: string;
  title: string;
  jurisdiction: string;
  program: string;
  kind: string;
  status: string;
  unit: string;
  value?: unknown;
  expr?: unknown;
  inputs?: string[];
  notes?: string | null;
  courtCase?: {
    name: string;
    status: string;
    checkedOn: string;
    url: string;
  };
  inForce: boolean;
  hash: string;
  problems: string[];
  changedBy?: string | null;
  changedAt?: string | null;
  reason?: string | null;
  effective: { from: string; to?: string | null };
  source: {
    tier: number;
    citation: string;
    url?: string | null;
    snippet?: string | null;
    verifiedBy?: string | null;
    verifiedAt?: string | null;
    governing?: GoverningSource[];
  };
}
/** One line of the rule change list (/api/rule-changes). */
export interface RuleChangeRow {
  id: string;
  title: string;
  ruleId: string;
  kind: string;
  status: string;
  reason: string;
  proposedBy?: string | null;
  proposedAt: string;
  changes: { field: string; from: unknown; to: unknown }[];
}
/** One rule change in full (/api/rule-changes/:id). */
export type RuleChangeDetail = RuleChangeRow & {
  proposedById?: string;
  proposed: RuleVersion;
  stale?: boolean;
  problems: string[];
  canDecide?: boolean;
  decideBlockedBy?: string | null;
  decidedBy?: string | null;
  decidedAt?: string | null;
  decisionNote?: string | null;
};
/** What /api/rules/evaluate sends back: every value and the trace of rules read. */
export interface RuleEvaluation {
  values: Record<string, unknown>;
  trace: {
    id: string;
    title: string;
    unit: string;
    value: unknown;
    tier: number;
    verifiedBy?: string;
    jurisdiction: string;
    effectiveFrom: string;
    effectiveTo: string | null;
    citation: string;
    overrides?: { jurisdiction: string }[];
  }[];
}
export interface Health {
  rulesInForceOn: string;
  total: number;
  inForce: number;
  byTier: { tier: number; total: number; inForce: number }[];
  noApprover: number;
  lintProblems: number;
  overlaps: { id: string; a: string; b: string }[];
  hashMismatch: number;
  hashMissingChecked: number;
}

export const TIER: Record<
  number,
  { short: string; long: string; tone: "ok" | "info" | "warn" | "bad" }
> = {
  0: {
    short: "Primary source",
    long: "Checked against the primary source (regulation, Handbook or FNA notice)",
    tone: "ok",
  },
  1: {
    short: "Secondary source",
    long: "Taken from a secondary source that quotes the primary one",
    tone: "info",
  },
  2: {
    short: "Not checked",
    long: "Entered from memory or a starting file. Not yet checked against the source",
    tone: "warn",
  },
  3: {
    short: "Citation only",
    long: "Only the citation is known. Nobody has read the source text yet",
    tone: "bad",
  },
};

/** Who approved a rule, in the words the record holds, or a plain note that nobody is named. */
export const approval = (
  approver?: string | null,
): { label: string; long: string; tone: "ok" | "warn" } =>
  personApproval(approver)
    ? {
        label: personApproval(approver)!,
        long: "Who approved this rule and when, as recorded with it",
        tone: "ok",
      }
    : {
        label: "No approver recorded",
        long: "No person is recorded as having approved this rule",
        tone: "warn",
      };

export const HASH: Record<
  string,
  { label: string; tone: "ok" | "warn" | "bad" | "neutral" }
> = {
  ok: { label: "Quote is locked and unchanged", tone: "ok" },
  missing: { label: "Quote is not locked", tone: "warn" },
  mismatch: { label: "Quote changed since it was checked", tone: "bad" },
  none: { label: "No quote", tone: "neutral" },
};

/** Who issued the rule, in words: "Federal", or the jurisdiction's name ("California", "New York City"). */
export const place = (r: { jurisdiction: string }) =>
  jurisdictionName(r.jurisdiction);
/** "Jan 1, 2000 to no end date" in the house date style. */
export const span = (r: { from: string; to?: string | null }) =>
  `${fmtD(r.from)} to ${r.to ? fmtD(r.to) : "no end date"}`;

/** Show a rule value: cents as dollars (with the raw cents), tables compactly, everything else as is. */
export function showValue(v: unknown, unit?: string): string {
  if (typeof v === "number" && unit === "cents")
    return `${money(v)} (${v} cents)`;
  if (typeof v === "number" && unit === "percent") return `${v}%`;
  if (v !== null && typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export const CHANGE_TONE: Record<
  string,
  "ok" | "warn" | "bad" | "info" | "neutral"
> = { proposed: "info", approved: "ok", rejected: "bad", withdrawn: "neutral" };

/** Plain words for a rule's unit. */
export const UNIT_WORDS: Record<string, string> = {
  cents: "dollars and cents",
  percent: "percent",
  count: "a count",
  days: "days",
  months: "months",
  bool: "yes or no",
  code: "a code",
  text: "text",
  date: "a date",
  json: "a table of values",
};
/** Plain words for what kind of rule it is. */
export const KIND_WORDS: Record<string, string> = {
  parameter: "a fixed figure",
  computation: "a calculation",
  test: "an eligibility test",
  validation: "a check on entered data",
  deadline: "a deadline",
  gate: "a step a person must approve",
  transition: "a stage change",
  permission: "an access rule",
};
/** Plain words for a rule's status and a rule change's status. */
export const STATUS_WORDS: Record<string, string> = {
  active: "In use",
  draft: "Draft",
  retired: "Retired",
  proposed: "Waiting for a decision",
  approved: "Approved",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};
