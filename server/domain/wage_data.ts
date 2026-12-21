// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Wage data the State supplies, loaded three ways (a file a person uploads, an electronic feed from a State system, or one amount typed by a reviewer), kept by case, employer and month, and compared with the earned income on the case. A difference above the State's dollar threshold is flagged. Rows that cannot be loaded come back in a reject report.
 * @module domain/wage_data
 * @see X-6.4; X-6.5
 * @remarks
 * Data handled: case number, employer name, month and wage amount in cents. Kept by case id as plain text; protection is case checks, the audit log and the database. IRS or SSA rows are refused while the State has not confirmed the section S-4 handling rules.
 * Access: `wage:load` as a person for a file; `intake:wage` as a service for the feed; `doc:verify` as a person for one typed amount; case visibility to read. Flags are advice and change no finding. Denials are audited.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { DocumentService } from "./documents/service.js";
import type { IncomeService } from "./income.js";

const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Row = z
  .object({
    caseNumber: z.string().trim().min(1).max(60),
    employer: z.string().trim().min(2).max(120),
    periodMonth: Month,
    amountCents: z.number().int().min(0).max(100_000_000),
    dataSource: z.enum(["case", "irs", "ssa"]).default("case"),
  })
  .strict();
const Load = z.object({ rows: z.array(z.unknown()).min(1).max(5000) }).strict();
const One = z
  .object({
    employer: z.string().trim().min(2).max(120),
    periodMonth: Month,
    amountCents: z.number().int().min(0).max(100_000_000),
    dataSource: z.enum(["case", "irs", "ssa"]).default("case"),
  })
  .strict();

export class WageDataService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private docs: DocumentService,
    private income: IncomeService,
    private today: () => string,
  ) {}
  private get t() {
    return this.cfg.agencyId;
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
      resourceType: "wage_data",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to do this (" + why + ")",
      403,
    );
  }
  private async upsert(
    caseId: string,
    r: {
      employer: string;
      periodMonth: string;
      amountCents: number;
      dataSource: string;
    },
    route: string,
    batch: string | null,
    who: string,
  ) {
    await this.db.query(
      `INSERT INTO wage_records (id,agency_id,case_id,employer,period_month,amount_cents,data_source,load_route,batch_id,loaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (case_id,employer,period_month) DO UPDATE SET amount_cents=$6, data_source=$7, load_route=$8, batch_id=$9, loaded_by=$10, loaded_at=now()`,
      [
        randomUUID(),
        this.t,
        caseId,
        r.employer,
        r.periodMonth,
        r.amountCents,
        r.dataSource,
        route,
        batch,
        who,
      ],
    );
  }

  /** A file or a feed. People load files (wage:load); State systems use the feed (intake:wage). Bad rows are rejected with a reason and the rest load. */
  async load(p: Principal, input: unknown) {
    const route = p.kind === "service" ? "feed" : "file";
    const perm = route === "feed" ? "intake:wage" : "wage:load";
    if (!this.docs.policy.has(p, perm)) return this.deny(p, "wage.load", perm);
    const { rows } = Load.parse(input);
    const allowRestricted = await this.income.restrictedAllowed();
    const rejects: { row: number; reason: string }[] = [];
    let loaded = 0;
    const batch = randomUUID();
    for (const [i, raw] of rows.entries()) {
      const parsed = Row.safeParse(raw);
      if (!parsed.success) {
        rejects.push({
          row: i + 1,
          reason:
            "Row is not in the right form: " +
            parsed.error.issues
              .map((x) => x.path.join(".") + " " + x.message)
              .join("; "),
        });
        continue;
      }
      const r = parsed.data;
      if (r.dataSource !== "case" && !allowRestricted) {
        rejects.push({
          row: i + 1,
          reason:
            "IRS or SSA data is blocked until the agency confirms how it is handled",
        });
        continue;
      }
      const c = await one<{ id: string }>(
        this.db,
        "SELECT id FROM cases WHERE agency_id=$1 AND case_number=$2",
        [this.t, r.caseNumber],
      );
      if (!c) {
        rejects.push({ row: i + 1, reason: "No case with that case number" });
        continue;
      }
      await this.upsert(c.id, r, route, batch, p.id);
      loaded++;
    }
    await this.db.query(
      "INSERT INTO wage_batches (id,agency_id,load_route,rows_received,rows_loaded,rejects,loaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        batch,
        this.t,
        route,
        rows.length,
        loaded,
        JSON.stringify(rejects),
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "wage.load",
      resourceType: "wage_batch",
      resourceId: batch,
      outcome: "success",
      detail: {
        route,
        received: rows.length,
        loaded,
        rejected: rejects.length,
      },
    });
    return { batchId: batch, received: rows.length, loaded, rejects };
  }
  /** One amount typed by a reviewer for a case they can see. */
  async addOne(p: Principal, caseId: string, input: unknown) {
    if (!(p.kind === "human" && this.docs.policy.has(p, "doc:verify")))
      return this.deny(p, "wage.add", "doc:verify");
    await this.docs.caseFor(p, caseId, "wage.add");
    const b = One.parse(input);
    if (b.dataSource !== "case" && !(await this.income.restrictedAllowed()))
      throw new DomainError(
        "restricted_off",
        "IRS or SSA wage data cannot be entered until your agency confirms how that data is handled. An agency administrator turns this on under Document checks.",
        409,
      );
    await this.upsert(caseId, b, "reviewer", null, p.id);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "wage.add",
      resourceType: "wage_record",
      outcome: "success",
      detail: { caseId, periodMonth: b.periodMonth },
    });
  }

  /** The wage rows for a case and the comparison for the latest month: wage total against the case's earned income. No threshold set means nothing is flagged, and the answer says so. */
  async forCase(p: Principal, caseId: string) {
    await this.docs.caseFor(p, caseId, "wage.read");
    const all = await q<{
      employer: string;
      period_month: string;
      amount_cents: number;
      data_source: "case" | "irs" | "ssa";
      load_route: "file" | "feed" | "reviewer";
      loaded_at: Date;
    }>(
      this.db,
      "SELECT employer, period_month, amount_cents, data_source, load_route, loaded_at FROM wage_records WHERE agency_id=$1 AND case_id=$2 ORDER BY period_month DESC, employer",
      [this.t, caseId],
    );
    // While the IRS and SSA switch is off, rows that came from those sources are neither shown nor compared (X-6.5), even if they were loaded before it was turned off.
    const restricted = await this.income.restrictedAllowed();
    const recs = restricted ? all : all.filter((r) => r.data_source === "case");
    const hidden = all.length - recs.length;
    const thr = (
      await one<{ t: number | null }>(
        this.db,
        "SELECT wage_threshold_cents AS t FROM income_settings WHERE agency_id=$1",
        [this.t],
      )
    )?.t;
    const threshold: number | null =
      thr === null || thr === undefined ? null : Number(thr);
    const month: string | null = recs[0]?.period_month ?? null;
    const wage = month
      ? recs
          .filter((r) => r.period_month === month)
          .reduce((n, r) => n + Number(r.amount_cents), 0)
      : null;
    const earned = Number(
      (await one<{ s: number }>(
        this.db,
        "SELECT COALESCE(SUM(amount_cents),0) AS s FROM income_sources WHERE agency_id=$1 AND case_id=$2 AND kind='earned'",
        [this.t, caseId],
      ))!.s,
    );
    const diff =
      wage === null || wage === undefined ? null : Math.abs(wage - earned);
    return {
      hiddenRestrictedRows: hidden,
      records: recs.map((r) => ({
        employer: r.employer,
        periodMonth: r.period_month,
        amountCents: Number(r.amount_cents),
        dataSource: r.data_source,
        route: r.load_route,
        loadedAt: r.loaded_at,
      })),
      comparison:
        month === null || month === undefined
          ? null
          : {
              periodMonth: month,
              wageCents: wage,
              earnedCents: earned,
              differenceCents: diff,
              thresholdCents: threshold,
              thresholdSet: threshold !== null && threshold !== undefined,
              flagged:
                threshold !== null &&
                threshold !== undefined &&
                diff! > threshold,
            },
    };
  }
  async batches(p: Principal) {
    if (!this.docs.policy.has(p, "wage:load"))
      return this.deny(p, "wage.batches", "wage:load");
    return (
      await q<{
        id: string;
        load_route: string;
        rows_received: number;
        rows_loaded: number;
        rejects: string;
        loaded_at: Date;
      }>(
        this.db,
        "SELECT id, load_route, rows_received, rows_loaded, rejects, loaded_at FROM wage_batches WHERE agency_id=$1 ORDER BY loaded_at DESC LIMIT 20",
        [this.t],
      )
    ).map((b) => ({
      id: b.id,
      route: b.load_route,
      received: Number(b.rows_received),
      loaded: Number(b.rows_loaded),
      rejects: JSON.parse(b.rejects),
      loadedAt: b.loaded_at,
    }));
  }
}
