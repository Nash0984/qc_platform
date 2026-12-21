// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The FNS-245 findings of a negative case review: the codes a reviewer may save for items H, J, K, L and M, the up to three variances of items O and P (required when item L is code 2 and item M is not completed, or item M is code 3), the SAVE facts of 7 CFR 275.13(c)(2), the reason a review is not complete (7 CFR 275.13(e)(1)), item M(b) "00" (not applicable), required with item M codes 1 and 3, the items a completed review still lacks, and whether the sampled action was valid under Handbook 310 (2026) s.1350.2.
 * @module domain/negative_review
 * @see FNS-245 items H to P; 7 CFR 275.13; Handbook 310 s.1350, s.1360
 * @remarks
 * Data handled: none - FNS-245 code values only, no household data.
 * Access: none - pure computation.
 */
import { z } from "zod";
import { FNS245 } from "./codes.js";

/** The reviewer's FNS-245 findings on a negative case: item H action type, item J notice, item K recorded reason, item L validity, item M expanded review and, with M code 2, the other reason (item M(b), a reason code). Every value is a code string. */
export interface NegativeReview {
  actionType?: string;
  notice?: string;
  reason?: string;
  reasonValid?: string;
  expanded?: string;
  otherReason?: string;
  /** 7 CFR 275.13(c)(2): the SAVE facts when the agency's action rested on a wrong SAVE result, as the facts of rule record `qc.negative.save_variance_excluded` (yes or no each). */
  saveExclusion?: Record<string, boolean>;
  /** 7 CFR 275.13(e)(1): why a review coded FNS-245 item N code 3 is not complete. Only these two reasons are allowed. */
  notCompleteReason?: NotCompleteReason;
  /** FNS-245 items O and P: up to three variances, each an FNS-380 element number and a nature code of that element (or a nature every element takes). */
  variances?: NegativeVariance[];
}

/** One variance: item O (element) and item P (nature), paired by position. */
export interface NegativeVariance {
  element: string;
  nature: string;
}

/** Most variances a negative review records (Form FNS-245 Section IV: "The reviewer can list up to 3 variances"). */
export const MAX_NEGATIVE_VARIANCES = 3;

/** The two reasons 7 CFR 275.13(e)(1) allows for a negative case reported not complete. */
export const NOT_COMPLETE_REASONS = {
  record_not_found:
    "The case record could not be found after all reasonable efforts",
  late_with_fna_approval:
    "The review is late, and the Food and Nutrition Administration (FNA, formerly FNS) approved reporting it not complete before",
} as const;
export type NotCompleteReason = keyof typeof NOT_COMPLETE_REASONS;

/** The questions a reviewer answers for the 7 CFR 275.13(c)(2) SAVE exclusion, keyed by the facts of rule record `qc.negative.save_variance_excluded`. */
export const SAVE_EXCLUSION_QUESTIONS: Record<string, string> = {
  "v.neg_action_based_on_erroneous_save":
    "The agency denied, suspended or ended benefits because of a wrong SAVE result",
  "v.save_properly_used": "The agency used SAVE the right way",
  "v.alien_name_provided": "The agency gave you the person's name",
  "v.alien_status_provided":
    "The agency gave you the person's immigration status",
  "v.asvi_or_g845_provided":
    "The agency gave you the SAVE verification number, or the G-845 that U.S. Citizenship and Immigration Services (USCIS) marked",
};

/** The item M(b) entry for "not applicable", which the FNS-245 instructions ask for with item M codes 1 and 3. */
export const NOT_APPLICABLE = "00";
/** The codes item M(b) takes: "00" with item M codes 1 and 3, a reason code from item K with code 2. */
export const OTHER_REASON_CODES: Record<string, string> = {
  [NOT_APPLICABLE]: "Not applicable",
  ...FNS245.reason,
};

const code = (table: Record<string, string>, item: string) =>
  z
    .string()
    .refine((v) => Object.hasOwn(table, v), {
      message: `Choose a code from Form FNS-245 ${item}.`,
    })
    .optional();

/** What a reviewer may save as the FNS-245 findings. Each value must be a code from its item. */
export const NegativeReviewSchema = z
  .object({
    actionType: code(FNS245.actionType, "item H"),
    notice: code(FNS245.notice, "item J"),
    reason: code(FNS245.reason, "item K"),
    reasonValid: code(FNS245.reasonValidity, "item L"),
    expanded: code(FNS245.expandedReview, "item M"),
    // Item M(b) takes "00" (not applicable) with item M code 1 or 3 (FNS-245 instructions, item M).
    otherReason: code(OTHER_REASON_CODES, "item M(b)"),
    saveExclusion: z
      .record(
        z.string().refine((k) => Object.hasOwn(SAVE_EXCLUSION_QUESTIONS, k), {
          message: "Answer only the SAVE questions on the screen.",
        }),
        z.boolean(),
      )
      .optional(),
    variances: z
      .array(
        z
          .object({
            element: z
              .string()
              .refine((e) => Object.hasOwn(FNS245.variance.element, e), {
                message: "Choose an element number from Form FNS-245 item O.",
              }),
            nature: z
              .string()
              .refine(
                (n) =>
                  Object.hasOwn(FNS245.variance.anyElement, n) ||
                  Object.values(FNS245.variance.element).some((el) =>
                    Object.hasOwn(el.natures, n),
                  ),
                {
                  message: "Choose a nature code from Form FNS-245 item P.",
                },
              ),
          })
          .strict(),
      )
      .max(MAX_NEGATIVE_VARIANCES, {
        message: "Record up to three variances (Form FNS-245 items O and P).",
      })
      .optional(),
    notCompleteReason: z
      .string()
      .refine(
        (v): v is NotCompleteReason => Object.hasOwn(NOT_COMPLETE_REASONS, v),
        {
          message:
            "A negative case is reported not complete for only two reasons (7 CFR 275.13(e)(1)). One is that the case record cannot be found after all reasonable efforts. The other is that the review is late and the Food and Nutrition Administration (FNA, formerly FNS) approved that before. If the agency could not process the review, finish the review and code it complete.",
        },
      )
      .optional(),
  })
  .strict();

/**
 * Items O and P are required when item L is code 2 and item M is not completed, or when item M is code 3 (Form FNS-245 Section IV,
 * settings/sources/fns-245-with-instructions.txt). At their option States may complete them in other cases.
 */
export function variancesRequired(nr: NegativeReview): boolean {
  return (nr.reasonValid === "2" && !nr.expanded) || nr.expanded === "3";
}

/** Each variance's nature must be a nature item P takes under its element, or one that every element takes (98 and 99). */
export function variancePairProblems(
  variances: NegativeVariance[] | undefined,
): string[] {
  return (variances ?? []).flatMap((v, i) => {
    const own = FNS245.variance.element[v.element]?.natures ?? {};
    return Object.hasOwn(own, v.nature) ||
      Object.hasOwn(FNS245.variance.anyElement, v.nature)
      ? []
      : [
          `Variance ${i + 1}: nature ${v.nature} is not valid for element ${v.element} (Form FNS-245 item P)`,
        ];
  });
}

/** FNS-245 items a completed negative review must carry before it leaves Determination, in plain words for the reviewer (Handbook 310 s.1350.4). An empty list means the findings are complete. */
export function negativeReviewProblems(
  nr: NegativeReview | undefined,
): string[] {
  const r = nr ?? {};
  const out: string[] = [];
  if (!r.actionType) out.push("Record the action type (Form FNS-245 item H)");
  if (!r.notice)
    out.push("Record whether the notice met the rules (Form FNS-245 item J)");
  if (!r.reason)
    out.push("Record the reason the agency gave (Form FNS-245 item K)");
  if (!r.reasonValid)
    out.push("Record whether that reason is valid (Form FNS-245 item L)");
  if (r.reasonValid === "1" && r.expanded)
    out.push(
      "Leave item M empty when the reason is valid (Form FNS-245 item L code 1)",
    );
  if (
    r.expanded === "2" &&
    (!r.otherReason || r.otherReason === NOT_APPLICABLE)
  )
    out.push(
      "Record the other reason the action was valid for (Form FNS-245 item M(b))",
    );
  if (
    r.reasonValid !== "1" &&
    (r.expanded === "1" || r.expanded === "3") &&
    r.otherReason !== NOT_APPLICABLE
  )
    out.push(
      `Enter ${NOT_APPLICABLE} (not applicable) in item M(b) when item M is code ${r.expanded}`,
    );
  if (!r.expanded && r.otherReason)
    out.push("Leave item M(b) empty when item M is empty");
  if (variancesRequired(r) && !r.variances?.length)
    out.push(
      "Record each variance: its element (Form FNS-245 item O) and its nature (item P). Items O and P are required here",
    );
  return out;
}

/**
 * Whether the sampled negative action was valid, under Handbook 310 (2026) s.1350.2: the action is invalid when the household was not properly notified (item J code 2)
 * or when the recorded reason is not correct, unless a review beyond the case record found the recorded reason correct (item M code 1).
 * A valid action for a reason the agency did not give (item M code 2) is invalid, because the notice must match the reason (owner's decision, 2026-11-07).
 * `saveExcluded` is the result of the 7 CFR 275.13(c)(2) SAVE test on the recorded facts.
 */
export function negativeFinding(
  nr: NegativeReview,
  saveExcluded = false,
): "valid" | "invalid" {
  if (nr.notice === "2") return "invalid";
  // 7 CFR 275.13(c)(2): a wrong action that rested on a wrong SAVE result, with the three items supplied, is excluded and counts as valid (owner's decision, 2026-11-08).
  if (saveExcluded) return "valid";
  if (nr.reasonValid === "1") return "valid";
  return nr.expanded === "1" ? "valid" : "invalid";
}
