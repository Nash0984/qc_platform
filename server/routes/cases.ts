// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Case routes: load cases (one or a batch), read, assign, edit (including the disposition: FNS-380-1 item 7 for an active case, FNS-245 item N for a negative case, and the FNS-380-1 household schedule of an active case), move through stages, clear, reopen a cleared case, add contacts, preview the record and letters, the board and its live stream, and the human-review queue.
 * @module routes/cases
 * @remarks
 * Data handled: Case data including household income amounts, client contact details including the mailing address, and findings; every route passes through the case service, which decides who sees what. Batch load takes up to 5,000 records at a time.
 * Access: case permissions are checked in the case service; these routes need a signed-in session or a valid service key.
 */
import type { Hub } from "./hub.js";
import { z } from "zod";
import { RuleSet, RuleError, loadRuleRecords } from "../rules/index.js";
import { eligibilitySchema } from "../domain/eligibility.js";
import { programRuleFactsSchema } from "../domain/case_eligibility.js";
import { utilityStandard } from "../domain/utility.js";
import { rulesInForceOnForSampleMonth } from "../domain/calc.js";
import { DISP_WORDS, NEGATIVE_DISP_WORDS } from "../domain/codes.js";
import { ExclusionSchema } from "../domain/findings.js";
import { Fns245ReportSchema } from "../domain/fns245_reporting.js";
import {
  NOT_COMPLETE_REASONS,
  SAVE_EXCLUSION_QUESTIONS,
} from "../domain/negative_review.js";

export function registerCaseRoutes(h: Hub): void {
  const { app, d, svc, principalOf } = h;
  /** Whole cents. */
  const cents = z.number().int().min(0);
  // ---------- cases ----------
  const parseIntake = (body: unknown) => {
    const Inp = z.object({
      hh: z.number().int().min(1).max(30),
      ed: z.boolean(),
      cat: z.boolean(),
      earned: cents,
      unearned: cents,
      medical: cents,
      depcare: cents,
      child: cents,
      rent: cents,
      util: cents,
      homeless: z.boolean(),
      homelessActual: z.boolean().optional(),
      initial: z.boolean().optional(),
      applicationDay: z.number().int().min(1).max(31).optional(),
      elig: eligibilitySchema.optional(),
    });
    return z
      .object({
        reviewNo: z.string(),
        caseNumber: z.string().min(1).max(10),
        type: z.enum(["Active", "Negative"]),
        sampleMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
        office: z
          .string()
          .trim()
          .min(1)
          .max(60)
          .regex(/^[\w .,'()-]+$/),
        localAgencyCode: z
          .string()
          .regex(/^\d{3}$/, "The local agency code is three digits")
          .nullish(),
        ewRef: z.string().max(60).nullish(),
        face: z.object({
          head: z.string(),
          hh: z.number(),
          program: z.string(),
          participation: z.string(),
          address: z.string().optional(),
          ebtLastUsed: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
          decisionFrozen: z.boolean().optional(),
          frozenNote: z.string().max(200).optional(),
        }),
        ew: Inp,
        authorized: z
          .object({ cents, restoredCents: cents.optional() })
          .strict()
          .optional(),
      })
      .parse(body);
  };
  app.post(
    "/api/intake",
    { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } },
    async (req) => {
      const p = await principalOf(req);
      const b = parseIntake(req.body);
      return { id: await svc.intake(p, b) };
    },
  );
  app.post(
    "/api/intake/batch",
    { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
    async (req) => {
      const p = await principalOf(req);
      const rows = z
        .object({ records: z.array(z.any()).min(1).max(5000) })
        .parse(req.body).records;
      const created: string[] = [],
        rejected: { index: number; reason: string }[] = [];
      for (let k = 0; k < rows.length; k++) {
        try {
          created.push(await svc.intake(p, parseIntake(rows[k])));
        } catch (e) {
          const err = e as
            { status?: number; code?: string; message?: unknown } | undefined;
          if (err?.status === 403) throw e;
          rejected.push({
            index: k,
            reason:
              err?.code === "duplicate"
                ? "already loaded"
                : String(err?.message ?? "invalid").slice(0, 200),
          });
        }
      }
      return { created: created.length, rejected };
    },
  );
  app.get("/api/findings/mine", async (req) =>
    svc.staffFindings(await principalOf(req)),
  );
  app.get("/api/cases", async (req) => svc.list(await principalOf(req)));
  app.get("/api/cases/:id", async (req) =>
    svc.get(await principalOf(req), (req.params as { id: string }).id, {
      review: true,
    }),
  );
  app.get("/api/cases/:id/eligibility-replay", async (req) =>
    svc.eligibilityRecords(
      await principalOf(req),
      (req.params as { id: string }).id,
    ),
  );
  app.get("/api/cases/:id/eligibility-replay/:exchangeId", async (req) => {
    const p = await principalOf(req);
    const { id, exchangeId } = z
      .object({ id: z.string().max(80), exchangeId: z.uuid() })
      .parse(req.params);
    return svc.eligibilityReplay(p, id, exchangeId);
  });
  app.post("/api/cases/:id/eligibility-verification", async (req) => {
    const p = await principalOf(req);
    const body = z
      .object({
        version: z.number().int().nonnegative(),
        evidenceReference: z.string().trim().min(5).max(500),
      })
      .strict()
      .parse(req.body);
    await svc.verifyEligibilityInputs(
      p,
      (req.params as { id: string }).id,
      body.version,
      body.evidenceReference,
    );
    return { ok: true };
  });
  // The State's utility standard for this case's QC finding, from the rules, next to the amount the reviewer entered. A difference is a flag: the household may use actual costs.
  app.get("/api/cases/:id/utility-check", async (req) => {
    const c = await svc.get(
      await principalOf(req),
      (req.params as { id: string }).id,
      { review: true },
    );
    const sq = c.data.sq;
    const state = d.cfg.brand.jurisdictionId;
    if (!state)
      return { status: "no_state", reason: "The State is not configured" };
    if (!sq.uf)
      return {
        status: "facts_missing",
        reason: "Record the utility facts first",
      };
    const rulesInForceOn = rulesInForceOnForSampleMonth(c.summary.sampleMonth);
    try {
      const r = utilityStandard(
        { hh: sq.hh, ed: sq.ed, ...sq.uf },
        {
          rules: new RuleSet(await loadRuleRecords(d.db)),
          scope: { rulesInForceOn, jurisdiction: state },
        },
      );
      return {
        ...r,
        rulesInForceOn,
        entered: sq.util,
        relation:
          r.amount === null
            ? "unknown"
            : r.amount === sq.util
              ? "equals"
              : "differs",
      };
    } catch (e) {
      if (e instanceof RuleError) return { status: "error", reason: e.message };
      throw e;
    }
  });
  app.post("/api/cases/:id/assign", async (req) => {
    const b = z
      .object({ reviewerId: z.string(), reason: z.string().optional() })
      .parse(req.body);
    await svc.assign(
      await principalOf(req),
      (req.params as { id: string }).id,
      b.reviewerId,
      b.reason,
    );
    return { ok: true };
  });
  app.patch(
    "/api/cases/:id",
    {
      schema: {
        operationId: "cases.update",
        summary:
          "Save the reviewer's work on a case, including its disposition",
        params: z.object({ id: z.string() }),
        // Every field is optional here so a caller who is not signed in gets "sign in required"; the case service checks each field after sign-in.
        body: z
          .object({
            version: z
              .number()
              .int()
              .nonnegative()
              .optional()
              .describe("The case version the change was made on. Required."),
            patch: z
              .object({
                ruleFacts: programRuleFactsSchema
                  .optional()
                  .describe(
                    "Explicit named facts and source units for program-scoped QC rule checks.",
                  ),
                disposition: z
                  .string()
                  .optional()
                  .describe(
                    `Disposition of the review. Active case, FNS-380-1 item 7 (7 CFR 275.12(g)): ${DISP_WORDS}. Negative case, FNS-245 item N (7 CFR 275.13(e)): ${NEGATIVE_DISP_WORDS}.`,
                  ),
                findings: z
                  .array(
                    z
                      .object({ exclusion: ExclusionSchema.optional() })
                      .catchall(z.unknown()),
                  )
                  .optional()
                  .describe(
                    "The findings of an active case (FNS-380-1 Section 2). Only the exclusion is described here; the case service checks every other field.",
                  ),
                fns245: Fns245ReportSchema.optional().describe(
                  "Current FNS-245 reporting answers for a negative case. Partial answers can be saved; review progression and clearance require all applicable answers.",
                ),
                schedule: z
                  .record(z.string(), z.unknown())
                  .optional()
                  .describe(
                    "The FNS-380-1 household schedule of an active case: item 11 and sections 3 to 5, saved as a whole. The case service checks each item code and rule, and refuses a wrong entry with a message that names the item. Sections 4 and 5 are refused when item 8 is 4 or 5. The code lists are in the reference data under SCHEDULE.",
                  ),
                negativeReview: z
                  .object({
                    saveExclusion: z
                      .record(z.string(), z.boolean())
                      .optional()
                      .describe(
                        `7 CFR 275.13(c)(2): the SAVE facts, yes or no each, by fact: ${Object.keys(SAVE_EXCLUSION_QUESTIONS).join(", ")}.`,
                      ),
                    notCompleteReason: z
                      .string()
                      .optional()
                      .describe(
                        `7 CFR 275.13(e)(1): why a review coded FNS-245 item N code 3 is not complete. One of: ${Object.keys(NOT_COMPLETE_REASONS).join(", ")}.`,
                      ),
                  })
                  .catchall(z.unknown())
                  .optional()
                  .describe(
                    "The FNS-245 findings of a negative case. The case service checks each item code.",
                  ),
              })
              .catchall(z.unknown())
              .optional()
              .describe(
                "The fields to save. Required. Unknown fields and wrong values are refused with a message that names them.",
              ),
            localAgencyCode: z
              .string()
              .regex(/^\d{3}$/)
              .optional()
              .describe(
                "The three-digit local agency code of the case (FNS-380 item 380.A.LAC), as the State gives it. Sent alone, it changes only this code.",
              ),
          })
          .optional(),
        response: {
          200: z.object({
            ok: z.literal(true),
            version: z
              .number()
              .int()
              .describe(
                "The case version after this change. Send it with the next change.",
              ),
          }),
        },
      },
    },
    async (req) => {
      const b = z
        .object({
          version: z.number().int().nonnegative(),
          patch: z.record(z.string(), z.any()).optional(),
          localAgencyCode: z
            .string()
            .regex(/^\d{3}$/)
            .optional(),
        })
        .parse(req.body);
      if (b.localAgencyCode !== undefined && !b.patch) {
        await svc.setLocalAgencyCode(
          await principalOf(req),
          (req.params as { id: string }).id,
          b.localAgencyCode,
        );
        return { ok: true as const, version: b.version };
      }
      const version = await svc.update(
        await principalOf(req),
        (req.params as { id: string }).id,
        b.patch ?? {},
        b.version,
      );
      return { ok: true as const, version };
    },
  );
  app.get("/api/board", async (req) => svc.board(await principalOf(req)));
  app.get("/api/board/stream", async (req, reply) => {
    const p = await principalOf(req);
    await h.openStream(req, reply, (send) => svc.subscribe(p, send));
  });
  app.get("/api/cases/:id/events", async (req) =>
    svc.events(await principalOf(req), (req.params as { id: string }).id),
  );
  app.post("/api/cases/:id/move-stage", async (req) => {
    const b = z
      .object({
        toStage: z.number().int(),
        reason: z.string(),
        version: z.number().int().nonnegative(),
      })
      .parse(req.body);
    await svc.moveStage(
      await principalOf(req),
      (req.params as { id: string }).id,
      b.toStage,
      b.reason,
      b.version,
    );
    return { ok: true };
  });
  app.post("/api/cases/:id/advance", async (req) => {
    const b = z
      .object({ version: z.number().int().nonnegative() })
      .parse(req.body);
    await svc.advance(
      await principalOf(req),
      (req.params as { id: string }).id,
      b.version,
    );
    return { ok: true };
  });
  const clearanceBody = z.object({
    decision: z.enum(["cleared", "returned"]),
    comment: z.string().optional(),
    eligibilityExchangeId: z
      .uuid()
      .optional()
      .describe(
        "Saved eligibility advisory exchange reviewed by the supervisor.",
      ),
    eligibilityReviewedVersion: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe(
        "Case version displayed when reviewing the calculation. Required when linking it.",
      ),
    amendments: z
      .array(
        z.object({
          field: z.string(),
          from: z.any(),
          to: z.any(),
          reason: z.string(),
        }),
      )
      .optional(),
  });
  app.post(
    "/api/cases/:id/clearance",
    {
      schema: {
        operationId: "cases.clearance",
        summary:
          "Clear a case in supervisory review, or return it to the reviewer",
        params: z.object({ id: z.string() }),
        // Every field is optional here so a caller who is not signed in gets "sign in required"; the route checks the body after sign-in.
        body: clearanceBody.partial().optional(),
        response: {
          200: z.object({ ok: z.literal(true) }),
          409: z
            .object({
              error: z
                .string()
                .describe(
                  "exclusion_not_met: a recorded variance exclusion does not meet its test (7 CFR 275.12(d)(2)), so the case goes back to the reviewer. conflict: someone else changed or decided the case first. wrong_stage: the case is not in supervisory review.",
                ),
              message: z.string(),
              detail: z
                .array(z.object({ ok: z.boolean(), text: z.string() }))
                .optional()
                .describe(
                  "With exclusion_not_met: each check that failed, in plain words.",
                ),
            })
            .describe("The case cannot be decided as it is."),
        },
      },
    },
    async (req) => {
      const b = clearanceBody.parse(req.body);
      await svc.clearance(
        await principalOf(req),
        (req.params as { id: string }).id,
        b,
      );
      return { ok: true as const };
    },
  );
  app.post(
    "/api/cases/:id/reopen",
    {
      schema: {
        operationId: "cases.reopen",
        summary:
          "Reopen a cleared case that is not yet sent to the Federal office and send it back to supervisory review",
        params: z.object({ id: z.string() }),
        // The reason is optional here so a caller who is not signed in gets "sign in required"; the case service refuses a missing reason after sign-in.
        body: z
          .object({
            reason: z
              .string()
              .max(2000)
              .optional()
              .describe(
                "Why the case is reopened, at least 5 characters. Required.",
              ),
          })
          .optional(),
        response: {
          200: z.object({
            ok: z.literal(true),
            stage: z
              .string()
              .describe("The stage the case is in now: supervisory review."),
            withdrawn: z
              .array(z.string())
              .describe(
                "Draft upload files that held the case and were withdrawn. Draft a new one after the case is cleared again.",
              ),
          }),
        },
      },
    },
    async (req) => {
      const b = z
        .object({ reason: z.string().max(2000).optional() })
        .optional()
        .parse(req.body);
      const r = await svc.reopen(
        await principalOf(req),
        (req.params as { id: string }).id,
        b?.reason,
      );
      return { ok: true as const, ...r };
    },
  );

  app.post("/api/cases/:id/contacts", async (req) => {
    const b = z
      .object({
        kind: z.string(),
        outcome: z.string(),
        source: z.string().max(200).optional(),
        infoDate: z.string().max(10).optional(),
      })
      .parse(req.body);
    return {
      id: await svc.addContact(
        await principalOf(req),
        (req.params as { id: string }).id,
        b.kind,
        b.outcome,
        { source: b.source, infoDate: b.infoDate },
      ),
    };
  });
  app.get("/api/cases/:id/proof", async (req) =>
    svc.proof(
      await principalOf(req),
      (req.params as { id: string }).id,
      (req.query as { side?: string }).side === "state" ? "state" : "reviewer",
    ),
  );
  app.get("/api/cases/:id/record", async (req) =>
    svc.recordPreview(
      await principalOf(req),
      (req.params as { id: string }).id,
    ),
  );
  app.get("/api/cases/:id/letters/:task", async (req) =>
    svc.draftLetter(
      await principalOf(req),
      (req.params as { id: string }).id,
      (req.params as { task: string }).task,
    ),
  );

  // ---------- human-in-the-loop queue ----------
  app.get("/api/hitl", async (req) => svc.hitlQueue(await principalOf(req)));
  app.post("/api/hitl/:id/decide", async (req) => {
    const b = z
      .object({
        accept: z.boolean(),
        reason: z.string().trim().max(4000).default(""),
      })
      .parse(req.body);
    await svc.decideSuggestion(
      await principalOf(req),
      (req.params as { id: string }).id,
      b.accept,
      b.reason,
    );
    return { ok: true };
  });
}
