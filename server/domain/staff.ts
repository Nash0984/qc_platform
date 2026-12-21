// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reviewer grades, the assignment workload view, and the periodic access-review report of users, roles and last sign-in.
 * @module domain/staff
 * @see DE-1.2; DE-1.4; DE-8.3
 * @remarks
 * Data handled: staff names and email addresses (personnel data, not client data), stored in the clear in the users table; access report is audited.
 * Access: `user:admin` or `case:assign` to set grades (supervisors only for their own unit, nobody for themselves, because a grade can widen case reads under `gradeReads`); `case:assign` or `case:read:state` for workload, which lists the people whose role holds `case:work:assigned`; `audit:read` or `user:admin` for the access report.
 */
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";

export class StaffService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "user",
      resourceId: undefined,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  grades() {
    return this.cfg.grades;
  }

  async setGrade(
    p: Principal,
    userId: string,
    grade: string | null,
  ): Promise<void> {
    if (
      p.kind !== "human" ||
      !(this.policy.has(p, "user:admin") || this.policy.has(p, "case:assign"))
    )
      return this.deny(p, "user.grade", "no permission to set reviewer grades");
    if (grade !== null && !this.cfg.grades.includes(grade))
      throw new DomainError(
        "bad_grade",
        `Grade must be one of: ${this.cfg.grades.join(", ") || "(none set for this state)"}`,
        400,
      );
    const u = await one<{ id: string; supervisor_id: string | null }>(
      this.db,
      "SELECT id, supervisor_id FROM users WHERE id=$1 AND agency_id=$2",
      [userId, this.cfg.agencyId],
    );
    if (!u) throw new DomainError("not_found", "User not found", 404);
    // A grade can open other reviewers' cases (DQ-1, gradeReads), so nobody sets their own.
    if (userId === p.id)
      return this.deny(p, "user.grade", "you cannot set your own grade");
    // A supervisor may grade only the reviewers in their own unit; an administrator may grade anyone.
    if (!this.policy.has(p, "user:admin") && u.supervisor_id !== p.id)
      return this.deny(p, "user.grade", "this reviewer is not in your unit");
    await this.db.query("UPDATE users SET grade=$2 WHERE id=$1", [
      userId,
      grade,
    ]);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "user.grade",
      resourceType: "user",
      resourceId: userId,
      outcome: "success",
      detail: { grade },
    });
  }

  /** Each reviewer's open cases by stage, with their grade. Counts come from the same case rows the case list reads. */
  async workload(p: Principal, grade?: string) {
    const all =
      p.kind === "human" &&
      (this.policy.has(p, "case:read:state") ||
        this.policy.has(p, "user:admin"));
    if (p.kind !== "human" || !(all || this.policy.has(p, "case:assign")))
      return this.deny(
        p,
        "staff.workload",
        "no permission to view assignments",
      );
    const rows = await q<{
      id: string;
      name: string;
      grade: string | null;
      stage: number | null;
      n: number;
    }>(
      this.db,
      `
      SELECT u.id, u.display_name AS name, u.grade, c.stage, count(c.id)::int AS n
      FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role_id = ANY($2)
      LEFT JOIN cases c ON c.reviewer_id=u.id AND c.agency_id=u.agency_id AND c.transmitted_at IS NULL
      WHERE u.agency_id=$1 AND u.status='active' AND ($3::text IS NULL OR u.grade=$3) AND ($4 OR u.supervisor_id=$5)
      GROUP BY u.id, u.display_name, u.grade, c.stage ORDER BY u.display_name`,
      [
        this.cfg.agencyId,
        Object.entries(this.cfg.roles)
          .filter(([, r]) => r.permissions.includes("case:work:assigned"))
          .map(([id]) => id),
        grade ?? null,
        all,
        p.id,
      ],
    );
    interface Row {
      id: string;
      name: string;
      grade: string | null;
      byStage: Record<string, number>;
      open: number;
    }
    const by = new Map<string, Row>();
    for (const r of rows) {
      const e: Row = by.get(r.id) ?? {
        id: r.id,
        name: r.name,
        grade: r.grade,
        byStage: {},
        open: 0,
      };
      if (r.stage !== null) {
        e.byStage[this.cfg.workflow.stages[r.stage] ?? `Stage ${r.stage}`] =
          r.n;
        e.open += r.n;
      }
      by.set(r.id, e);
    }
    return [...by.values()];
  }

  /** Every user, their roles, status and last sign-in, for the periodic access review. */
  async accessReport(p: Principal) {
    if (
      p.kind !== "human" ||
      !(this.policy.has(p, "audit:read") || this.policy.has(p, "user:admin"))
    )
      return this.deny(
        p,
        "staff.access_report",
        "no permission to run the access review",
      );
    const rows = await q<{
      id: string;
      email: string;
      name: string;
      status: "active" | "disabled" | "pending";
      kind: "human" | "service";
      grade: string | null;
      roles: string;
      lastSignIn: Date | null;
    }>(
      this.db,
      `
      SELECT u.id, u.email, u.display_name AS name, u.status, u.kind, u.grade,
        COALESCE((SELECT string_agg(role_id, ', ' ORDER BY role_id) FROM user_roles WHERE user_id=u.id), '') AS roles,
        (SELECT max(created_at) FROM sessions WHERE user_id=u.id AND stage='full') AS "lastSignIn"
      FROM users u WHERE u.agency_id=$1 ORDER BY u.display_name`,
      [this.cfg.agencyId],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "staff.access_report",
      resourceType: "user",
      resourceId: undefined,
      outcome: "success",
      detail: { users: rows.length },
    });
    return rows;
  }
}
