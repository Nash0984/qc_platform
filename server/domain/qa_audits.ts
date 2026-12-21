// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Post-QA audits and reviewer feedback: each month a State-set share of finished QC reviews is drawn for audit by a State QA lead, an independent vendor, a federal reviewer or a peer. The auditor records a score, a result and any escalation. Feedback on a reviewer carries a score and an escalation flag and is reported by reviewer and month.
 * @module domain/qa_audits
 * @see X-14.2; X-14.3
 * @remarks
 * Data handled: review numbers, offices, reviewer and auditor user ids, scores and free-text results; no client names.
 * Access: sample:manage to set shares, draw, assign, record for any auditor and give feedback; audit:work:assigned lets a vendor or peer see and record only audits assigned to them. Nobody audits a review they did. A federal reviewer's result is entered by a QA lead, because federal accounts are read-only (Memo 17-01). Denials are audited.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { stageMarks } from "./stages.js";
import { pick } from "./qa_sampling.js";

export const AUDITOR_TYPES = ["state", "vendor", "federal", "peer"] as const;
export type AuditorType = (typeof AUDITOR_TYPES)[number];
const Period = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Score = z.number().int().min(0).max(100);
const Result = z
  .object({
    score: Score,
    result: z.string().trim().min(5).max(2000),
    escalate: z.boolean().default(false),
    escalationNote: z.string().trim().max(1000).optional(),
    auditorName: z.string().trim().min(2).max(120).optional(),
  })
  .strict();
const Feedback = z
  .object({
    reviewerId: z.string().min(1).max(80),
    score: Score,
    escalate: z.boolean().default(false),
    note: z.string().trim().max(1000).optional(),
    auditId: z.string().min(1).max(80).optional(),
  })
  .strict();

export class QaAuditService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private isLead(p: Principal): boolean {
    return p.kind === "human" && this.policy.has(p, "sample:manage");
  }
  private async needLead(p: Principal, action: string): Promise<void> {
    if (this.isLead(p)) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "qa_audit",
      outcome: "deny",
      detail: { reason: "requires sample:manage as a person" },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to manage post-QA audits",
      403,
    );
  }

  // ---------- shares ----------
  async settings(p: Principal) {
    await this.needLead(p, "qa.audit.settings.read");
    const rows = await q<{
      t: "state" | "vendor" | "federal" | "peer";
      percent: number;
    }>(
      this.db,
      "SELECT auditor_type AS t, percent FROM qa_audit_settings WHERE agency_id=$1",
      [this.cfg.agencyId],
    );
    return AUDITOR_TYPES.map((t) => ({
      auditorType: t,
      percent: rows.find((r) => r.t === t)?.percent ?? 0,
    }));
  }
  async setPercent(
    p: Principal,
    auditorType: unknown,
    percent: unknown,
  ): Promise<void> {
    await this.needLead(p, "qa.audit.settings.write");
    const t = z.enum(AUDITOR_TYPES).parse(auditorType);
    const pc = z.number().int().min(0).max(100).parse(percent);
    await this.db.query(
      "INSERT INTO qa_audit_settings (agency_id,auditor_type,percent,updated_by) VALUES ($1,$2,$3,$4) ON CONFLICT (agency_id,auditor_type) DO UPDATE SET percent=$3, updated_by=$4, updated_at=now()",
      [this.cfg.agencyId, t, pc, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.audit.settings.write",
      resourceType: "qa_audit_settings",
      outcome: "success",
      detail: { auditorType: t, percent: pc },
    });
  }

  // ---------- draw ----------
  /** Draws each auditor type's share of the QC reviews finished in the month, never the same review twice for one type. A new share applies to the next draw only. */
  async draw(p: Principal, periodIn: unknown) {
    await this.needLead(p, "qa.audit.draw");
    const period = Period.parse(periodIn);
    const cleared = stageMarks(this.cfg).cleared;
    const pool = await q<{ id: string }>(
      this.db,
      "SELECT id FROM cases WHERE agency_id=$1 AND kind='qc' AND stage>=$2 AND to_char(cleared_at AT TIME ZONE $4,'YYYY-MM')=$3 ORDER BY id",
      [
        this.cfg.agencyId,
        cleared,
        period,
        this.cfg.accountManagement.workHours.timeZone,
      ],
    );
    const shares = await this.settings(p);
    const out: { auditorType: AuditorType; drawn: number; target: number }[] =
      [];
    for (const s of shares) {
      if (s.percent <= 0) continue;
      const have = await q<{ case_id: string }>(
        this.db,
        "SELECT case_id FROM qa_audits WHERE agency_id=$1 AND auditor_type=$2 AND period=$3",
        [this.cfg.agencyId, s.auditorType, period],
      );
      const target = Math.ceil((pool.length * s.percent) / 100);
      const need = target - have.length;
      const taken = new Set(
        (
          await q<{ case_id: string }>(
            this.db,
            "SELECT case_id FROM qa_audits WHERE agency_id=$1 AND auditor_type=$2",
            [this.cfg.agencyId, s.auditorType],
          )
        ).map((r) => r.case_id),
      );
      const seed = randomBytes(16).toString("hex");
      let drawn = 0;
      if (need > 0)
        for (const c of pick(
          pool.filter((c) => !taken.has(c.id)),
          need,
          seed,
          (x) => x.id,
        )) {
          await this.db.query(
            "INSERT INTO qa_audits (id,agency_id,case_id,period,auditor_type,seed,drawn_by) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
            [
              randomUUID(),
              this.cfg.agencyId,
              c.id,
              period,
              s.auditorType,
              seed,
              p.id,
            ],
          );
          drawn++;
        }
      out.push({ auditorType: s.auditorType, drawn, target });
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.audit.draw",
      resourceType: "qa_audit",
      outcome: "success",
      detail: { period, pool: pool.length, out },
    });
    return { period, finishedReviews: pool.length, byType: out };
  }

  // ---------- assign, list, record ----------
  /** People who can be named as an auditor: active staff who hold the audit permission or manage the sample. */
  async auditors(p: Principal) {
    await this.needLead(p, "qa.audit.auditors");
    const roleIds = Object.entries(this.cfg.roles)
      .filter(
        ([, r]) =>
          r.permissions.includes("audit:work:assigned") ||
          r.permissions.includes("sample:manage"),
      )
      .map(([id]) => id);
    if (!roleIds.length) return [];
    return q(
      this.db,
      "SELECT DISTINCT u.id, u.display_name AS name FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.agency_id=$1 AND u.status='active' AND ur.role_id = ANY($2) ORDER BY u.display_name",
      [this.cfg.agencyId, roleIds],
    );
  }
  /** Names who audits. A vendor audit goes to a user with the audit permission; nobody audits their own review. A federal audit needs only the reviewer's name. */
  async assign(p: Principal, id: string, b: unknown): Promise<void> {
    await this.needLead(p, "qa.audit.assign");
    const { userId, name } = z
      .object({
        userId: z.string().max(80).optional(),
        name: z.string().trim().min(2).max(120).optional(),
      })
      .strict()
      .parse(b);
    const a = await this.get(id);
    if (a.status === "done")
      throw new DomainError(
        "already_done",
        "This audit already has a result",
        409,
      );
    if (userId) {
      if (userId === a.reviewer_id)
        throw new DomainError(
          "own_review",
          "Nobody can audit a review they did",
          409,
        );
      const u = await one<{ id: string }>(
        this.db,
        "SELECT id FROM users WHERE id=$1 AND agency_id=$2 AND status='active'",
        [userId, this.cfg.agencyId],
      );
      if (!u) throw new DomainError("not_found", "User not found", 404);
    } else if (!name)
      throw new DomainError("invalid", "Choose a person or type a name", 422);
    await this.db.query(
      "UPDATE qa_audits SET auditor_user_id=$2, auditor_name=$3 WHERE id=$1",
      [id, userId ?? null, name ?? null],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.audit.assign",
      resourceType: "qa_audit",
      resourceId: id,
      outcome: "success",
      detail: { userId: userId ?? null },
    });
  }
  private async get(id: string) {
    const a = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      period: string;
      auditor_type: "state" | "vendor" | "federal" | "peer";
      auditor_user_id: string | null;
      auditor_name: string | null;
      seed: string;
      status: "drawn" | "done";
      score: number | null;
      result: string | null;
      escalate: boolean;
      escalation_note: string | null;
      drawn_by: string | null;
      drawn_at: Date;
      recorded_by: string | null;
      done_at: Date | null;
      reviewer_id: string | null;
      review_no: string;
      office: string;
    }>(
      this.db,
      "SELECT a.*, c.reviewer_id, c.review_no, c.office FROM qa_audits a JOIN cases c ON c.id=a.case_id WHERE a.id=$1 AND a.agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!a) throw new DomainError("not_found", "Audit not found", 404);
    return a;
  }
  async list(p: Principal, periodIn?: unknown) {
    const lead = this.isLead(p);
    if (
      !lead &&
      !(p.kind === "human" && this.policy.has(p, "audit:work:assigned"))
    ) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "qa.audit.read",
        resourceType: "qa_audit",
        outcome: "deny",
        detail: { reason: "requires sample:manage or audit:work:assigned" },
      });
      throw new DomainError(
        "forbidden",
        "You do not have permission to see post-QA audits",
        403,
      );
    }
    const period = periodIn ? Period.parse(periodIn) : null;
    const rows = await q<{
      id: string;
      period: string;
      auditor_type: "state" | "vendor" | "federal" | "peer";
      auditor_user_id: string | null;
      auditor_name: string | null;
      status: "drawn" | "done";
      score: number | null;
      result: string | null;
      escalate: boolean;
      escalation_note: string | null;
      done_at: Date | null;
      review_no: string;
      office: string;
      reviewer_id: string | null;
      reviewer_name: string | null;
      auditor_user_name: string | null;
    }>(
      this.db,
      `SELECT a.id, a.period, a.auditor_type, a.auditor_user_id, a.auditor_name, a.status, a.score, a.result, a.escalate, a.escalation_note, a.done_at, c.review_no, c.office, c.reviewer_id, ru.display_name AS reviewer_name, au.display_name AS auditor_user_name
      FROM qa_audits a JOIN cases c ON c.id=a.case_id LEFT JOIN users ru ON ru.id=c.reviewer_id LEFT JOIN users au ON au.id=a.auditor_user_id
      WHERE a.agency_id=$1 AND ($2::text IS NULL OR a.period=$2) AND ($3::boolean OR a.auditor_user_id=$4) ORDER BY a.period DESC, c.review_no`,
      [this.cfg.agencyId, period, lead, p.id],
    );
    return rows.map((r) => ({
      id: r.id,
      period: r.period,
      auditorType: r.auditor_type,
      auditor: r.auditor_user_name ?? r.auditor_name ?? null,
      auditorUserId: r.auditor_user_id,
      status: r.status,
      score: r.score,
      result: r.result,
      escalate: r.escalate,
      escalationNote: r.escalation_note,
      doneAt: r.done_at,
      reviewNo: r.review_no,
      office: r.office,
      reviewer: lead ? r.reviewer_name : null,
    }));
  }
  async record(p: Principal, id: string, b: unknown): Promise<void> {
    const body = Result.parse(b);
    const a = await this.get(id);
    const lead = this.isLead(p);
    const mine =
      a.auditor_user_id === p.id &&
      p.kind === "human" &&
      this.policy.has(p, "audit:work:assigned");
    if (!lead && !mine) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "qa.audit.record",
        resourceType: "qa_audit",
        resourceId: id,
        outcome: "deny",
        detail: { reason: "not a QA lead and not the assigned auditor" },
      });
      throw new DomainError(
        "forbidden",
        "You can only record a result for an audit assigned to you",
        403,
      );
    }
    if (a.status === "done")
      throw new DomainError(
        "already_done",
        "This audit already has a result",
        409,
      );
    if (p.id === a.reviewer_id)
      throw new DomainError(
        "own_review",
        "Nobody can audit a review they did",
        409,
      );
    if (body.escalate && !body.escalationNote)
      throw new DomainError(
        "invalid",
        "Say why you are escalating this review",
        422,
      );
    const name =
      a.auditor_type === "federal"
        ? (body.auditorName ?? a.auditor_name)
        : null;
    if (a.auditor_type === "federal" && !name)
      throw new DomainError(
        "invalid",
        "Type the name of the federal reviewer",
        422,
      );
    await this.db.query(
      "UPDATE qa_audits SET status='done', score=$2, result=$3, escalate=$4, escalation_note=$5, auditor_name=COALESCE($6,auditor_name), recorded_by=$7, done_at=now() WHERE id=$1",
      [
        id,
        body.score,
        body.result,
        body.escalate,
        body.escalationNote ?? null,
        name,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.audit.record",
      resourceType: "qa_audit",
      resourceId: id,
      outcome: "success",
      detail: {
        score: body.score,
        escalate: body.escalate,
        auditorType: a.auditor_type,
      },
    });
  }

  // ---------- feedback (X-14.3) ----------
  /** Feedback on a reviewer, tied to an audit or free-standing. Tied to an audit, it must name that review's reviewer. */
  async addFeedback(p: Principal, b: unknown): Promise<void> {
    await this.needLead(p, "qa.feedback.write");
    const f = Feedback.parse(b);
    if (f.auditId) {
      const a = await this.get(f.auditId);
      if (a.reviewer_id !== f.reviewerId)
        throw new DomainError(
          "invalid",
          "That audit is for a different reviewer",
          422,
        );
    }
    const u = await one<{ id: string }>(
      this.db,
      "SELECT id FROM users WHERE id=$1 AND agency_id=$2",
      [f.reviewerId, this.cfg.agencyId],
    );
    if (!u) throw new DomainError("not_found", "Reviewer not found", 404);
    await this.db.query(
      "INSERT INTO qa_feedback (id,agency_id,reviewer_id,audit_id,score,escalate,note,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        randomUUID(),
        this.cfg.agencyId,
        f.reviewerId,
        f.auditId ?? null,
        f.score,
        f.escalate,
        f.note ?? null,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.feedback.write",
      resourceType: "qa_feedback",
      outcome: "success",
      detail: {
        reviewerId: f.reviewerId,
        score: f.score,
        escalate: f.escalate,
        auditId: f.auditId ?? null,
      },
    });
  }
  /** Feedback by reviewer and month: how many, average score and how many were escalated. The rows are listed beside the totals so each total can be checked. */
  async feedbackReport(p: Principal, q_: unknown) {
    await this.needLead(p, "qa.feedback.read");
    const r = z
      .object({ from: Period.optional(), to: Period.optional() })
      .parse(q_ ?? {});
    const rows = await q<{
      id: string;
      reviewer_id: string;
      reviewer: string;
      month: string;
      score: number;
      escalate: boolean;
      note: string | null;
      audit_id: string | null;
    }>(
      this.db,
      `SELECT f.id, f.reviewer_id, u.display_name AS reviewer, to_char(f.created_at AT TIME ZONE $4,'YYYY-MM') AS month, f.score, f.escalate, f.note, f.audit_id
      FROM qa_feedback f JOIN users u ON u.id=f.reviewer_id WHERE f.agency_id=$1 AND ($2::text IS NULL OR to_char(f.created_at AT TIME ZONE $4,'YYYY-MM')>=$2) AND ($3::text IS NULL OR to_char(f.created_at AT TIME ZONE $4,'YYYY-MM')<=$3) ORDER BY month, u.display_name`,
      [
        this.cfg.agencyId,
        r.from ?? null,
        r.to ?? null,
        this.cfg.accountManagement.workHours.timeZone,
      ],
    );
    const by = new Map<
      string,
      {
        reviewerId: string;
        reviewer: string;
        month: string;
        count: number;
        total: number;
        escalated: number;
      }
    >();
    for (const x of rows) {
      const k = `${x.reviewer_id}|${x.month}`;
      const e = by.get(k) ?? {
        reviewerId: x.reviewer_id,
        reviewer: x.reviewer,
        month: x.month,
        count: 0,
        total: 0,
        escalated: 0,
      };
      e.count++;
      e.total += x.score;
      if (x.escalate) e.escalated++;
      by.set(k, e);
    }
    return {
      groups: [...by.values()].map((e) => ({
        reviewerId: e.reviewerId,
        reviewer: e.reviewer,
        month: e.month,
        count: e.count,
        averageScore: Math.round((e.total / e.count) * 10) / 10,
        escalated: e.escalated,
      })),
      rows: rows.map((x) => ({
        id: x.id,
        reviewer: x.reviewer,
        month: x.month,
        score: x.score,
        escalate: x.escalate,
        note: x.note,
        auditId: x.audit_id,
      })),
    };
  }
}
