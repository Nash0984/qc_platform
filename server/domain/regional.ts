// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records the Regional Office outcome for a released case, with the elements it found differently from the State. Approved is recorded, a disagreement opens a dispute, and a return reopens the case at the stage the State named. Every outcome is also written to the case history as a 'regional_office' event.
 * @module domain/regional
 * @see DE-2.1; DE-2.4; X-15.2; 7 CFR 275.3(d)
 * @remarks
 * Data handled: case outcome, letter date and a free-text note; no direct identifiers added; changes are written to the audit log and case events.
 * Access: `regional:record` to record; `regional:record`, `case:read:all` or `case:read:state` to list.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { stageMarks } from "./stages.js";
import { ELNAME } from "./codes.js";
import type { DisputeService } from "./disputes.js";
import { todayYmd } from "./deadlines.js";

export class RegionalService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private disputes: DisputeService,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(p: Principal, why: string): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "regional.outcome",
      resourceType: "case",
      resourceId: undefined,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  async record(
    p: Principal,
    caseId: string,
    input: unknown,
  ): Promise<{ id: string; disputeId?: string; reopenedTo?: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "regional:record"))
      return this.deny(p, "no permission to record Regional Office outcomes");
    const b = z
      .object({
        outcome: z.enum(["approved", "returned", "disagreement"]),
        letterDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        note: z.string().trim().min(5).max(2000),
        elements: z.array(z.number().int()).max(60).default([]),
      })
      .strict()
      .parse(input);
    const elements = [...new Set(b.elements)].sort((x, y) => x - y);
    const unknown = elements.find((e) => !Object.hasOwn(ELNAME, String(e)));
    if (unknown !== undefined)
      throw new DomainError(
        "bad_element",
        `${unknown} is not an element code`,
        400,
      );
    if (b.outcome === "approved" && elements.length)
      throw new DomainError(
        "bad_element",
        "An approved result has no elements that differ",
        400,
      );
    if (b.outcome !== "approved" && !elements.length)
      throw new DomainError(
        "element_required",
        "Say which elements the Regional Office found differently from the State",
        422,
      );
    if (b.letterDate > todayYmd(this.cfg.accountManagement.workHours.timeZone))
      throw new DomainError(
        "future_date",
        "The letter date cannot be in the future",
        400,
      );
    const c = await one<{
      id: string;
      agency_id: string;
      review_no: string;
      case_number: string;
      household_id: string | null;
      client_id: string | null;
      case_type: "Active" | "Negative";
      sample_month: string;
      office: string;
      stage: number;
      reviewer_id: string | null;
      ew_ref: string | null;
      assigned_date: Date | null;
      due_date: Date;
      data: string;
      item8: number | null;
      error_amount: string | null;
      cleared_by: string | null;
      cleared_at: Date | null;
      transmitted_at: Date | null;
      version: number;
      created_at: Date;
      stage_entered_at: Date;
      kind: "qc" | "qa";
    }>(this.db, "SELECT * FROM cases WHERE id=$1 AND agency_id=$2", [
      caseId,
      this.cfg.agencyId,
    ]);
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    const marks = stageMarks(this.cfg);
    if (c.stage !== marks.released)
      throw new DomainError(
        "not_released",
        "The case has not been sent to the Federal office, so there is no Regional Office outcome to record. Record it after the case is sent.",
        409,
      );
    const id = randomUUID();
    let disputeId: string | undefined, reopenedTo: string | undefined;
    if (b.outcome === "disagreement") {
      disputeId = await this.disputes.open(p, caseId, {
        letterReceived: b.letterDate,
        finding: b.note,
      });
    }
    await this.db.transaction(async (tx) => {
      if (b.outcome === "returned") {
        const kind = this.cfg.workflow.returnedReopensAt;
        if (!kind)
          throw new DomainError(
            "RETURN_NOT_CONFIGURED",
            "This state has not said which stage a returned case reopens at (workflow.returnedReopensAt).",
            503,
          );
        const idx = marks[kind];
        reopenedTo = this.cfg.workflow.stages[idx];
        await tx.query("SELECT set_config('qcp.regional_return', $1, true)", [
          caseId,
        ]);
        const d = JSON.parse(c.data);
        d.history.push({
          at: new Date().toISOString(),
          by: p.id,
          text: `Returned by the Regional Office; reopened at ${reopenedTo}: ${b.note}`,
        });
        d.returnComment = b.note;
        const reopened = await one(
          tx,
          "UPDATE cases SET stage=$2, data=$3, transmitted_at=NULL, version=version+1 WHERE id=$1 AND agency_id=$4 AND stage=$5 AND version=$6 RETURNING id",
          [
            caseId,
            idx,
            JSON.stringify(d),
            this.cfg.agencyId,
            marks.released,
            c.version,
          ],
        );
        if (!reopened)
          throw new DomainError(
            "case_changed",
            "This review changed while the return was being recorded. Reload the case before trying again.",
            409,
          );
        await tx.query(
          "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,reason,by_user) VALUES ($1,$2,'stage',$3,$4,'return',$5,$6)",
          [
            this.cfg.agencyId,
            caseId,
            this.cfg.workflow.stages[marks.released],
            reopenedTo,
            `Regional Office return: ${b.note}`,
            p.id,
          ],
        );
      }
      await tx.query(
        "INSERT INTO regional_outcomes (id,agency_id,case_id,outcome,letter_date,note,dispute_id,reopened_to,prior_item8,prior_error_cents,recorded_by,elements) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
        [
          id,
          this.cfg.agencyId,
          caseId,
          b.outcome,
          b.letterDate,
          b.note,
          disputeId ?? null,
          reopenedTo ?? null,
          c.item8,
          c.error_amount,
          p.id,
          JSON.stringify(elements),
        ],
      );
      // DE-2.1: the outcome is part of the case history, so the history runs past release. It is not a stage change.
      await tx.query(
        "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,reason,by_user) VALUES ($1,$2,'regional_office',NULL,$3,'normal',$4,$5)",
        [
          this.cfg.agencyId,
          caseId,
          b.outcome,
          `Regional Office letter ${b.letterDate}: ${b.note}`,
          p.id,
        ],
      );
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "regional.outcome",
      resourceType: "case",
      resourceId: caseId,
      outcome: "success",
      detail: { outcome: b.outcome, disputeId, reopenedTo, elements },
    });
    return { id, disputeId, reopenedTo };
  }
  async list(p: Principal, caseId: string) {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "regional:record") ||
        this.policy.has(p, "case:read:all") ||
        this.policy.has(p, "case:read:state")
      )
    )
      return this.deny(p, "no permission to read Regional Office outcomes");
    return q<{
      id: string;
      outcome: "approved" | "returned" | "disagreement";
      letterDate: string;
      note: string;
      disputeId: string | null;
      reopenedTo: string | null;
      priorItem8: number | null;
      priorErrorCents: number | null;
      elements: string;
      by: string;
      at: Date;
    }>(
      this.db,
      'SELECT id, outcome, to_char(letter_date,\'YYYY-MM-DD\') AS "letterDate", note, dispute_id AS "disputeId", reopened_to AS "reopenedTo", prior_item8 AS "priorItem8", prior_error_cents AS "priorErrorCents", elements, recorded_by AS "by", at FROM regional_outcomes WHERE case_id=$1 AND agency_id=$2 ORDER BY at',
      [caseId, this.cfg.agencyId],
    ).then((rows) =>
      rows.map((r) => ({ ...r, elements: JSON.parse(r.elements) as number[] })),
    );
  }
}
