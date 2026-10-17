// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Types and display helpers for rules: evidence tier and plain labels for the quote lock, place and date-span text, value formatting, plain words for units, kinds and statuses, and change-status colors.
 * @module pages/rules/ruleDisplay
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none
 * Access: none - pure computation.
 */
import { fmtD, money } from "@/lib/api";

export type RuleRow = {
  id: string;
  title: string;
  layer: string;
  jurisdiction: string;
  office: string | null;
  program: string;
  kind: string;
  status: string;
  tier: number;
  unit: string;
  from: string;
  to: string | null;
  citation: string;
  inForce: boolean;
  hash: "ok" | "missing" | "mismatch" | "none";
  problems: number;
};
export type Health = {
  rulesInForceOn: string;
  total: number;
  inForce: number;
  byTier: { tier: number; total: number; inForce: number }[];
  unchecked: number;
  lintProblems: number;
  overlaps: { id: string; a: string; b: string }[];
  hashMismatch: number;
  hashMissingChecked: number;
};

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

export const HASH: Record<
  string,
  { label: string; tone: "ok" | "warn" | "bad" | "neutral" }
> = {
  ok: { label: "Quote is locked and unchanged", tone: "ok" },
  missing: { label: "Quote is not locked", tone: "warn" },
  mismatch: { label: "Quote changed since it was checked", tone: "bad" },
  none: { label: "No quote", tone: "neutral" },
};

export const place = (r: {
  layer: string;
  jurisdiction: string;
  office?: string | null;
}) =>
  r.layer === "federal"
    ? "Federal"
    : r.layer === "state"
      ? `State ${r.jurisdiction}`
      : `${r.jurisdiction} · ${r.office}`;
/** "Jan 1, 2000 to no end date" in the house date style. */
export const span = (r: { from: string; to?: string | null }) =>
  `${fmtD(r.from)} to ${r.to ? fmtD(r.to) : "no end date"}`;

/** Show a rule value: cents as dollars (with the raw cents), tables compactly, everything else as is. */
export function showValue(v: unknown, unit: string): string {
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
