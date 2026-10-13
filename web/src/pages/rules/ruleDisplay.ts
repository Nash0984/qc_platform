// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Types and display helpers for rules: evidence tier and hash labels, place and date-span text, value formatting, and change-status colors.
 * @module pages/rules/ruleDisplay
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none
 * Access: none - pure computation.
 */
import { money } from "@/lib/api";

export type RuleRow = {
  id: string; title: string; layer: string; jurisdiction: string; office: string | null; program: string; kind: string; status: string;
  tier: number; unit: string; from: string; to: string | null; citation: string; inForce: boolean; hash: "ok" | "missing" | "mismatch" | "none"; problems: number;
};
export type Health = {
  asOf: string; total: number; inForce: number; byTier: { tier: number; total: number; inForce: number }[]; unchecked: number; lintProblems: number;
  overlaps: { id: string; a: string; b: string }[]; hashMismatch: number; hashMissingChecked: number;
};

export const TIER: Record<number, { short: string; long: string; tone: "ok" | "info" | "warn" | "bad" }> = {
  0: { short: "Tier 0", long: "Checked against the primary source (regulation, Handbook or FNS notice)", tone: "ok" },
  1: { short: "Tier 1", long: "From a secondary source that quotes the primary one", tone: "info" },
  2: { short: "Tier 2", long: "Seeded or recalled, not checked", tone: "warn" },
  3: { short: "Tier 3", long: "Citation only, text not seen", tone: "bad" },
};

export const HASH: Record<string, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  ok: { label: "Quote matches hash", tone: "ok" }, missing: { label: "No hash recorded", tone: "warn" },
  mismatch: { label: "Quote changed since checked", tone: "bad" }, none: { label: "No quote", tone: "neutral" },
};

export const place = (r: { layer: string; jurisdiction: string; office?: string | null }) =>
  r.layer === "federal" ? "Federal" : r.layer === "state" ? `State ${r.jurisdiction}` : `${r.jurisdiction} · ${r.office}`;
export const span = (r: { from: string; to?: string | null }) => `${r.from} to ${r.to ?? "open"}`;

/** Show a rule value: cents as dollars (with the raw cents), tables compactly, everything else as is. */
export function showValue(v: unknown, unit: string): string {
  if (typeof v === "number" && unit === "cents") return `${money(v)} (${v} cents)`;
  if (typeof v === "number" && unit === "percent") return `${v}%`;
  if (v !== null && typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export const CHANGE_TONE: Record<string, "ok" | "warn" | "bad" | "info" | "neutral"> = { proposed: "info", approved: "ok", rejected: "bad", withdrawn: "neutral" };
