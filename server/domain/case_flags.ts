// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Flags shown to the worker on a case: an EBT account with no use for longer than the State's set number of days, and a decision the State has frozen. A flag is advice; it never changes a finding or a deadline.
 * @module domain/case_flags
 * @see X-14.4
 * @remarks
 * Data handled: the date the EBT account was last used and a frozen-decision marker, both as supplied by the State; no names or amounts.
 * Access: none - a pure function; the case service decides who may read the case.
 */
export interface FlagInput {
  ebtLastUsed?: string;
  decisionFrozen?: boolean;
  frozenNote?: string;
}
export interface WorkerFlag {
  code: "dormant_ebt" | "frozen_decision";
  text: string;
}

const ymd = /^\d{4}-\d{2}-\d{2}$/;
const days = (from: string, to: string) =>
  Math.floor(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

/**
 * The dormant limit is the State's own setting. With no setting, no dormancy flag is raised, because the rule is still to be confirmed with the State.
 * A missing or unreadable last-use date raises nothing, since the platform cannot tell an unused account from an unknown one.
 */
export function workerFlags(
  face: FlagInput,
  dormantEbtDays: number | undefined,
  today: string,
): WorkerFlag[] {
  const out: WorkerFlag[] = [];
  if (dormantEbtDays && face.ebtLastUsed && ymd.test(face.ebtLastUsed)) {
    const idle = days(face.ebtLastUsed, today);
    if (idle > dormantEbtDays)
      out.push({
        code: "dormant_ebt",
        text: `The EBT account has not been used for ${idle} days (the State's limit is ${dormantEbtDays}).`,
      });
  }
  if (face.decisionFrozen)
    out.push({
      code: "frozen_decision",
      text: face.frozenNote
        ? `The decision on this case is frozen: ${face.frozenNote}`
        : "The decision on this case is frozen.",
    });
  return out;
}
