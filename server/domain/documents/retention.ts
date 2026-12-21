// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case document lifecycle: sets a document's retention category and keep-until date, places and releases holds, marks documents past their date in a sweep, and runs two-person disposal that removes stored content and keeps the hashes.
 * @module domain/documents/retention
 * @remarks
 * Data handled: case document rows and their stored content (may contain names, SSN, income and addresses); this file reads only document metadata and content hashes, and disposal sets the stored content to NULL. Each action writes an audit entry through `DocumentService`, and case visibility is checked through `DocumentService.docFor`.
 * Access: `doc:retention:manage` to set retention, sweep, propose a disposal and read the disposal log; `doc:hold` to place or release a hold; `doc:dispose:approve` (a person other than the proposer) to decide a disposal.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../../db/client.js";
import { one, q } from "../../db/client.js";
import type { AgencyConfig } from "../../config.js";
import type { Principal } from "../../policy/permissions.js";
import { DomainError } from "../errors.js";
import { DATE, type DocumentService } from "./service.js";

/** Retention dates, holds, the sweep and two-person disposal of case documents. Permission checks and audit rows go through `DocumentService`. */
export class DocumentRetentionService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private docs: DocumentService,
    private today: () => string,
  ) {}
  private get t() {
    return this.cfg.agencyId;
  }

  // ---- lifecycle: retention, hold, disposal ----
  async setRetention(p: Principal, docId: string, input: unknown) {
    await this.docs.human(p, "doc:retention:manage", "document.retention.set");
    const b = z
      .object({ category: z.string().trim().min(2).max(60), until: DATE })
      .strict()
      .parse(input);
    const d = await this.docs.docFor(p, docId, "document.retention.set", {
      retention: true,
    });
    if (d.state === "disposed")
      throw new DomainError("wrong_state", "Disposed", 409);
    await this.db.query(
      "UPDATE case_documents SET retention_category=$2, keep_until=$3 WHERE id=$1",
      [docId, b.category, b.until],
    );
    await this.docs.log(p, "document.retention.set", docId, {
      category: b.category,
      until: b.until,
    });
  }
  async placeHold(p: Principal, docId: string, reason: string) {
    await this.docs.human(p, "doc:hold", "document.hold.place");
    if (reason.trim().length < 5)
      throw new DomainError("reason_required", "Give a reason", 400);
    const d = await this.docs.docFor(p, docId, "document.hold.place", {
      retention: true,
    });
    if (d.state === "disposed")
      throw new DomainError("wrong_state", "Disposed", 409);
    // A hold also pulls the document out of any scheduled disposal and cancels an open proposal.
    await this.db.transaction(async (tx) => {
      await tx.query(
        "UPDATE case_documents SET hold=true, hold_reason=$2, scheduled_for_disposal=false WHERE id=$1",
        [docId, reason.trim()],
      );
      await tx.query(
        "UPDATE document_disposals SET status='rejected', decided_by=$2, decided_at=now() WHERE document_id=$1 AND status IN ('proposed','approved')",
        [docId, p.id],
      );
    });
    await this.docs.log(p, "document.hold.place", docId, {
      reason: reason.trim(),
    });
  }
  async releaseHold(p: Principal, docId: string, reason: string) {
    await this.docs.human(p, "doc:hold", "document.hold.release");
    if (reason.trim().length < 5)
      throw new DomainError("reason_required", "Give a reason", 400);
    const d = await this.docs.docFor(p, docId, "document.hold.release", {
      retention: true,
    });
    if (!d.hold)
      throw new DomainError("wrong_state", "No hold on this document", 409);
    await this.db.query(
      "UPDATE case_documents SET hold=false, hold_reason=NULL WHERE id=$1",
      [docId],
    );
    await this.docs.log(p, "document.hold.release", docId, {
      reason: reason.trim(),
    });
  }
  /** Marks, never deletes. Held, disposed and no-date documents are left alone. */
  async sweep(p: Principal) {
    await this.docs.human(p, "doc:retention:manage", "document.sweep");
    const rows = await q<{ id: string }>(
      this.db,
      "UPDATE case_documents SET scheduled_for_disposal=true WHERE agency_id=$1 AND keep_until IS NOT NULL AND keep_until < $2::date AND hold=false AND state<>'disposed' AND scheduled_for_disposal=false AND NOT mailroom_correction_pending RETURNING id",
      [this.t, this.today()],
    );
    await this.docs.log(p, "document.sweep", undefined, {
      rulesInForceOn: this.today(),
      marked: rows.map((r) => r.id),
    });
    return { marked: rows.map((r) => r.id) };
  }
  async proposeDisposal(p: Principal, docId: string, reason: string) {
    await this.docs.human(
      p,
      "doc:retention:manage",
      "document.disposal.propose",
    );
    if (reason.trim().length < 5)
      throw new DomainError("reason_required", "Give a reason", 400);
    await this.docs.docFor(p, docId, "document.disposal.propose", {
      retention: true,
    });
    const id = randomUUID();
    await this.db.transaction(async (tx) => {
      const d = (await one<{
        hold: boolean;
        state: string;
        scheduled_for_disposal: boolean;
        mailroom_correction_pending: boolean;
      }>(
        tx,
        "SELECT hold,state,scheduled_for_disposal,mailroom_correction_pending FROM case_documents WHERE agency_id=$1 AND id=$2 FOR UPDATE",
        [this.t, docId],
      ))!;
      if (d.mailroom_correction_pending)
        throw new DomainError(
          "wrong_state",
          "Resolve the filing correction before disposing of this document.",
          409,
        );
      if (d.hold)
        throw new DomainError(
          "document_on_hold",
          "A document on hold cannot be disposed of",
          409,
        );
      if (d.state === "disposed")
        throw new DomainError("wrong_state", "Already disposed", 409);
      if (!d.scheduled_for_disposal)
        throw new DomainError(
          "not_due",
          "Only a document past its retention date and marked by the sweep can be proposed",
          409,
        );
      if (
        await one(
          tx,
          "SELECT 1 FROM document_disposals WHERE document_id=$1 AND status IN ('proposed','approved')",
          [docId],
        )
      )
        throw new DomainError(
          "exists",
          "A disposal is already open for this document",
          409,
        );
      await tx.query(
        "INSERT INTO document_disposals (id,agency_id,document_id,proposed_by,reason) VALUES ($1,$2,$3,$4,$5)",
        [id, this.t, docId, p.id, reason.trim()],
      );
    });
    await this.docs.log(p, "document.disposal.propose", docId, {
      disposalId: id,
      reason: reason.trim(),
    });
    return { id };
  }
  /** A second person approves; approval executes. Content is removed, the hashes and the log stay. */
  async decideDisposal(
    p: Principal,
    id: string,
    approve: boolean,
    note?: string,
  ) {
    await this.docs.human(p, "doc:dispose:approve", "document.disposal.decide");
    const x = await one<{
      id: string;
      agency_id: string;
      document_id: string;
      proposed_by: string;
      proposed_at: Date;
      reason: string;
      status: "proposed" | "approved" | "rejected" | "executed";
      decided_by: string | null;
      decided_at: Date | null;
      executed_at: Date | null;
      hashes: string;
    }>(
      this.db,
      "SELECT * FROM document_disposals WHERE id=$1 AND agency_id=$2",
      [id, this.t],
    );
    if (!x) throw new DomainError("not_found", "Disposal not found", 404);
    if (x.status !== "proposed")
      throw new DomainError("wrong_state", "Not open for a decision", 409);
    if (x.proposed_by === p.id && !this.docs.policy.soloOwner(p))
      return this.docs.deny(
        p,
        "document.disposal.decide",
        "the person who proposed a disposal cannot approve it",
        id,
      );
    const hashes = await this.db.transaction(async (tx) => {
      const d = (await one<{
        id: string;
        hold: boolean;
        mailroom_correction_pending: boolean;
      }>(
        tx,
        "SELECT id,hold,mailroom_correction_pending FROM case_documents WHERE id=$1 AND agency_id=$2 FOR UPDATE",
        [x.document_id, this.t],
      ))!;
      if (
        !(await one(
          tx,
          "SELECT 1 FROM document_disposals WHERE id=$1 AND status='proposed'",
          [id],
        ))
      )
        throw new DomainError("wrong_state", "Not open for a decision", 409);
      if (!approve) {
        await tx.query(
          "UPDATE document_disposals SET status='rejected', decided_by=$2, decided_at=now() WHERE id=$1",
          [id, p.id],
        );
        return null;
      }
      if (d.hold || d.mailroom_correction_pending)
        throw new DomainError(
          "document_on_hold",
          "A held document or a pending filing correction cannot be disposed of",
          409,
        );
      const vs = await q<{ content_hash: string }>(
        tx,
        "SELECT content_hash FROM case_document_versions WHERE document_id=$1 ORDER BY version",
        [d.id],
      );
      await tx.query(
        "UPDATE case_document_versions SET content=NULL WHERE document_id=$1",
        [d.id],
      );
      await tx.query(
        "UPDATE case_documents SET state='disposed', scheduled_for_disposal=false WHERE id=$1",
        [d.id],
      );
      await tx.query(
        "UPDATE document_disposals SET status='executed', decided_by=$2, decided_at=now(), executed_at=now(), hashes=$3 WHERE id=$1",
        [id, p.id, JSON.stringify(vs.map((v) => v.content_hash))],
      );
      return vs.map((v) => v.content_hash);
    });
    if (!hashes) {
      await this.docs.log(p, "document.disposal.reject", x.document_id, {
        disposalId: id,
        note: note ?? null,
      });
      return { status: "rejected" as const };
    }
    await this.docs.log(p, "document.disposal.execute", x.document_id, {
      disposalId: id,
      hashes,
    });
    return { status: "executed" as const, hashes };
  }
  async disposalLog(p: Principal) {
    await this.docs.human(p, "doc:retention:manage", "document.disposal.log");
    return q(
      this.db,
      'SELECT id, document_id AS "documentId", proposed_by AS "proposedBy", proposed_at AS "proposedAt", reason, status, decided_by AS "decidedBy", decided_at AS "decidedAt", executed_at AS "executedAt", hashes FROM document_disposals WHERE agency_id=$1 ORDER BY proposed_at DESC',
      [this.t],
    );
  }
}
