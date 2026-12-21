// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The wall between the QC sample and every tool that flags cases for local staff: returns the keyed digests of every case the agency has in its QC sample list, so flag lists and pre-approval checks can leave them out.
 * @module domain/sample_wall
 * @remarks
 * Data handled: case numbers from the agency's QC sample list, turned at once into keyed digests; no case number leaves this module.
 * Access: none of its own; called by the daily flag job and the pre-approval run, which run as the system.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import { caseKeyOf } from "../iee/mapping.js";
import { todayYmd } from "./deadlines.js";

/**
 * Keyed digests of the cases in the agency's QC sample list: every sample month, or the recent window the State set.
 * FNA forbids any tool from showing local staff which cases are in the QC sample, or from giving those cases extra review
 * before QC finishes (7 CFR 275.2; FNS Handbook 310 Sec. 154). With no `months`, every sampled case is left out. A State may set
 * `qcSafeguards.sampleWallMonths` (12 or more) to leave out only cases sampled in that many recent months, counting this month.
 */
export async function sampledCaseKeys(
  db: Db,
  agencyId: string,
  key: string,
  timeZone: string,
  months?: number,
  now = new Date(),
): Promise<Set<string>> {
  const from = months === undefined ? null : firstMonth(now, months, timeZone);
  const rows = await q<{ case_number: string }>(
    db,
    "SELECT case_number FROM sample_list WHERE agency_id=$1 AND ($2::text IS NULL OR sample_month >= $2)",
    [agencyId, from],
  );
  return new Set(rows.map((r) => caseKeyOf(key, r.case_number.trim())));
}

/** The first sample month (YYYY-MM) inside a window of `months` months ending with the month of `now` in the agency's time zone. */
export function firstMonth(
  now: Date,
  months: number,
  timeZone: string,
): string {
  const [y, m] = todayYmd(timeZone, now).split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - (months - 1), 1));
  return d.toISOString().slice(0, 7);
}
