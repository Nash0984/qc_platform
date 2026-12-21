// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Code lists (FNS-380-1, including its household schedule items, and FNS-245), the 7 CFR 275.12(d)(2) variance exclusions with their questions, the item M(b) codes with "00" (not applicable), the 7 CFR 275.13(c)(2) SAVE questions and the 7 CFR 275.13(e)(1) reasons a negative review is not complete, the plain "how it works" summary of roles (with whether each is privileged, accountManagement.privilegedRoles), and the human-review gates.
 * @module routes/reference
 * @remarks
 * Data handled: Settings and code lists only; no case or personal data.
 * Access: a signed-in session; no extra permission.
 */
import { z } from "zod";
import { currentPasswordMinimum } from "../auth/password_minimum.js";
import { type Hub } from "./hub.js";
import { todayYmd } from "../domain/deadlines.js";
import { CITES } from "../domain/citations.js";
import {
  CAUSE,
  DISC,
  DISP,
  NEGATIVE_DISP,
  FNS245,
  ELEMS,
  ELNAME,
  ELNAT,
  FIND,
  NAT,
  OCC,
  SCHEDULE_LIMITS,
  SCHEDULE_LISTS,
  SCHEDULE_VALUES,
} from "../domain/codes.js";
import {
  NOT_COMPLETE_REASONS,
  OTHER_REASON_CODES,
  SAVE_EXCLUSION_QUESTIONS,
} from "../domain/negative_review.js";

export function registerReferenceRoutes(h: Hub): void {
  const { app, d, qc, need } = h;
  // ---------- reference data ----------
  const question = z.object({
    fact: z.string().describe("The fact of the rule record this answers."),
    label: z.string().describe("The question, in plain words."),
    kind: z
      .enum(["yes_no", "date", "text"])
      .describe("Yes or no, a date as year-month-day, or text."),
    options: z
      .array(z.string())
      .optional()
      .describe(
        "For the question that names a rule change: the changes the agency setting lists for an early start (7 CFR 275.12(d)(2)(vii)(A)).",
      ),
  });
  app.get(
    "/api/reference",
    {
      schema: {
        operationId: "reference.read",
        summary:
          "Read the code lists, the variance exclusions and the negative case questions the case pages use",
        response: {
          // Only the parts below are described here; the code lists pass through as they are.
          200: z
            .object({
              EXCLUSIONS: z
                .array(
                  z.object({
                    rule: z
                      .string()
                      .describe("The rule record that holds the test."),
                    label: z
                      .string()
                      .describe("The plain name of the exclusion."),
                    title: z.string().describe("The rule record's title."),
                    citation: z
                      .string()
                      .describe("Where the regulation says it."),
                    questions: z.array(question),
                  }),
                )
                .describe(
                  "The 7 CFR 275.12(d)(2) variance exclusions a finding may record. An exclusion whose rule record is not in force today is left out.",
                ),
              SAVE_EXCLUSION: z
                .record(z.string(), z.string())
                .describe(
                  "The 7 CFR 275.13(c)(2) SAVE questions for a negative case, by fact.",
                ),
              NOT_COMPLETE_REASONS: z
                .record(z.string(), z.string())
                .describe(
                  "The two reasons 7 CFR 275.13(e)(1) allows for a negative review that is not complete, by code.",
                ),
              SCHEDULE: z
                .object({
                  lists: z
                    .record(z.string(), z.record(z.string(), z.string()))
                    .describe(
                      "The FNS-380-1 code lists of the household schedule (items 11 and 21 to 60), by list name, then code.",
                    ),
                  limits: z
                    .record(z.string(), z.number())
                    .describe(
                      "The most household members section 4 takes, the most people section 5 takes, and the most income sources each has.",
                    ),
                  values: z
                    .record(z.string(), z.number())
                    .describe(
                      "The form values the schedule uses: months for a household not certified, the oldest age, and the resource codes for an amount over $99,998 and an unknown amount.",
                    ),
                })
                .describe(
                  "The FNS-380-1 household schedule: items 11 and 20 to 67.",
                ),
            })
            .loose(),
        },
      },
    },
    async () => ({
      ELEMS,
      ELNAME,
      ELNAT,
      NAT,
      CAUSE,
      DISC,
      OCC,
      FIND,
      DISP,
      NEGATIVE_DISP,
      // Item M(b) takes "00" as well as the item K reason codes.
      FNS245: { ...FNS245, otherReason: OTHER_REASON_CODES },
      stages: d.cfg.workflow.stages,
      dispositionDays: qc.dispositionDays(
        todayYmd(d.cfg.accountManagement.workHours.timeZone).slice(0, 7),
      ),
      dueSoonDays: d.cfg.workflow.dueSoonDays,
      processingDays: qc.processingDays(
        todayYmd(d.cfg.accountManagement.workHours.timeZone),
      ),
      figures: qc.figureCounts(
        todayYmd(d.cfg.accountManagement.workHours.timeZone),
      ),
      cites: CITES,
      EXCLUSIONS: qc.exclusionList(
        todayYmd(d.cfg.accountManagement.workHours.timeZone),
        d.cfg.qcVarianceExclusion.earlyImplementation,
      ),
      SAVE_EXCLUSION: SAVE_EXCLUSION_QUESTIONS,
      NOT_COMPLETE_REASONS,
      SCHEDULE: {
        lists: SCHEDULE_LISTS,
        limits: SCHEDULE_LIMITS,
        values: SCHEDULE_VALUES,
      },
    }),
  );

  app.get("/api/how-it-works", async (req) => {
    need(req);
    return {
      vocabulary: d.cfg.vocabulary,
      roles: Object.fromEntries(
        Object.entries(d.cfg.roles).map(([k, r]) => [
          k,
          {
            kind: r.kind,
            label: d.cfg.vocabulary[k] ?? k,
            permissions: r.permissions,
            duties: r.duties,
            postTransmissionOnly: !!r.postTransmissionOnly,
            readOnly: !!r.readOnly,
            // A privileged role given by hand waits for the role of gate HG-14, so the accounts page says so before it is sent.
            privileged: d.cfg.accountManagement.privilegedRoles.includes(k),
          },
        ]),
      ),
      gates: d.cfg.humanGates,
      sod: d.cfg.separationOfDuties,
      exclusions: d.cfg.roleExclusions,
      auth: {
        mfa: d.cfg.auth.mfa,
        session: d.cfg.auth.session,
        lockout: d.cfg.auth.lockout,
        passwordMin: await currentPasswordMinimum(
          d.db,
          d.cfg.agencyId,
          d.cfg.auth.password.minLength,
        ),
      },
      workflow: d.cfg.workflow,
      params: qc.parametersInForce(
        todayYmd(d.cfg.accountManagement.workHours.timeZone),
      ),
    };
  });
  app.get("/api/gates", async () => ({
    gates: d.cfg.humanGates,
    sod: d.cfg.separationOfDuties,
  }));
}
