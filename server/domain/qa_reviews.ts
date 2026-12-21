// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Starts a drawn QA review: checks the case number is the drawn case, creates a QA case that runs through the QC stages, and assigns it to a reviewer.
 * @module domain/qa_reviews
 * @see X-2.1
 * @remarks
 * Data handled: a case number, household head name and income and cost figures a supervisor types from the eligibility record; stored on a case of kind "qa", which QC totals and exports never read.
 * Access: case:assign and sample:manage, both held by supervisors (people only); denials are audited.
 */
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { caseKeyOf } from "../iee/mapping.js";
import type { CaseService } from "./cases.js";
import { DomainError } from "./errors.js";

const cents = z.number().int().min(0).max(100_000_000);
const Start = z
  .object({
    reviewerId: z.string().min(1).max(80),
    caseNumber: z.string().trim().min(1).max(10),
    type: z.enum(["Active", "Negative"]),
    office: z.string().trim().min(1).max(120),
    head: z.string().trim().min(1).max(120),
    program: z.string().trim().min(1).max(80),
    participation: z.string().trim().min(1).max(40),
    ew: z.object({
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
    }),
  })
  .strict();

export class QaReviewService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: CaseService,
    private caseKey: () => string,
  ) {
    this.policy = new Policy(cfg);
  }

  /** Start a drawn review. The case number must be the drawn case, so a supervisor cannot swap in a different one. */
  async start(
    p: Principal,
    reviewId: string,
    input: unknown,
  ): Promise<{ caseId: string }> {
    if (
      p.kind !== "human" ||
      !this.policy.has(p, "sample:manage") ||
      !this.policy.has(p, "case:assign")
    ) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "qa.review.start",
        resourceType: "qa",
        resourceId: reviewId,
        outcome: "deny",
        detail: { reason: "only supervisors start QA reviews" },
      });
      throw new DomainError(
        "forbidden",
        "Only supervisors can start a QA review",
        403,
      );
    }
    const b = Start.parse(input);
    const r = await one<{
      id: string;
      agency_id: string;
      draw_id: string;
      period: string;
      case_ref: string;
      worker_ref: string;
      office: string | null;
      status: "drawn" | "assigned" | "in_review" | "done";
      reviewer_id: string | null;
      case_id: string | null;
      created_at: Date;
    }>(this.db, "SELECT * FROM qa_reviews WHERE id=$1 AND agency_id=$2", [
      reviewId,
      this.cfg.agencyId,
    ]);
    if (!r) throw new DomainError("not_found", "QA review not found", 404);
    if (r.case_id)
      throw new DomainError(
        "already_started",
        "This QA review has already been started",
        409,
      );
    const draw = (await one<{ source: "extract" | "upload" }>(
      this.db,
      "SELECT source FROM qa_draws WHERE id=$1",
      [r.draw_id],
    ))!;
    const matches =
      draw.source === "extract"
        ? caseKeyOf(this.caseKey(), b.caseNumber) === r.case_ref
        : b.caseNumber === r.case_ref;
    if (!matches)
      throw new DomainError(
        "wrong_case",
        "That case number is not the case that was drawn",
        409,
      );
    const reviewNo = `QA-${r.id.slice(0, 8).toUpperCase()}`;
    const caseId = await this.cases.intakeQa(p, {
      reviewNo,
      caseNumber: b.caseNumber,
      type: b.type,
      sampleMonth: r.period,
      office: b.office,
      face: {
        head: b.head,
        hh: b.ew.hh,
        program: b.program,
        participation: b.participation,
      },
      ew: b.ew,
    });
    await this.cases.assign(p, caseId, b.reviewerId);
    await this.db.query(
      "UPDATE qa_reviews SET case_id=$2, reviewer_id=$3, status='assigned' WHERE id=$1",
      [reviewId, caseId, b.reviewerId],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.review.start",
      resourceType: "qa",
      resourceId: reviewId,
      outcome: "success",
      detail: { caseId, reviewerId: b.reviewerId },
    });
    return { caseId };
  }
}
