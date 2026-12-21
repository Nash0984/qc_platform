// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Routes for the optional second-party review (FNS Handbook 310 section 154.6): read a case's second-party status and record, record a review, and read the period report.
 * @module routes/second_party_review
 * @see FNS Handbook 310 section 154.6
 * @remarks
 * Data handled: case id, staff ids and names, and the old and new values of changed review items; no direct identifiers beyond the case.
 * Access: permissions are checked in the second-party review service.
 */
import type { Hub } from "./hub.js";
import { z } from "zod";
import { SecondPartyReviewService } from "../domain/second_party_reviews.js";

const OUTCOME = z.enum(["agrees", "changes"]);
const Split = z.object({
  inError: z.number().int(),
  notInError: z.number().int(),
  notYetRated: z
    .number()
    .int()
    .describe(
      "Cases that have not reached supervisory review, so have no stored result.",
    ),
  percentInError: z
    .number()
    .nullable()
    .describe(
      "Percent of the rated cases found in error; null when none are rated.",
    ),
});

export function registerSecondPartyReviewRoutes(h: Hub): void {
  const { app, d, audit, svc, principalOf } = h;
  const reviews = new SecondPartyReviewService(d.db, d.cfg, audit, svc);
  const CaseParams = z.object({ id: z.string() });
  app.get(
    "/api/cases/:id/second-party-review",
    {
      schema: {
        operationId: "cases.getSecondPartyReview",
        summary:
          "Read whether a case was chosen for a second-party review, and the review record",
        params: CaseParams,
        response: {
          200: z.object({
            enabled: z.boolean(),
            decided: z.boolean(),
            selected: z.boolean(),
            coverage: z.enum(["all", "percent"]).nullable(),
            percent: z.number().int().nullable(),
            decidedAt: z.string().nullable(),
            required: z
              .boolean()
              .describe("True while the case is chosen and has no review yet."),
            canRecord: z.boolean(),
            reviews: z.array(
              z.object({
                id: z.string(),
                reviewerId: z.string(),
                reviewerName: z.string().nullable(),
                outcome: OUTCOME,
                changes: z.array(
                  z.object({
                    item: z.string(),
                    from: z.unknown(),
                    to: z.unknown(),
                  }),
                ),
                reason: z.string().nullable(),
                caseVersionBefore: z.number().int(),
                caseVersionAfter: z.number().int(),
                recordedAt: z.string(),
              }),
            ),
          }),
        },
      },
    },
    async (req) =>
      reviews.get(await principalOf(req), (req.params as { id: string }).id),
  );
  app.post(
    "/api/cases/:id/second-party-review",
    {
      schema: {
        operationId: "cases.recordSecondPartyReview",
        summary:
          "Record the second-party review of a chosen case; a change is applied to the case and the review record",
        params: CaseParams,
        // Every field is optional here so a caller who is not signed in gets "sign in required"; the service checks each field after sign-in.
        body: z
          .object({
            outcome: OUTCOME.optional().describe(
              '"agrees" with the findings, or "changes" one or more items.',
            ),
            changes: z
              .array(
                z
                  .object({
                    item: z
                      .string()
                      .describe(
                        "The item changed: disposition, results, findings, narrE, narrF, negativeReview, sq, cmp2 or authorized.",
                      ),
                    from: z.unknown().describe("The value on the case now."),
                    to: z.unknown().describe("The new value."),
                  })
                  .strict(),
              )
              .optional()
              .describe(
                'Each changed item. Needed with "changes", empty with "agrees".',
              ),
            reason: z
              .string()
              .optional()
              .describe('Why, 5 to 2000 characters. Needed with "changes".'),
            version: z
              .number()
              .int()
              .optional()
              .describe(
                'The case version the reviewer read. Needed with "changes".',
              ),
          })
          .strict(),
        response: {
          200: z.object({ id: z.string(), caseVersion: z.number().int() }),
        },
      },
    },
    async (req) =>
      reviews.record(
        await principalOf(req),
        (req.params as { id: string }).id,
        req.body,
      ),
  );
  app.get(
    "/api/reports/second-party-reviews",
    {
      schema: {
        operationId: "reports.secondPartyReviews",
        summary:
          "Report cases chosen for second-party review, reviews done, changes, and the error split against all cases",
        querystring: z.object({
          from: z.string().describe("First day, year-month-day."),
          to: z.string().describe("Last day, year-month-day."),
        }),
        response: {
          200: z.object({
            from: z.string(),
            to: z.string(),
            enabled: z.boolean(),
            coverage: z.enum(["all", "percent"]),
            percent: z.number().int().nullable(),
            cases: z
              .number()
              .int()
              .describe("Cases whose draw was made in the period."),
            selected: z.number().int(),
            selectedNotYetReviewed: z.number().int(),
            reviewsDone: z.number().int(),
            reviewsThatChangedAFinding: z.number().int(),
            errorSplit: z.object({
              allCases: Split,
              secondPartyReviewed: Split,
            }),
            limit: z.string(),
          }),
        },
      },
    },
    async (req) => {
      const q = req.query as { from: string; to: string };
      return reviews.report(await principalOf(req), q.from, q.to);
    },
  );
}
