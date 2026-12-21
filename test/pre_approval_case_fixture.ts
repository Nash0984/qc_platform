// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds an explicitly complete pending-case input for isolated pre-approval tests.
 * @module pre_approval_case_fixture
 * @remarks Data handled: fabricated household amounts and facts only.
 * Access: test-only factory; does not read, store, or transmit records.
 */
import { emptyCase, has, type CanonicalCase } from "../server/iee/canonical.js";

export function pendingCase(
  caseKey: string,
  workerRef: string | undefined,
  earnedCents: number,
  program = "SNAP",
): CanonicalCase {
  const member = (seq: number) => ({
    seq,
    ageYears: has(30),
    disabled: has(false),
    abawd: has(false),
  });
  return {
    ...emptyCase(caseKey, program),
    workerRef,
    householdSize: has(2),
    members: [member(1), member(2)],
    earnedCents: has(earnedCents),
    unearnedCents: has(0),
    medicalCents: has(0),
    dependentCareCents: has(0),
    childSupportCents: has(0),
    rentCents: has(80000),
    utilityCents: has(20000),
    homeless: has(false),
    homelessActual: has(false),
    categorical: has(false),
    bbce: has(false),
    expedited: has(false),
    initialMonth: has(false),
    monthsSinceCert: has(3),
    married: has(false),
    children: has(false),
    utilityFacts: has({
      heatCool: true,
      energyAssistance: false,
      otherUtility: false,
      phone: false,
    }),
    suaAnchorCents: has(null),
    reportedAmountsCents: has([earnedCents, 80000, 20000]),
    agencyAllotmentCents: has(30000),
    agencyMonthlyIncomeCents: has(earnedCents),
  };
}
