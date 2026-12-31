// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the Recheck flagged cases list: sampled-case runs, supervisor decisions, governed settings and evidence, monthly model monitoring, and authorized pilot-impact studies.
 * @module routes/second_look
 * @see docs/SECOND_LOOK_DESIGN.md (slice 8); HG-10
 * @remarks
 * Data handled: case numbers and decisions on the work list; impact-study designs, opaque keys, QC labels, assignment records, operational measures, hashes, and aggregate results. Impact rows are used for one request and are not stored.
 * Access: enforced by each domain service with `second_look:run`, `second_look:work`, `second_look:read`, `second_look:configure`, and gate HG-10. Impact studies require separate authorization, assignment verification, blinded QC attestation, and analysis roles.
 */
import type { ModelMonitoringService } from "../domain/model_monitoring.js";
import type { PilotImpactService } from "../domain/pilot_impact.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { SecondLookService } from "../domain/second_look_service.js";
import type { SecondLookSettingsService } from "../domain/second_look_settings.js";
import type { SecondLookTrainingService } from "../domain/second_look_training.js";
import {
  deliveredListNames,
  SECOND_LOOK_DIR,
} from "../domain/second_look_rules.js";

/** Largest evidence upload: labelled cases carry 19 features each. */
const EVIDENCE_BODY_LIMIT = 64 * 1024 * 1024;
/** A single local-only impact dataset is validated in memory; case rows are never stored. */
const IMPACT_BODY_LIMIT = 64 * 1024 * 1024;
const trainingRequestSchema = z
  .object({
    fromMonth: z.string().optional(),
    toMonth: z.string().optional(),
    includePublicReference: z.boolean().optional(),
  })
  .strict();
const elementScope = z
  .string()
  .refine((code) => isElementCode(code), "Unknown FNS 380-1 element code")
  .nullable()
  .optional();
const proposalSchema = z
  .object({
    enabled: z.boolean(),
    listFile: z.string().min(1).max(120),
    roles: z.enum(["core", "core,buffer"]).optional(),
    reason: z.string().trim().min(10).max(4000),
    evidenceId: z.string().min(1).max(100).optional(),
    elementCode: elementScope,
  })
  .strict();
const decisionSchema = z
  .object({ approve: z.boolean(), note: z.string().trim().min(10).max(4000) })
  .strict();
const impactDecisionSchema = z
  .object({
    approve: z.boolean(),
    authorizationReference: z.string().trim().min(3).max(160).optional(),
    note: z.string().trim().min(10).max(4000),
  })
  .strict();
import { isElementCode } from "../domain/second_look_elements.js";
import { elementCodeOf } from "../domain/second_look_settings.js";

export function registerSecondLookRoutes(
  app: FastifyInstance,
  d: {
    svc: SecondLookService;
    readCase: (p: Principal, id: string) => Promise<unknown>;
    settings: SecondLookSettingsService;
    training: SecondLookTrainingService;
    monitoring: ModelMonitoringService;
    impact: PilotImpactService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
    listDir?: string;
  },
): void {
  const p = (req: FastifyRequest, k = "id") =>
    (req.params as Record<string, string>)[k];
  const body = (req: FastifyRequest) =>
    (req.body ?? {}) as Record<string, unknown>;

  app.get("/api/second-look/runs", async (req) =>
    d.svc.runs(await d.principalOf(req)),
  );
  app.post("/api/second-look/runs", async (req) =>
    d.svc.runAs(await d.principalOf(req), String(body(req).sampleMonth ?? "")),
  );
  app.get("/api/second-look/runs/:id/report", async (req) =>
    d.svc.runReport(await d.principalOf(req), p(req)),
  );
  app.get("/api/second-look/runs/:id/work", async (req) =>
    d.svc.workList(await d.principalOf(req), p(req)),
  );
  app.post("/api/second-look/runs/:id/work/:pid/decision", async (req) =>
    d.svc.recordDisposition(
      await d.principalOf(req),
      p(req),
      p(req, "pid"),
      body(req).disposition as Parameters<typeof d.svc.recordDisposition>[3],
      body(req).reason as string | undefined,
    ),
  );
  app.post("/api/second-look/runs/:id/work/:pid/assign", async (req) =>
    d.svc.assign(
      await d.principalOf(req),
      p(req),
      p(req, "pid"),
      String(body(req).assigneeId ?? ""),
    ),
  );

  app.get("/api/second-look/reviewers", async (req) =>
    d.svc.myReviewers(await d.principalOf(req)),
  );
  // The look the screen took at one case. Only people who may see why cases are listed (second_look:read) and may read the case; never the reviewer who is deciding it, who must not see the flag first.
  app.get("/api/second-look/cases/:id", async (req) => {
    const pr = await d.principalOf(req);
    await d.readCase(pr, p(req));
    const rows = await d.svc.historyAs(pr, p(req));
    return rows.map(({ features: _f, needs: _n, ...r }) => r);
  });

  app.get("/api/second-look/lists", async (req) => {
    await d.principalOf(req);
    const dir = d.listDir ?? SECOND_LOOK_DIR;
    const lists = deliveredListNames(dir);
    return {
      lists,
      elementScopes: Object.fromEntries(
        lists.map((file) => [file, elementCodeOf(dir, file)]),
      ),
    };
  });
  app.get("/api/second-look/settings", async (req) =>
    d.settings.list(await d.principalOf(req)),
  );
  app.post("/api/second-look/settings/changes", async (req) =>
    d.settings.propose(
      await d.principalOf(req),
      proposalSchema.parse(body(req)),
    ),
  );
  app.post("/api/second-look/settings/changes/:id/decision", async (req) =>
    d.settings.decide(
      await d.principalOf(req),
      p(req),
      decisionSchema.parse(body(req)),
    ),
  );
  app.post("/api/second-look/settings/emergency-off", async (req) => {
    const b = z
      .object({
        reason: z.string().trim().min(10).max(4000),
        elementCode: elementScope,
      })
      .strict()
      .parse(body(req));
    return d.settings.emergencyOff(
      await d.principalOf(req),
      b.reason,
      b.elementCode ?? null,
    );
  });
  app.post("/api/second-look/settings/changes/:id/withdraw", async (req) => {
    await d.settings.withdraw(await d.principalOf(req), p(req));
    return { ok: true };
  });

  app.get("/api/second-look/monitoring", async (req) =>
    d.monitoring.view(await d.principalOf(req)),
  );
  app.post("/api/second-look/monitoring/check", async (req) =>
    d.monitoring.check(await d.principalOf(req)),
  );

  app.get("/api/second-look/pilot-impact/studies", async (req) =>
    d.impact.list(await d.principalOf(req)),
  );
  app.post("/api/second-look/pilot-impact/studies", async (req) =>
    d.impact.create(await d.principalOf(req), body(req)),
  );
  app.post("/api/second-look/pilot-impact/studies/:id/submit", async (req) =>
    d.impact.submit(await d.principalOf(req), p(req)),
  );
  app.post("/api/second-look/pilot-impact/studies/:id/decision", async (req) =>
    d.impact.decide(
      await d.principalOf(req),
      p(req),
      impactDecisionSchema.parse(body(req)),
    ),
  );
  app.post(
    "/api/second-look/pilot-impact/studies/:id/attest",
    { bodyLimit: IMPACT_BODY_LIMIT },
    async (req) => {
      const b = z
        .object({
          sourceReference: z.string().trim().min(3).max(160),
          blindedClosedQc: z.literal(true),
          records: z.array(z.unknown()).min(1).max(100_000),
        })
        .strict()
        .parse(body(req));
      return d.impact.attest(await d.principalOf(req), p(req), b);
    },
  );
  app.post(
    "/api/second-look/pilot-impact/studies/:id/attest-allocation",
    { bodyLimit: IMPACT_BODY_LIMIT },
    async (req) => {
      const b = z
        .object({
          sourceReference: z.string().trim().min(3).max(160),
          randomizationVerified: z.literal(true),
          records: z.array(z.unknown()).min(1).max(100_000),
        })
        .strict()
        .parse(body(req));
      return d.impact.attestAllocation(await d.principalOf(req), p(req), b);
    },
  );
  app.post(
    "/api/second-look/pilot-impact/studies/:id/analyze",
    { bodyLimit: IMPACT_BODY_LIMIT },
    async (req) => {
      const b = z
        .object({
          attestationId: z.string().uuid(),
          allocationAttestationId: z.string().uuid(),
          records: z.array(z.unknown()).min(1).max(100_000),
        })
        .strict()
        .parse(body(req));
      return d.impact.analyze(await d.principalOf(req), p(req), b);
    },
  );

  app.get("/api/second-look/evidence", async (req) =>
    d.settings.evidence.list(await d.principalOf(req)),
  );
  app.get("/api/second-look/training", async (req) =>
    d.training.list(await d.principalOf(req)),
  );
  app.get("/api/second-look/training/reference", async (req) =>
    d.training.publicReference(await d.principalOf(req)),
  );
  app.get("/api/second-look/training/readiness", async (req) => {
    const q = (req.query ?? {}) as { fromMonth?: string; toMonth?: string };
    return d.training.readiness(await d.principalOf(req), {
      fromMonth: typeof q.fromMonth === "string" ? q.fromMonth : undefined,
      toMonth: typeof q.toMonth === "string" ? q.toMonth : undefined,
    });
  });
  app.post("/api/second-look/training", async (req) =>
    d.training.request(
      await d.principalOf(req),
      trainingRequestSchema.parse(body(req)),
    ),
  );
  app.post(
    "/api/second-look/evidence",
    { bodyLimit: EVIDENCE_BODY_LIMIT },
    async (req) =>
      d.settings.evidence.prepare(
        await d.principalOf(req),
        body(req) as unknown as Parameters<
          typeof d.settings.evidence.prepare
        >[1],
      ),
  );
}
