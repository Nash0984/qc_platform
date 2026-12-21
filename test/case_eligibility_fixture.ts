// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Installs a hand-checkable SNAP initial-month budget on isolated test cases.
 * @module case_eligibility_fixture
 * @remarks
 * Data handled: fabricated household data; tests only.
 * Access: disposable fixture database only.
 */
import type { Db } from "../server/db/client.js";
import { loadRuleRecords } from "../server/rules/store.js";
import type { CaseData } from "../server/domain/cases.js";
import type { Inputs } from "../server/domain/calc.js";

export const expectedAllotment = 15_700; // 16 of 31 days at $306, rounded down.

export async function installEligibilityExample(
  db: Db,
  cases: { id: string; missingResidency?: boolean }[],
) {
  const rows = await loadRuleRecords(db);
  const keys = (prefix: string) => [
    ...new Set(
      rows
        .filter((r) => r.id.startsWith("snap.elig."))
        .flatMap((r) => r.inputs ?? [])
        .filter((k) => k.startsWith(`fact:${prefix}.`))
        .map((k) => k.slice("fact:".length)),
    ),
  ];
  const inputs: Inputs = {
    hh: 1,
    ed: false,
    cat: false,
    earned: 0,
    unearned: 0,
    medical: 0,
    depcare: 0,
    child: 0,
    rent: 0,
    util: 0,
    homeless: false,
    initial: true,
    applicationDay: 16,
    elig: {
      household: {
        ...Object.fromEntries(
          keys("hh")
            .filter((k) => k !== "hh.countable_resources")
            .map((k) => [k, false]),
        ),
        "hh.lives_in_state": true,
        "hh.liquid_resources": 0,
        "hh.monthly_gross_income": 0,
        "hh.monthly_rent_or_mortgage_and_utilities": 0,
        "hh.single_game_cash_prize_share_cents": 0,
      },
      members: [
        {
          id: "member-one",
          facts: {
            ...Object.fromEntries(keys("m").map((k) => [k, false])),
            "m.age": 40,
            "m.countable_months_in_window": 0,
            "m.youngest_dependent_child_age": 0,
            "m.citizen_or_national": true,
            "m.us_resident": true,
            "m.ssn_provided": true,
            "m.works_30_hours_or_equivalent": true,
          },
        },
      ],
      otherCountableResources: 10_000,
      vehicles: [
        {
          "v.fair_market_value": 290_000,
          "v.encumbrance": 280_000,
          "v.excluded": false,
          "v.exempt_from_equity_test": false,
        },
      ],
    },
  };
  for (const { id, missingResidency } of cases) {
    const c = (
      await db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        id,
      ])
    ).rows[0];
    const data = JSON.parse(c.data) as CaseData;
    const sq = structuredClone(inputs);
    if (missingResidency) delete sq.elig!.household["hh.lives_in_state"];
    await db.query(
      "UPDATE cases SET sample_month='2026-10', data=$2 WHERE id=$1",
      [
        id,
        JSON.stringify({
          ...data,
          ew: inputs,
          sq,
          sqCopied: [],
          authorized: {
            cents: expectedAllotment,
            restoredCents: 0,
            source: "intake",
          },
        }),
      ],
    );
  }
  return inputs;
}
