// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for sampling: sample frames, the drawn sample list, sampling plans, and the weighted payment error rate.
 * @module routes/sample
 * @remarks
 * Data handled: Sample lists carry case numbers and months drawn from the state's caseload (list upload up to about 4 MB), passed to `SampleService`. Nothing is sealed or redacted here.
 * Access: enforced in `SampleService` (sample:manage), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import { FORMULAS, type SampleService } from "../domain/sample_service.js";

const FY = z.object({
  fy: z.coerce.number().int().min(2000).max(2100),
  caseType: z.enum(["Active", "Negative"]).optional(),
});

const MonthlyPct = z.number().nullable();

/** The reply shapes below match `SampleService`; the serializer checks each reply against them. */
const FrameSet = z.object({ ok: z.literal(true) });
const ListLoaded = z.object({
  added: z.number().int(),
  skipped: z.number().int(),
});
const PlanSet = z.object({
  requiredAnnual: z.number().int(),
  monthlyTarget: z.number().int(),
  ruleId: z.string(),
  ruleTier: z.number(),
});
const PlanRead = z.object({
  fiscalYear: z.number().int(),
  caseType: z.enum(["Active", "Negative"]),
  plan: z
    .object({
      avgMonthlyCaseload: z.number().int(),
      formula: z.enum(FORMULAS),
      requiredAnnual: z.number().int(),
      monthlyTarget: z.number().int(),
      ruleId: z.string(),
      ruleTier: z.number(),
      reliabilityStatement: z.boolean(),
      fnaApprovalRef: z
        .string()
        .nullable()
        .describe(
          "Reference of the FNA approval letter for an alternative design (7 CFR 275.11(b)(4)); null for the standard and reduced formulas.",
        ),
    })
    .nullable(),
  months: z.array(
    z.object({
      month: z.string(),
      universe: z.number().nullable(),
      listed: z.number().int(),
      received: z.number().int(),
    }),
  ),
  growth: z
    .object({
      actualAvg: z.number(),
      pctOverEstimate: z.number(),
      largerSampleRequired: z.boolean(),
      requiredAtActual: z.number().nullable(),
    })
    .nullable(),
  drawnToDate: z
    .number()
    .int()
    .describe(
      "Rows on the sample list for this fiscal year and case type so far.",
    ),
  undersampledBy: z
    .number()
    .int()
    .describe(
      "Whole cases the list is short of the plan's share for October through the latest month with a list; 0 when it is not short or there is no plan.",
    ),
  undersampleNotice: z
    .string()
    .nullable()
    .describe(
      "Says how many cases to add before the fiscal year ends (7 CFR 275.11(c)(2)) when the shortfall is more than the agency's sampling.undersampleLimitPct percent of that share; null otherwise.",
    ),
  reviewsInThisYear: z
    .number()
    .int()
    .describe(
      "QC reviews of this case type with a sample month in this fiscal year.",
    ),
  notOnSampleList: z
    .number()
    .int()
    .describe(
      "Of those reviews, the ones whose review number is not on the loaded sample list, so they are not counted as drawn.",
    ),
  offListNotice: z
    .string()
    .nullable()
    .describe(
      "Says how many of the year's reviews are not on the sample list and to load the list for those months; null when every review is on it.",
    ),
});
const Published = z.object({
  pct: z.number(),
  overPct: z.number().nullable(),
  underPct: z.number().nullable(),
  citation: z.string(),
  tier: z.number(),
});
const CostShareTier = z
  .union([
    z.object({
      inForce: z.literal(true),
      sharePct: z.number(),
      tier: z.string(),
    }),
    z.object({ inForce: z.literal(false), code: z.string() }),
  ])
  .nullable();
const PaymentErrorRate = z.object({
  fiscalYear: z.number().int(),
  method: z.string(),
  jurisdiction: z.string().nullable(),
  computed: z.object({
    overRate: MonthlyPct,
    underRate: MonthlyPct,
    rate: MonthlyPct,
    months: z.array(
      z.object({
        month: z.string(),
        completed: z.number().int(),
        universe: z.number().nullable(),
        weight: z.number().nullable(),
      }),
    ),
    missingFrames: z.array(z.string()),
    completed: z.number().int(),
    overPct: MonthlyPct,
    underPct: MonthlyPct,
    ratePct: MonthlyPct,
    unratedReviews: z.number().int(),
  }),
  published: z.object({
    state: Published.nullable(),
    national: Published.nullable(),
    stateRankLowToHigh: z
      .object({ position: z.number().int(), of: z.number().int() })
      .nullable(),
  }),
  comparison: z.object({
    computedMinusPublishedPoints: MonthlyPct,
    computedMinusNationalPoints: MonthlyPct,
    publishedToNationalPct: MonthlyPct,
  }),
  costShare: z.object({
    computed: CostShareTier,
    published: CostShareTier,
    rateYearMapping: z.string(),
  }),
});

/** The query strings as the contract lists them. Every field is optional here on purpose: the strict check (`FY`) runs in the handler after sign-in, so a caller who is not signed in gets "sign in required" and not a 400. */
const FyOnlyQuery = z.object({
  fy: z
    .string()
    .optional()
    .describe(
      "Fiscal year from 2000 to 2100. Required; checked after sign-in.",
    ),
});
const PlanQuery = FyOnlyQuery.extend({
  caseType: z
    .enum(["Active", "Negative"])
    .optional()
    .describe("Defaults to Active."),
});

/** Sampling: frames, plans, the drawn list, and the weighted payment error rate. Bodies are checked inside `SampleService`, after sign-in, so a caller who is not signed in gets "sign in required" and not a 400. */
export function registerSampleRoutes(
  app: FastifyInstance,
  d: {
    svc: SampleService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.put(
    "/api/sample/frames",
    {
      schema: {
        operationId: "sample.frameSet",
        summary: "Set the size of the monthly sampling frame",
        response: { 200: FrameSet },
      },
    },
    async (req) => {
      await d.svc.setFrame(await d.principalOf(req), req.body);
      return { ok: true as const };
    },
  );
  app.post(
    "/api/sample/list",
    {
      bodyLimit: 4_000_000,
      schema: {
        operationId: "sample.listLoad",
        summary: "Load the drawn sample list for a month",
        response: { 200: ListLoaded },
      },
    },
    async (req) => d.svc.loadList(await d.principalOf(req), req.body),
  );
  app.put(
    "/api/sample/plan",
    {
      schema: {
        operationId: "sample.planSet",
        summary: "Set the annual sampling plan",
        response: { 200: PlanSet },
      },
    },
    async (req) => d.svc.setPlan(await d.principalOf(req), req.body),
  );
  app.get(
    "/api/sample/plan",
    {
      schema: {
        operationId: "sample.planRead",
        summary: "Read the sampling plan with what has happened against it",
        querystring: PlanQuery,
        response: { 200: PlanRead },
      },
    },
    async (req) => {
      const q = FY.parse(req.query);
      return d.svc.plan(await d.principalOf(req), q.fy, q.caseType);
    },
  );
  app.get(
    "/api/payment-error-rate",
    {
      schema: {
        operationId: "sample.paymentErrorRate",
        summary:
          "Read the weighted payment error rate beside the published rates",
        querystring: FyOnlyQuery,
        response: { 200: PaymentErrorRate },
      },
    },
    async (req) =>
      d.svc.paymentErrorRate(await d.principalOf(req), FY.parse(req.query).fy),
  );
}
