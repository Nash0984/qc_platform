// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Disputes and arbitration routes (Handbook 310, chapter 14) and the regional office outcomes recorded on a case, and the Regional Office requests for case records.
 * @module routes/disputes
 * @remarks
 * Data handled: Dispute dates, findings and decisions about a case; no new personal data beyond the case.
 * Access: permissions are checked in the dispute, regional and records request services.
 */
import type { Hub } from "./hub.js";
import { z } from "zod";
import { RegionalService } from "../domain/regional.js";
import { RegionalRecordRequestService } from "../domain/regional_record_requests.js";

export function registerDisputeRoutes(h: Hub): void {
  const { app, d, audit, disputes, qc, principalOf } = h;
  // ---------- disputes and arbitration (Handbook 310 chapter 14) ----------
  const D = z.object({
    letterReceived: z.string(),
    finding: z.string(),
    disposedOn: z.string().optional(),
  });
  app.get("/api/disputes", async (req) =>
    disputes.list(await principalOf(req)),
  );
  app.get("/api/disputes/:id", async (req) =>
    disputes.get(await principalOf(req), (req.params as { id: string }).id),
  );
  app.post("/api/cases/:id/disputes", async (req) => ({
    id: await disputes.open(
      await principalOf(req),
      (req.params as { id: string }).id,
      D.parse(req.body),
    ),
  }));
  app.post("/api/disputes/:id/revised-letter", async (req) => {
    await disputes.reviseLetter(
      await principalOf(req),
      (req.params as { id: string }).id,
      D.pick({ letterReceived: true, finding: true }).parse(req.body),
    );
    return { ok: true };
  });
  app.put("/api/disputes/:id/packet", async (req) => {
    await disputes.setPacket(
      await principalOf(req),
      (req.params as { id: string }).id,
      z.record(z.string(), z.boolean()).parse(req.body),
    );
    return { ok: true };
  });
  app.post("/api/disputes/:id/arbitration-request", async (req) => {
    await disputes.requestArbitration(
      await principalOf(req),
      (req.params as { id: string }).id,
      z
        .object({
          requestDate: z.string(),
          basis: z.enum(["postmark", "email received"]),
          regionCopiedOn: z.string(),
          reason: z.string(),
        })
        .parse(req.body),
    );
    return { ok: true };
  });
  app.post("/api/disputes/:id/decision", async (req) => {
    await disputes.recordDecision(
      await principalOf(req),
      (req.params as { id: string }).id,
      z
        .object({
          decision: z.string(),
          decisionDate: z.string(),
          note: z.string(),
        })
        .parse(req.body),
    );
    return { ok: true };
  });
  app.post("/api/disputes/:id/close", async (req) => {
    await disputes.close(
      await principalOf(req),
      (req.params as { id: string }).id,
      z.object({ reason: z.string() }).parse(req.body).reason,
    );
    return { ok: true };
  });

  const regional = new RegionalService(d.db, d.cfg, audit, disputes);
  app.get("/api/cases/:id/regional-outcomes", async (req) =>
    regional.list(await principalOf(req), (req.params as { id: string }).id),
  );
  app.post("/api/cases/:id/regional-outcomes", async (req) =>
    regional.record(
      await principalOf(req),
      (req.params as { id: string }).id,
      req.body,
    ),
  );
  // ---------- Regional Office requests for case records (7 CFR 275.21(b)(3)) ----------
  const recordRequests = new RegionalRecordRequestService(
    d.db,
    d.cfg,
    audit,
    qc,
  );
  const CaseParams = z.object({ id: z.string() });
  const RequestParams = z.object({
    id: z.string(),
    requestId: z.string(),
  });
  const RecordRequest = z.object({
    id: z.string(),
    receivedDate: z.string().describe("The day the agency got the request."),
    requestText: z.string().describe("What the Regional Office asked for."),
    notes: z.string().nullable(),
    dueDate: z
      .string()
      .describe("The received date plus the days the rule gives."),
    daysLeft: z
      .number()
      .int()
      .describe(
        "Days from today to the due date for an open request, or from the day the records were sent for an answered one. Negative when late.",
      ),
    status: z.enum(["open", "supplied", "supplied_late", "overdue"]),
    suppliedDate: z.string().nullable(),
    suppliedNote: z.string().nullable(),
    recordedBy: z.string(),
    recordedAt: z.string(),
    answeredBy: z.string().nullable(),
    answeredAt: z.string().nullable(),
  });
  app.get(
    "/api/cases/:id/regional-record-requests",
    {
      schema: {
        operationId: "cases.listRegionalRecordRequests",
        summary:
          "List the Regional Office's requests for case records, with each due date and days left",
        params: CaseParams,
        response: { 200: z.array(RecordRequest) },
      },
    },
    async (req) =>
      recordRequests.list(
        await principalOf(req),
        (req.params as { id: string }).id,
      ),
  );
  app.post(
    "/api/cases/:id/regional-record-requests",
    {
      schema: {
        operationId: "cases.recordRegionalRecordRequest",
        summary:
          "Record a Regional Office request for case records; the due date follows from the rule",
        params: CaseParams,
        // Every field is optional here so a caller who is not signed in gets "sign in required"; the service checks each field after sign-in.
        body: z
          .object({
            receivedDate: z
              .string()
              .optional()
              .describe(
                "The day the agency got the request (YYYY-MM-DD). Not in the future.",
              ),
            requestText: z
              .string()
              .optional()
              .describe(
                "What the Regional Office asked for, 5 to 2000 characters.",
              ),
            notes: z
              .string()
              .optional()
              .describe("Optional notes, up to 2000 characters."),
          })
          .strict(),
        response: { 200: z.object({ id: z.string(), dueDate: z.string() }) },
      },
    },
    async (req) =>
      recordRequests.record(
        await principalOf(req),
        (req.params as { id: string }).id,
        req.body,
      ),
  );
  app.post(
    "/api/cases/:id/regional-record-requests/:requestId/answer",
    {
      schema: {
        operationId: "cases.answerRegionalRecordRequest",
        summary:
          "Record that the records were sent to the Regional Office; a request takes one answer",
        params: RequestParams,
        // Every field is optional here so a caller who is not signed in gets "sign in required"; the service checks each field after sign-in.
        body: z
          .object({
            suppliedDate: z
              .string()
              .optional()
              .describe(
                "The day the records were sent (YYYY-MM-DD). Not before the received date and not in the future.",
              ),
            suppliedNote: z
              .string()
              .optional()
              .describe("What was sent and how, 5 to 2000 characters."),
          })
          .strict(),
        response: {
          200: z.object({
            status: z.enum(["open", "supplied", "supplied_late", "overdue"]),
          }),
        },
      },
    },
    async (req) => {
      const prm = req.params as { id: string; requestId: string };
      return recordRequests.answer(
        await principalOf(req),
        prm.id,
        prm.requestId,
        req.body,
      );
    },
  );
}
