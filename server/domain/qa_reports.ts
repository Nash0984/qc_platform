// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file QA error rates by office, unit and worker with a monthly trend, and errors grouped by cause.
 * @module domain/qa_reports
 * @see X-2.3; X-2.5
 * @remarks
 * Data handled: counts and rates only, grouped by office, supervisor unit and worker reference; no client data.
 * Access: sample:manage (people only); denials are audited.
 */
import { z } from "zod";
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { stageMarks } from "./stages.js";

export interface Rate {
  key: string;
  reviews: number;
  withError: number;
  errors: number;
  rate: number | null;
}
const Range = z
  .object({
    from: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .optional(),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .optional(),
  })
  .strict();

/** Groups finished reviews and counts those with at least one recorded error. A group with no finished reviews has no rate, never zero. */
export function rates(
  rows: { key: string; hasError: boolean; errors: number }[],
): Rate[] {
  const m = new Map<string, Rate>();
  for (const r of rows) {
    const g = m.get(r.key) ?? {
      key: r.key,
      reviews: 0,
      withError: 0,
      errors: 0,
      rate: null,
    };
    g.reviews++;
    if (r.hasError) g.withError++;
    g.errors += r.errors;
    m.set(r.key, g);
  }
  return [...m.values()]
    .map((g) => ({ ...g, rate: g.reviews ? g.withError / g.reviews : null }))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export class QaReportService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  /** An error rate is errors found over finished QA reviews. "Locality" and "office" are the same field in this build: the office on the QA case. */
  async report(p: Principal, query: unknown) {
    if (p.kind !== "human" || !this.policy.has(p, "sample:manage")) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "qa.report",
        resourceType: "qa",
        outcome: "deny",
        detail: { reason: "requires sample:manage as a person" },
      });
      throw new DomainError(
        "forbidden",
        "You do not have permission to read QA reports",
        403,
      );
    }
    const r = Range.parse(query);
    const done = stageMarks(this.cfg).cleared;
    const rows = await q<{
      period: string;
      worker_ref: string;
      office: string;
      unit: string;
      errors: number;
    }>(
      this.db,
      `SELECT v.period, v.worker_ref, c.office, COALESCE(s.display_name, 'No unit') AS unit,
        (SELECT count(*)::int FROM qa_errors e WHERE e.review_id=v.id) AS errors
      FROM qa_reviews v JOIN cases c ON c.id=v.case_id LEFT JOIN users u ON u.id=v.reviewer_id LEFT JOIN users s ON s.id=u.supervisor_id
      WHERE v.agency_id=$1 AND c.stage>=$2 AND ($3::text IS NULL OR v.period>=$3) AND ($4::text IS NULL OR v.period<=$4)`,
      [this.cfg.agencyId, done, r.from ?? null, r.to ?? null],
    );
    const by = (key: (x: (typeof rows)[number]) => string) =>
      rates(
        rows.map((x) => ({
          key: key(x),
          hasError: x.errors > 0,
          errors: x.errors,
        })),
      );
    const causes = await q<{ cause: string; n: number }>(
      this.db,
      `SELECT k.name AS cause, count(*)::int AS n FROM qa_errors e JOIN qa_causes k ON k.id=e.cause_id JOIN qa_reviews v ON v.id=e.review_id
      WHERE e.agency_id=$1 AND ($2::text IS NULL OR v.period>=$2) AND ($3::text IS NULL OR v.period<=$3) GROUP BY k.name ORDER BY n DESC, k.name`,
      [this.cfg.agencyId, r.from ?? null, r.to ?? null],
    );
    return {
      overall: by(() => "All")[0] ?? null,
      byOffice: by((x) => x.office),
      byUnit: by((x) => x.unit),
      byWorker: by((x) => x.worker_ref),
      trend: by((x) => x.period),
      byCause: causes,
    };
  }
}
