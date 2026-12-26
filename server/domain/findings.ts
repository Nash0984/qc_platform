// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks a case's findings against the Handbook code tables and the computed variance (an excluded variance does not count toward the Item 8 match), and classifies a cause as agency or client.
 * Lists the 7 CFR 275.12(d)(2) variance exclusions a finding may record, with the questions each rule record needs, and works out the two date facts of the 120-day new-rule window ((d)(2)(vii)(A) to (E)).
 * @module domain/findings
 * @see FNS-380-1 Section 2 items 12-19; Handbook 310 Appendix C; 7 CFR 275.12(d)(2); Handbook 310 s.750 to 757
 * @remarks
 * Data handled: finding codes, dollar amounts, an optional note, and the yes-or-no facts and dates of a recorded exclusion; no direct identifiers.
 * Access: none - pure computation.
 */
import {
  AGENCY_C,
  CAUSE,
  CLIENT_C,
  DISC,
  ELNAME,
  ELNAT,
  FIND,
  NAT,
  OCC,
} from "./codes.js";
import type { Variance } from "./calc.js";
import { z } from "zod";

export interface Finding {
  elem: number;
  nature: number;
  cause: number;
  finding: 2 | 3 | 4;
  amount: number;
  discovery: number;
  verified: number;
  occurrence: number;
  note?: string;
  /** Which 7 CFR 275.12(d)(2) variance exclusion the reviewer applied to this variance, and its facts: `rule` is the id of the rule record that holds the test, `facts` the answer to each of its questions (a fact id from `EXCLUSIONS`). An excluded variance is recorded but left out of the error determination (FNS-380-1 Item 14 code 8; Handbook 310 s.622.1, s.750). */
  exclusion?: Exclusion;
}

export interface Exclusion {
  rule: string;
  facts: Record<string, boolean | string>;
}

/** One question a reviewer answers for an exclusion: a fact the rule record reads (yes or no) or a date (YYYY-MM-DD). */
export interface ExclusionQuestion {
  fact: string;
  label: string;
  kind: "yes_no" | "date" | "text";
  /** For a text question, the answers the agency setting allows; the page offers them as a list. */
  options?: string[];
}

const yn = (fact: string, label: string): ExclusionQuestion => ({
  fact,
  label,
  kind: "yes_no",
});
const SAVE_USED = yn(
  "v.state_used_save_properly",
  "The agency used SAVE the right way",
);
const ACTED_SINCE = yn(
  "v.recertified_or_acted_on_since",
  "Before the sample month, the case was due for recertification or the agency acted on it for another reason",
);
const ACTION_DATE: ExclusionQuestion = {
  fact: "v.action_date",
  label: "Date of the action on the case that caused the variance",
  kind: "date",
};
const NEW_RULE_DATES: ExclusionQuestion[] = [
  ACTED_SINCE,
  {
    fact: "v.state_implemented_date",
    label:
      "Date the agency put the change in effect: the date of its written notice to all its workers",
    kind: "date",
  },
  ACTION_DATE,
];
// The reissued 2025 memos hold the agency harmless from the start date of the law, so the day it put the change in effect is not asked.
const DATED_EXCLUSION_DATES: ExclusionQuestion[] = [ACTED_SINCE, ACTION_DATE];

/**
 * The 7 CFR 275.12(d)(2) variance exclusions a reviewer may record on a finding, keyed by the rule record that holds each test, with the questions the reviewer answers.
 * The rule record decides; these questions only collect its facts. For the new-rule exclusion (vii) and the two OBBB memos, the dates decide whether the action fell in the 120-day window, and code works out that fact.
 */
export const EXCLUSIONS: Record<string, ExclusionQuestion[]> = {
  "qc.variance_excl.unverifiable_income": [
    yn(
      "v.income_source_refused_verification",
      "The source of the income would not give proof of it at certification",
    ),
    yn(
      "v.no_other_verification_source",
      "No other source of proof was available",
    ),
    yn(
      "v.conclusive_documentation_of_attempts",
      "The case record lists each try to get proof and why it failed",
    ),
  ],
  "qc.variance_excl.expedited_postponed_verification": [
    yn(
      "v.expedited_first_month",
      "QC picked the case in its first month of expedited service",
    ),
    yn(
      "v.expedited_second_month",
      "QC picked the case in its second month of expedited service",
    ),
    yn(
      "v.applied_after_15th",
      "The household applied after the 15th and got expedited service with proof put off for both months",
    ),
    yn(
      "v.from_postponed_verification",
      "The variance comes from proof that was put off as the rules allow",
    ),
    yn(
      "v.is_residency_or_boi_or_identity_or_expedited_income_error",
      "The variance is in residency, the benefit math, who the person is, or how expedited income was counted",
    ),
  ],
  "qc.variance_excl.unreported_not_required": [
    yn(
      "v.change_after_certification",
      "The change happened after certification",
    ),
    yn("v.was_reported", "The household reported the change"),
    yn(
      "v.required_to_be_reported_by_review_date",
      "The household had to report the change by the review date",
    ),
  ],
  "qc.variance_excl.questionable_expense_not_provided_for": [
    yn(
      "v.deduction_not_provided_for_questionable_expense",
      "The worker left out a questionable expense so certification would not be held up",
    ),
    yn(
      "v.verification_later_provided_state_did_not_redetermine",
      "The household later gave proof and the agency did not work out the benefits again",
    ),
  ],
  "qc.variance_excl.federal_source_info": [
    yn(
      "v.info_from_appropriate_federal_source",
      "The agency used facts from a Federal source that pays the income, bills the expense or sets the fact",
    ),
    yn(
      "v.correctly_processed_timely",
      "The worker acted correctly on the newest facts the agency had",
    ),
  ],
  "qc.variance_excl.save_verification": [
    yn(
      "v.based_on_save_verification",
      "The variance comes from a check of immigration papers through the Systematic Alien Verification for Entitlements (SAVE) program",
    ),
    SAVE_USED,
    yn(
      "v.state_gave_name_status_and_verification_number_or_g845",
      "The agency gave you the person's name, status, and the SAVE verification number or the annotated G-845",
    ),
  ],
  "qc.variance_excl.save_wait": [
    yn(
      "v.waiting_for_ins_response",
      "The agency was waiting for an answer from the Systematic Alien Verification for Entitlements (SAVE) program",
    ),
    SAVE_USED,
    yn(
      "v.state_gave_request_date_or_g845",
      "The agency gave you the date it asked, or the completed G-845 for a second check",
    ),
  ],
  "qc.variance_excl.new_provision_120_days": [
    yn(
      "v.from_new_provision",
      "The variance comes from putting a new Federal rule or law change into effect",
    ),
    {
      fact: "v.provision",
      label: "The rule or law change, if the agency started it early",
      kind: "text",
    },
    {
      fact: "v.required_implementation_date",
      label:
        "Date the rule, or the memo from the Food and Nutrition Administration (FNA, formerly FNS), says the change must start",
      kind: "date",
    },
    ...NEW_RULE_DATES,
  ],
  "snap.qc.obbb_abawd_misapplication_exclusion_end": [
    yn(
      "v.from_new_provision",
      "The variance comes from one of the 4 changes for able-bodied adults without dependents (ABAWD) in the memo of October 3, 2025 from the Food and Nutrition Administration (FNA, formerly FNS)",
    ),
    ...DATED_EXCLUSION_DATES,
  ],
  "snap.qc.obbb_alien_misapplication_exclusion_end": [
    yn(
      "v.from_new_provision",
      "The variance comes from the noncitizen changes in the memo of October 31, 2025 from the Food and Nutrition Administration (FNA, formerly FNS)",
    ),
    ...DATED_EXCLUSION_DATES,
  ],
  "snap.qc.obbb_sua_misapplication_exclusion_end": [
    yn(
      "v.from_new_provision",
      "The variance comes from the energy assistance payment changes in the memo of August 29, 2025 from the Food and Nutrition Administration (FNA, formerly FNS)",
    ),
    ...DATED_EXCLUSION_DATES,
  ],
  "qc.variance_excl.incorrect_written_federal_policy": [
    yn(
      "v.from_incorrect_written_federal_policy",
      "The agency acted on wrong written policy from a USDA employee allowed to issue SNAP policy",
    ),
    yn(
      "v.state_applied_it_correctly",
      "The agency applied that policy correctly",
    ),
  ],
  "qc.variance_excl.child_support_unreported_change": [
    yn(
      "v.element_is_child_support_deduction",
      "The variance is in the child support deduction",
    ),
    yn(
      "v.from_unreported_change_after_certification",
      "It comes from a change after the last certification that was not reported",
    ),
  ],
};

/** The name a reviewer reads for each exclusion in `EXCLUSIONS`, in plain words (docs/COPY_STANDARD.md). The rule record's title and citation are shown with it. */
export const EXCLUSION_LABELS: Record<keyof typeof EXCLUSIONS, string> = {
  "qc.variance_excl.unverifiable_income":
    "Income the agency could not get proof of",
  "qc.variance_excl.expedited_postponed_verification":
    "Proof put off for expedited service",
  "qc.variance_excl.unreported_not_required":
    "A change the household did not have to report",
  "qc.variance_excl.questionable_expense_not_provided_for":
    "An expense left out until proof came",
  "qc.variance_excl.federal_source_info": "Facts from a Federal source",
  "qc.variance_excl.save_verification":
    "A check of immigration papers through the Systematic Alien Verification for Entitlements (SAVE) program",
  "qc.variance_excl.save_wait": "Waiting for a SAVE answer",
  "qc.variance_excl.new_provision_120_days":
    "A new Federal rule in its first 120 days",
  "snap.qc.obbb_abawd_misapplication_exclusion_end":
    "The 2025 work rule changes for adults without dependents",
  "snap.qc.obbb_alien_misapplication_exclusion_end":
    "The 2025 noncitizen rule changes",
  "snap.qc.obbb_sua_misapplication_exclusion_end":
    "The 2025 energy assistance payment changes",
  "qc.variance_excl.incorrect_written_federal_policy":
    "Wrong written policy from the U.S. Department of Agriculture (USDA)",
  "qc.variance_excl.child_support_unreported_change":
    "A child support change the household did not report",
};

/** The shape of a recorded exclusion, as a case save takes it and the API contract describes it. At most as many answers as the exclusion has questions. */
export const ExclusionSchema = z
  .object({
    rule: z
      .string()
      .max(100)
      .describe(
        "The rule record of the 7 CFR 275.12(d)(2) exclusion, from the exclusion list in /api/reference.",
      ),
    facts: z
      .record(z.string().max(100), z.union([z.boolean(), z.string().max(200)]))
      .describe(
        "The answer to each question of the exclusion, by fact: yes or no, a date as year-month-day, or the name of the rule change.",
      ),
  })
  .strict()
  .refine(
    (e) =>
      Object.keys(e.facts).length <=
      (Object.hasOwn(EXCLUSIONS, e.rule) ? EXCLUSIONS[e.rule].length : 0),
    { message: "Answer only the questions on the screen for this exclusion." },
  )
  .describe(
    "A variance left out of the error under 7 CFR 275.12(d)(2), with the facts its rule record needs. The case checks the facts against the record.",
  );

/** The rule record of 7 CFR 275.12(d)(2)(vii), the 120-day new-rule exclusion. The OBBB records are cases of it with their window set by FNA. */
export const NEW_PROVISION_RULE = "qc.variance_excl.new_provision_120_days";
/** The OBBB records whose value is the last day of their window (FNA memos of 2026-11-19). */
export const DATED_EXCLUSIONS = [
  "snap.qc.obbb_abawd_misapplication_exclusion_end",
  "snap.qc.obbb_alien_misapplication_exclusion_end",
  "snap.qc.obbb_sua_misapplication_exclusion_end",
];

/**
 * The two facts of 7 CFR 275.12(d)(2)(vii) that the dates decide: whether the action fell inside the window, and whether it came before the State put the change in effect.
 * The window starts on `start` and ends on its `days`th day after ((A), (D)). A State that put the change in effect late gets only the time left, and one that put it in effect after the window gets none ((B), (C)).
 * Implementation is the date of the State's written statewide notice to its workers ((E)).
 */
export function newProvisionFacts(w: {
  start: string;
  end: string;
  stateImplemented: string;
  action: string;
}): { within: boolean; beforeState: boolean } {
  const from = w.stateImplemented > w.start ? w.stateImplemented : w.start;
  return {
    within:
      w.stateImplemented <= w.end && w.action >= from && w.action <= w.end,
    beforeState: w.action < w.stateImplemented,
  };
}

const has = (o: object, k: string) => Object.hasOwn(o, k);

/** `anyElementNatures` (parameter, Handbook 310 Appendix C) lists nature codes valid with any element. */
export function findingProblems(
  findings: Finding[],
  V: Variance | null,
  anyElementNatures: number[],
): string[] {
  const out: string[] = [];
  const counted = findings.filter((f) => !f.exclusion);
  findings.forEach((f, i) => {
    const n = `Finding ${i + 1}`;
    if (!has(ELNAME, String(f.elem)))
      out.push(`${n}: unknown element ${f.elem}`);
    const allowed = has(ELNAT, String(f.elem))
      ? ELNAT[String(f.elem)]
      : undefined;
    if (!has(NAT, String(f.nature)))
      out.push(`${n}: unknown nature code ${f.nature}`);
    else if (
      allowed &&
      !anyElementNatures.includes(f.nature) &&
      !allowed.includes(f.nature)
    )
      out.push(`${n}: nature ${f.nature} is not valid for element ${f.elem}`);
    if (!has(CAUSE, String(f.cause)))
      out.push(`${n}: unknown cause code ${f.cause}`);
    if (![2, 3, 4].includes(f.finding))
      out.push(`${n}: finding must be 2, 3 or 4`);
    if (!has(DISC, String(f.discovery)))
      out.push(`${n}: unknown discovery code`);
    if (!has(DISC, String(f.verified))) out.push(`${n}: unknown verified code`);
    if (!has(OCC, String(f.occurrence)))
      out.push(`${n}: unknown occurrence code`);
    // Appendix C item 15: with one variance the finding must equal Item 8; with several, each finding records an individual variance's impact. An excluded variance is not part of the error.
    if (
      V?.over &&
      !f.exclusion &&
      counted.length === 1 &&
      f.finding !== V.item8
    )
      out.push(
        `${n}: finding ${f.finding} differs from the computed Item 8 result ${V.item8} (${FIND[String(V.item8)]})`,
      );
  });
  return out;
}

export function agencyOrClient(cause: number): "agency" | "client" | "other" {
  return AGENCY_C.includes(cause)
    ? "agency"
    : CLIENT_C.includes(cause)
      ? "client"
      : "other";
}
