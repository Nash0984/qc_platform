// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for case documents (upload, list, download), the requirement catalog, verification, electronic verification sources, and the retention, hold and disposal lifecycle.
 * @module routes/documents
 * @remarks
 * Data handled: Uploaded case documents (up to the agency's `documents.maxUploadBytes` each; the upload body limit is that size in base64) can hold any personal data; they are passed to `DocumentService`, and this file does no sealing or redaction.
 * Access: enforced in `DocumentService` (for example doc:upload:assigned and doc:upload:unit for upload), `DocumentRequirementService` and `DocumentRetentionService`, not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { DocumentService } from "../domain/documents/service.js";
import type { DocumentRequirementService } from "../domain/documents/requirements.js";
import type { DocumentRetentionService } from "../domain/documents/retention.js";
import type { CaseEvidenceService } from "../domain/documents/evidence_review.js";
import type { CaseService } from "../domain/cases.js";
import { DOC_TYPES, DOC_TYPE_LABEL } from "../domain/documents/reference.js";

const p = (req: FastifyRequest) => req.params as { id: string };
const reason = z.object({ reason: z.string().max(300) }).strict();

/** Case documents, the requirement catalog, verification, electronic sources, and the retention lifecycle. */
export function registerDocumentRoutes(
  app: FastifyInstance,
  d: {
    svc: DocumentService;
    requirements: DocumentRequirementService;
    retention: DocumentRetentionService;
    evidence: CaseEvidenceService;
    cases: CaseService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const who = d.principalOf;
  app.post(
    "/api/cases/:id/documents",
    { bodyLimit: d.svc.uploadBodyLimit() },
    async (req) => d.svc.upload(await who(req), p(req).id, req.body),
  );
  app.get("/api/document-types", async () =>
    DOC_TYPES.map((value) => ({ value, label: DOC_TYPE_LABEL[value] })),
  );
  app.get("/api/document-scans", async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    const jobs = await d.svc.listScanJobs(await who(req));
    return jobs.map((job) => ({
      id: job.id,
      documentId: job.document_id,
      version: job.version,
      provider: job.provider_id,
      status: job.status,
      attempts: job.attempts,
      lastError: job.last_error,
      submittedAt: job.submitted_at,
      nextAttemptAt: job.next_attempt_at,
    }));
  });
  app.post("/api/document-scans/:id/retry", async (req) =>
    d.svc.retryScanJob(await who(req), p(req).id),
  );
  app.get("/api/cases/:id/documents", async (req) =>
    d.svc.list(await who(req), p(req).id),
  );
  app.get("/api/documents/:id/content", async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    return d.svc.download(
      await who(req),
      p(req).id,
      z
        .object({ version: z.coerce.number().int().min(1).optional() })
        .parse(req.query).version,
    );
  });
  app.get("/api/cases/:id/document-checklist", async (req) => {
    const o = z
      .object({
        rulesInForceOn: z.string().optional(),
        codes: z.string().max(400).optional(),
      })
      .parse(req.query);
    return d.svc.checklist(await who(req), p(req).id, {
      rulesInForceOn: o.rulesInForceOn,
      codes: o.codes?.split(",").filter(Boolean),
    });
  });
  app.post("/api/cases/:id/document-verifications", async (req) =>
    d.svc.verify(await who(req), p(req).id, req.body),
  );
  app.get("/api/cases/:id/evidence-review", async (req) =>
    d.evidence.reviewSheet(await who(req), p(req).id),
  );
  app.post(
    "/api/cases/:id/evidence-review/extract",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (req) => d.evidence.extract(await who(req), p(req).id, req.body),
  );
  app.post("/api/cases/:id/evidence-review/decisions", async (req) =>
    d.evidence.decide(await who(req), p(req).id, req.body),
  );
  app.post("/api/cases/:id/evidence-review/apply", async (req) => {
    const principal = await who(req);
    const b = z
      .object({ reviewId: z.uuid(), caseVersion: z.number().int().min(1) })
      .strict()
      .parse(req.body);
    return d.cases.applyWageEvidence(
      principal,
      p(req).id,
      b.reviewId,
      b.caseVersion,
    );
  });

  app.get("/api/document-requirements", async (req) =>
    d.requirements.listRequirements(await who(req)),
  );
  app.post("/api/document-requirements", async (req) =>
    d.requirements.createRequirement(await who(req), req.body),
  );
  app.post("/api/document-requirements/:id/approve", async (req) => {
    await d.requirements.approveRequirement(
      await who(req),
      p(req).id,
      req.body,
    );
    return { ok: true };
  });
  app.post("/api/document-requirements/:id/retire", async (req) => {
    await d.requirements.retireRequirement(
      await who(req),
      p(req).id,
      reason.parse(req.body).reason,
    );
    return { ok: true };
  });

  app.get("/api/verification-sources", async (req) =>
    d.requirements.listSources(await who(req)),
  );
  app.post("/api/verification-sources/:id/basis", async (req) => {
    await d.requirements.checkSourceBasis(await who(req), p(req).id, req.body);
    return { ok: true };
  });
  app.post("/api/verification-sources/:id/readiness", async (req) => {
    await d.requirements.setReadiness(await who(req), p(req).id, req.body);
    return { ok: true };
  });

  app.post("/api/documents/:id/retention", async (req) => {
    await d.retention.setRetention(await who(req), p(req).id, req.body);
    return { ok: true };
  });
  app.post("/api/documents/:id/hold", async (req) => {
    await d.retention.placeHold(
      await who(req),
      p(req).id,
      reason.parse(req.body).reason,
    );
    return { ok: true };
  });
  app.post("/api/documents/:id/hold/release", async (req) => {
    await d.retention.releaseHold(
      await who(req),
      p(req).id,
      reason.parse(req.body).reason,
    );
    return { ok: true };
  });
  app.post("/api/document-retention/sweep", async (req) =>
    d.retention.sweep(await who(req)),
  );
  app.post("/api/documents/:id/dispose", async (req) =>
    d.retention.proposeDisposal(
      await who(req),
      p(req).id,
      reason.parse(req.body).reason,
    ),
  );
  app.post("/api/document-disposals/:id/decide", async (req) => {
    const b = z
      .object({ approve: z.boolean(), note: z.string().max(300).optional() })
      .strict()
      .parse(req.body);
    return d.retention.decideDisposal(
      await who(req),
      p(req).id,
      b.approve,
      b.note,
    );
  });
  app.get("/api/document-disposals", async (req) =>
    d.retention.disposalLog(await who(req)),
  );
}
