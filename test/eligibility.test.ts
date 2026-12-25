// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests non-financial eligibility wired into calc(): resource limits, vehicles, derived categorical eligibility, and the case with no block supplied. Expected values are worked from the statute and regulation text, not engine output.
 * @module eligibility.test
 * @see 7 U.S.C. 2015(c), (d), (f), (o); 7 CFR 273.1, 273.4, 273.5, 273.6, 273.8
 * @remarks
 * Data handled: synthetic test data only (invented resources and household members).
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { calc, rulesInForceOnForSampleMonth } from "../server/domain/calc.js";
import {
  evaluateEligibility,
  eligibilitySchema,
  type EligibilityBlock,
} from "../server/domain/eligibility.js";
import { DomainError } from "../server/domain/errors.js";
import { testParams } from "./support.js";

const ctx = testParams("2026-10");
const MEMBER_KEYS = [
  "m.age",
  "m.age_16_17_not_head_or_in_school",
  "m.bona_fide_student_half_time",
  "m.california_indian",
  "m.cares_for_child_under_6_or_incapacitated_person",
  "m.child_under18_under_parental_control_of_member",
  "m.citizen_or_national",
  "m.cofa_resident",
  "m.commercial_boarding_house_resident",
  "m.complying_with_tanf_or_ui_work_registration",
  "m.countable_months_in_window",
  "m.cuban_haitian_entrant",
  "m.employed_20_hours_or_work_study",
  "m.enrolled_half_time_higher_ed",
  "m.enrolled_through_work_incentive_program",
  "m.exempt_under_general_work_rules",
  "m.fails_sec_2029_requirements",
  "m.fleeing_felon",
  "m.in_drug_alcohol_treatment",
  "m.in_other_household_same_month",
  "m.indian_or_urban_indian",
  "m.is_spouse_of_member",
  "m.lawful_permanent_resident",
  "m.medically_certified_unfit",
  "m.meets_abawd_work_or_program",
  "m.not_physically_mentally_fit",
  "m.parent_of_child_6_to_11_without_child_care",
  "m.parent_of_child_under_6",
  "m.placed_in_school_by_qualifying_program",
  "m.pregnant",
  "m.quit_job_without_good_cause",
  "m.receives_tanf",
  "m.refuses_employment_information",
  "m.refuses_employment_training",
  "m.refuses_suitable_job_offer",
  "m.refuses_to_register",
  "m.reduced_work_below_30_hours_without_good_cause",
  "m.responsible_for_dependent_child",
  "m.serving_ipv_disqualification",
  "m.single_parent_full_time_student_child_under_12",
  "m.ssn_applied",
  "m.ssn_good_cause",
  "m.ssn_provided",
  "m.under22_with_parent_or_stepparent",
  "m.us_resident",
  "m.violating_probation_or_parole",
  "m.works_30_hours_or_equivalent",
  "m.youngest_dependent_child_age",
  "m.physically_mentally_fit",
];
const member = (id: string, o: Record<string, boolean | number> = {}) => ({
  id,
  facts: {
    ...Object.fromEntries(MEMBER_KEYS.map((k) => [k, false])),
    "m.age": 40,
    "m.countable_months_in_window": 0,
    "m.youngest_dependent_child_age": 0,
    "m.citizen_or_national": true,
    "m.us_resident": true,
    "m.ssn_provided": true,
    "m.works_30_hours_or_equivalent": true,
    ...o,
  },
});
const HH = {
  "hh.all_members_receive_qualifying_tanf_services": false,
  "hh.all_members_receive_ssi": false,
  "hh.all_members_receive_tanf_cash": false,
  "hh.entire_household_institutionalized_or_disqualified": false,
  "hh.in_asset_transfer_period": false,
  "hh.liquid_resources": 0,
  "hh.lives_in_state": true,
  "hh.migrant_or_seasonal_farmworker_destitute": false,
  "hh.monthly_gross_income": 0,
  "hh.monthly_rent_or_mortgage_and_utilities": 0,
  "hh.refuses_to_cooperate": false,
};
const block = (o: Partial<EligibilityBlock> = {}): EligibilityBlock => ({
  household: HH,
  members: [member("a")],
  vehicles: [],
  otherCountableResources: 100_000,
  ...o,
});
const IN = {
  hh: 1,
  ed: false,
  cat: false,
  earned: 0,
  unearned: 100_000,
  medical: 0,
  depcare: 0,
  child: 0,
  rent: 0,
  util: 0,
  homeless: false,
};

describe("calc() with the optional non-financial block", () => {
  test("without the block nothing changes and the tests are reported as not evaluated", () => {
    const r = calc(IN, ctx);
    assert.equal(r.eligibility, undefined);
    assert.equal(r.elig, true);
  });
  test("a compliant single adult with $1,000 resources is eligible", () => {
    const r = calc({ ...IN, elig: block() }, ctx);
    assert.deepEqual(r.eligibility?.householdFailed, []);
    assert.equal(r.eligibility?.members[0]?.ok, true);
    assert.equal(r.elig, true);
  });
  test("resources above the FY2027 limit ($3,000) make the household ineligible; at the limit they pass", () => {
    assert.equal(
      calc({ ...IN, elig: block({ otherCountableResources: 300_001 }) }, ctx)
        .elig,
      false,
    );
    assert.equal(
      calc({ ...IN, elig: block({ otherCountableResources: 300_000 }) }, ctx)
        .elig,
      true,
    );
  });
  test("an elderly or disabled household has the $4,750 limit", () => {
    assert.equal(
      calc(
        { ...IN, ed: true, elig: block({ otherCountableResources: 475_000 }) },
        ctx,
      ).elig,
      true,
    );
    assert.equal(
      calc(
        { ...IN, ed: true, elig: block({ otherCountableResources: 475_001 }) },
        ctx,
      ).elig,
      false,
    );
  });
  test("a vehicle contributes only the greater of FMV over $4,650 and equity", () => {
    // FMV $10,000, owed $9,000: FMV excess 5,350; equity 1,000; the greater is 5,350 -> 535,000 cents, over the $3,000 limit
    const r = evaluateEligibility(
      block({
        otherCountableResources: 0,
        vehicles: [
          {
            "v.fair_market_value": 1_000_000,
            "v.encumbrance": 900_000,
            "v.excluded": false,
            "v.exempt_from_equity_test": false,
          },
        ],
      }),
      false,
      ctx,
    );
    assert.equal(r.countableResources, 535_000);
    assert.equal(r.householdFailed.includes("snap.elig.hh.resources_ok"), true);
  });
  test("categorical eligibility is derived: all members on TANF cash bypasses the resource test", () => {
    const r = calc(
      {
        ...IN,
        elig: block({
          otherCountableResources: 900_000,
          household: { ...HH, "hh.all_members_receive_tanf_cash": true },
        }),
      },
      ctx,
    );
    assert.equal(r.eligibility?.cat, true);
    assert.equal(r.elig, true);
  });
  test("broad-based categorical eligibility is off in the federal baseline", () => {
    const r = evaluateEligibility(
      block({
        household: {
          ...HH,
          "hh.all_members_receive_qualifying_tanf_services": true,
        },
      }),
      false,
      ctx,
    );
    assert.equal(r.cat, false);
  });
  test("an ineligible non-citizen member is reported; the household stays eligible while another member passes", () => {
    const b = block({
      members: [member("a"), member("b", { "m.citizen_or_national": false })],
    });
    const r = calc({ ...IN, hh: 2, elig: b }, ctx);
    assert.deepEqual(
      r.eligibility?.members.map((m) => m.ok),
      [true, false],
    );
    assert.deepEqual(r.eligibility?.members[1]?.failed, [
      "snap.elig.member.alien_status_ok",
    ]);
    assert.equal(r.elig, true);
  });
  test("when no member passes the household is ineligible, with a reason and a $0 allotment", () => {
    const r = calc(
      {
        ...IN,
        elig: block({
          members: [member("a", { "m.citizen_or_national": false })],
        }),
      },
      ctx,
    );
    assert.equal(r.elig, false);
    assert.equal(r.allot, 0);
    assert.match(r.reason, /No household member/);
  });
  test("an able-bodied adult without dependents who is not working and has used 3 countable months is not eligible; 2 months is", () => {
    const f = {
      "m.physically_mentally_fit": true,
      "m.works_30_hours_or_equivalent": false,
    };
    const out = (months: number) =>
      calc(
        {
          ...IN,
          elig: block({
            members: [
              member("a", { ...f, "m.countable_months_in_window": months }),
            ],
          }),
        },
        ctx,
      ).eligibility?.members[0];
    assert.equal(out(3)?.ok, false);
    assert.deepEqual(out(3)?.failed, ["snap.elig.member.abawd_ok"]);
    assert.equal(out(2)?.ok, true);
  });
  test("a household that does not live in the state is ineligible", () => {
    const r = calc(
      {
        ...IN,
        elig: block({ household: { ...HH, "hh.lives_in_state": false } }),
      },
      ctx,
    );
    assert.equal(r.elig, false);
    assert.match(r.reason, /snap\.elig\.hh\.state_resident/);
  });
  test("a missing fact fails closed with a 422, not a guess", () => {
    const { "hh.lives_in_state": _, ...rest } = HH;
    assert.throws(
      () => calc({ ...IN, elig: block({ household: rest }) }, ctx),
      (e: unknown) => e instanceof DomainError && e.status === 422,
    );
  });
});

describe("eligibilitySchema", () => {
  test("rejects a computed fact supplied by the caller and unprefixed keys", () => {
    assert.equal(
      eligibilitySchema.safeParse(
        block({ household: { ...HH, "hh.countable_resources": 1 } }),
      ).success,
      false,
    );
    assert.equal(
      eligibilitySchema.safeParse(
        block({ members: [{ id: "a", facts: { age: 3 } }] }),
      ).success,
      false,
    );
    assert.equal(eligibilitySchema.safeParse(block()).success, true);
  });
});
void rulesInForceOnForSampleMonth;

test("countable value adds up over every vehicle", () => {
  const car = {
    "v.fair_market_value": 1_000_000,
    "v.encumbrance": 900_000,
    "v.excluded": false,
    "v.exempt_from_equity_test": false,
  };
  const r = evaluateEligibility(
    block({ otherCountableResources: 0, vehicles: [car, car] }),
    false,
    ctx,
  );
  assert.equal(r.countableResources, 1_070_000);
});
