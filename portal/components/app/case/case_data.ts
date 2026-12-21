// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The shapes of the case data the case screen reads, and the `field` helper that reads one number from a set of case inputs.
 * @module components/app/case/case_data
 * @remarks
 * Data handled: Household head name, address, household size, income and expense amounts and narratives, as shapes only; this file holds no values and shows nothing.
 * Access: none - type declarations and one pure helper; the server enforces who may read a case.
 */
import type { Fns245Report } from "../../../../shared/fns245_fields.js";
import { type CaseSuggestion } from "@/components/app/case_suggestions";
import { type Case } from "@/lib/api";
import { type GateItem } from "@/lib/gate_items";

/** One input by name. Money and counts are numbers and the yes/no inputs are booleans; the table rows treat both by their `n` or `b` kind. */
export const field = (o: Inputs, k: string): number =>
  (o as unknown as Record<string, number>)[k];
/** The case inputs one side of the comparison starts from. */
export interface Inputs {
  hh: number;
  ed: boolean;
  cat: boolean;
  earned: number;
  unearned: number;
  medical: number;
  depcare: number;
  child: number;
  rent: number;
  util: number;
  homeless: boolean;
  homelessActual?: boolean;
  initial?: boolean;
  elig?: { members: { id: string }[] };
  uf?: {
    heatCool: boolean;
    energyAssistance: boolean;
    otherUtility: boolean;
    phone: boolean;
    region?: string;
  };
}
/** One computed side of the comparison; L holds the result lines by number. */
export interface Calc {
  L: Record<number, number>;
  elig: boolean;
  reason: string;
  allot: number;
}
export interface Variance {
  a: Calc;
  b: Calc;
  amt: number;
  code: 1 | 2 | 3 | 4;
  over: boolean | null;
  item8: 1 | 2 | 3 | 4;
  item71: 1 | 2 | 3 | 4 | 5 | null;
  comparisonII:
    | "not_applicable"
    | "not_needed"
    | "done"
    | "required"
    | "ineligible_unresolved"
    | "threshold_unpublished";
  authorizedCents: number | null;
}
export interface Finding {
  elem: number;
  nature: number;
  cause: number;
  finding: number;
  amount: number;
  discovery: number;
  verified: number;
  occurrence: number;
  note?: string;
  /** The 7 CFR 275.12(d)(2) exclusion that leaves this variance out of the error, and its facts. */
  exclusion?: { rule: string; facts: Record<string, boolean | string> };
}
/** The FNS-245 findings of a negative review: the item codes, the 7 CFR 275.13(c)(2) SAVE facts and the 7 CFR 275.13(e)(1) reason a review is not complete. */
export type NegReview = Record<string, unknown> & {
  saveExclusion?: Record<string, boolean>;
  notCompleteReason?: string;
};
export interface CaseData {
  face: {
    head: string;
    hh: number;
    program: string;
    participation: string;
    address?: string;
  };
  ew: Inputs;
  sq: Inputs;
  wageEvidenceReviewId?: string;
  /** QC figures that still hold the copied agency figure; the reviewer enters or confirms each one. */
  sqCopied?: string[];
  authorized?: {
    cents: number;
    restoredCents: number;
    source: string;
    note?: string;
  };
  cmp2?: Inputs;
  tasks: { k: string; label: string; st: string; due?: string; req: boolean }[];
  docs: { elem: number; label: string; st: string }[];
  findings: Finding[];
  narrE: string;
  narrF: string;
  compReviewed: boolean;
  negDone: boolean;
  negativeReview?: NegReview;
  fns245?: Fns245Report;
  /** The FNS-380-1 household schedule an active case holds once the reviewer enters it. */
  schedule?: Record<string, unknown>;
  history: { at: string; by: string; byName?: string | null; text: string }[];
  returnComment?: string;
}
/** One case in full, as /api/cases/:id sends it. */
export interface CaseRecord {
  summary: Case & {
    caseNumber: string;
    type: string;
    hh: number;
    item8: number | null;
    errorAmount: number | null;
    clearedBy: string | null;
    /** FNS-380-1 item 7 code; null until recorded. */
    disposition: string | null;
    version: number;
  };
  flags: { code: string; text: string }[];
  data: CaseData;
  variance: Variance | null;
  calculationBlocked?: string | null;
  gate: {
    ok: boolean;
    /** A note says what happens next. It is not a task, so it has no Done or To do label. */
    items: GateItem[];
  };
  clearances: {
    id: number;
    decision: string;
    comment: string | null;
    amendments: { field: string; reason: string }[];
    at: string;
  }[];
  contacts: {
    id: string;
    kind: string;
    outcome: string;
    source: string | null;
    infoDate: string | null;
    at: string;
    by: string;
  }[];
  toleranceCents: number | null;
  lines: [number, string][];
  provisional: unknown;
  hitl: CaseSuggestion[];
}
