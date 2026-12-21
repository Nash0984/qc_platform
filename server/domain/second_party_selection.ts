// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Decides which cases get a second-party review when the agency turns that review on, and keeps the decision. The draw takes only the case id and the agency's settings, so a finding, disposition or error amount cannot reach it. The decision is written once, when the case enters Determination, and never changes.
 * @module domain/second_party_selection
 * @see FNS Handbook 310 section 154.6
 * @remarks
 * Data handled: case id and the agency seed; no personal data; the seed is never written to the audit log or the database.
 * Access: none - called by the case service, which checks access.
 */
import { createHmac } from "node:crypto";
import type { AgencyConfig } from "../config.js";
import type { Queryable } from "../db/client.js";
import { one } from "../db/client.js";

/** The number of equal slices the draw cuts the range into; one slice is one hundredth of a percent. */
const SLICES = 10_000;
const BYTES = 6;
const RANGE = 2 ** (8 * BYTES);

export type SecondPartyCoverage = "all" | "percent";

/** What the draw may read. There is no field for a finding, disposition, error amount or error status. */
export interface SelectionInput {
  caseId: string;
  coverage: SecondPartyCoverage;
  /** 1 to 100, read when `coverage` is "percent". */
  percent?: number;
  /** The agency's seed, read when `coverage` is "percent". */
  seed?: string;
}

/** Whether the case is selected, and the slice (0 to 9999) it fell in, which is null when every case is covered. */
export function selectForSecondParty(input: SelectionInput): {
  selected: boolean;
  slice: number | null;
} {
  if (input.coverage === "all") return { selected: true, slice: null };
  if (!input.seed || input.percent === undefined)
    throw new Error(
      'The second-party review draw needs a seed and a percent when coverage is "percent".',
    );
  const hash = createHmac("sha256", input.seed).update(input.caseId).digest();
  const slice = Math.floor((hash.readUIntBE(0, BYTES) / RANGE) * SLICES);
  return { selected: slice < input.percent * 100, slice };
}

export interface SecondPartyDecision {
  selected: boolean;
  coverage: SecondPartyCoverage;
  percent: number | null;
  slice: number | null;
  decidedAt: Date;
}

/**
 * The case's second-party decision, made now if it has not been made. Returns null when the agency has the review off and no decision exists, so a deployment with the setting off writes nothing.
 * The first decision stands: a later change to the setting never reselects a case that was decided.
 */
export async function secondPartyDecision(
  db: Queryable,
  cfg: AgencyConfig,
  caseId: string,
): Promise<SecondPartyDecision | null> {
  const read = () =>
    one<{
      selected: boolean;
      coverage: SecondPartyCoverage;
      percent: number | null;
      slice: number | null;
      decided_at: Date;
    }>(
      db,
      "SELECT selected, coverage, percent, slice, decided_at FROM second_party_selections WHERE case_id=$1 AND agency_id=$2",
      [caseId, cfg.agencyId],
    );
  const map = (
    r: NonNullable<Awaited<ReturnType<typeof read>>>,
  ): SecondPartyDecision => ({
    selected: r.selected,
    coverage: r.coverage,
    percent: r.percent,
    slice: r.slice,
    decidedAt: r.decided_at,
  });
  const have = await read();
  if (have) return map(have);
  const sp = cfg.workflow.secondPartyReview;
  if (!sp.enabled) return null;
  const draw = selectForSecondParty({
    caseId,
    coverage: sp.coverage,
    percent: sp.percent,
    seed: sp.seed,
  });
  await db.query(
    "INSERT INTO second_party_selections (case_id, agency_id, selected, coverage, percent, slice) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (case_id) DO NOTHING",
    [
      caseId,
      cfg.agencyId,
      draw.selected,
      sp.coverage,
      sp.coverage === "percent" ? (sp.percent ?? null) : null,
      draw.slice,
    ],
  );
  const made = await read();
  return made ? map(made) : null;
}
