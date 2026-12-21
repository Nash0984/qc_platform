// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for letter templates (draft, edit, approve), translation review, merged letters for a case, letter batches and files, letter and batch PDFs, the list of mailed letters, returned mail, and certified mail records.
 * @module routes/letters
 * @see DE-4.1 to DE-4.6 (docs/TEST_MAP.md), X-11.1, X-13.1, X-13.2
 * @remarks
 * Data handled: Letters are merged with case contact details inside `LetterService`; this file only passes ids, kinds and dates, and does no sealing or redaction.
 * Access: enforced in `LetterService` (letter:edit, letter:approve, letter:send), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { LetterService } from "../domain/letters.js";
import { KINDS } from "../domain/letters.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Letter templates, merged letters, batches and returned mail. */
export function registerLetterRoutes(
  app: FastifyInstance,
  d: {
    svc: LetterService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/letter-templates", async (req) =>
    d.svc.listTemplates(await d.principalOf(req)),
  );
  app.post("/api/letter-templates", async (req) =>
    d.svc.createTemplate(await d.principalOf(req), req.body),
  );
  app.put("/api/letter-templates/:id", async (req) => {
    await d.svc.editDraft(await d.principalOf(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/letter-templates/:id/approve", async (req) => {
    await d.svc.approveTemplate(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.post("/api/letter-templates/:id/review", async (req) => {
    await d.svc.reviewTranslation(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.post("/api/letters/preview", async (req) => {
    const b = z
      .object({
        caseId: z.string(),
        kind: z.enum(KINDS),
        language: z.string().max(10).optional(),
        sentOn: z.string().optional(),
        effectiveDate: z.string().optional(),
      })
      .parse(req.body);
    return d.svc.preview(
      await d.principalOf(req),
      b.caseId,
      b.kind,
      b.language,
      b.sentOn,
      b.effectiveDate,
    );
  });
  app.post("/api/letters/generate", async (req) =>
    d.svc.generate(
      await d.principalOf(req),
      z
        .object({
          items: z.array(
            z.object({
              caseId: z.string(),
              kind: z.enum(KINDS),
              language: z.string().max(10).optional(),
              languageReason: z.string().max(300).optional(),
              effectiveDate: z.string().optional(),
              priorBenefitCents: z.number().int().min(0).optional(),
            }),
          ),
          sentOn: z.string().optional(),
        })
        .parse(req.body),
    ),
  );
  app.post("/api/letter-batches", async (req) =>
    d.svc.createBatch(
      await d.principalOf(req),
      z.object({ letterIds: z.array(z.string().uuid()) }).parse(req.body)
        .letterIds,
    ),
  );
  app.get("/api/letter-batches/:id/files", async (req) =>
    d.svc.files(await d.principalOf(req), id(req)),
  );
  app.get("/api/letters/:id/letter.pdf", async (req, reply) =>
    reply
      .header("content-type", "application/pdf")
      .header("content-disposition", 'inline; filename="letter.pdf"')
      .header("cache-control", "no-store")
      .send(await d.svc.letterPdf(await d.principalOf(req), id(req))),
  );
  app.get("/api/letter-batches/:id/letters.pdf", async (req, reply) =>
    reply
      .header("content-type", "application/pdf")
      .header("content-disposition", 'inline; filename="letters.pdf"')
      .header("cache-control", "no-store")
      .send(await d.svc.batchPdf(await d.principalOf(req), id(req))),
  );
  app.post("/api/letters/:id/address-review", async (req) =>
    d.svc.reviewAddress(await d.principalOf(req), id(req), req.body),
  );
  app.get("/api/letters/mailed", async (req) =>
    d.svc.listMailed(await d.principalOf(req)),
  );
  app.post("/api/letters/:id/certified-mail", async (req) => {
    await d.svc.recordCertifiedMail(
      await d.principalOf(req),
      id(req),
      req.body as { trackingNumber?: string; returnReceiptOn?: string },
    );
    return { ok: true };
  });
  app.post("/api/letters/:id/returned", async (req) => {
    await d.svc.markReturned(
      await d.principalOf(req),
      id(req),
      req.body as { returnedOn: string; reason: string },
    );
    return { ok: true };
  });
}
