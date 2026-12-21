// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The daily list of cases flagged for likely errors before they reach QC: cases the recompute found different from the agency's amount, plus cases that match a flag rule the State set.
 * @module domain/qa_flags
 * @see X-2.6
 * @remarks
 * Data handled: keyed case digests and worker references from the latest eligibility-system extract, the household facts each flag rule tests (size, earned and unearned income and expense amounts in whole cents), and the reasons a case was flagged; the platform never holds the raw case number.
 * Access: sample:manage (people only) to read the list and manage rules; the daily job runs as the system. Cases in the QC sample list are never put on the list (domain/sampleWall).
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { sampledCaseKeys } from "./sample_wall.js";

/** The canonical fields a flag rule may test. Amounts are cents. */
export const FIELDS = [
  "householdSize",
  "earnedCents",
  "unearnedCents",
  "medicalCents",
  "dependentCareCents",
  "childSupportCents",
  "rentCents",
  "utilityCents",
  "monthsSinceCert",
  "recomputeDifferenceCents",
] as const;
const Rule = z
  .object({
    name: z.string().trim().min(3).max(100),
    field: z.enum(FIELDS),
    op: z.enum(["gt", "lt", "eq"]),
    value: z.number().int().min(-1_000_000_000).max(1_000_000_000),
  })
  .strict();

/** Does a rule hold for a value? A fact that is unavailable never matches: a gap is not a flag. */
export function matches(
  op: "gt" | "lt" | "eq",
  actual: number | null | undefined,
  value: number,
): boolean {
  if (actual === null || actual === undefined || Number.isNaN(actual))
    return false;
  return op === "gt"
    ? actual > value
    : op === "lt"
      ? actual < value
      : actual === value;
}
const factValue = (
  c:
    | Record<string, { ok?: boolean; value?: unknown } | undefined>
    | null
    | undefined,
  field: string,
): number | null => {
  const f = c?.[field];
  return f?.ok ? Number(f.value) : null;
};

export class QaFlagService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private caseKey: () => string,
    private announce?: (
      listId: string,
      date: string,
      n: number,
    ) => Promise<unknown>,
  ) {
    this.policy = new Policy(cfg);
  }

  private async need(p: Principal, action: string): Promise<void> {
    if (p.kind === "human" && this.policy.has(p, "sample:manage")) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "qa_flag",
      outcome: "deny",
      detail: { reason: "requires sample:manage as a person" },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to manage flagged cases",
      403,
    );
  }

  async rules(p: Principal) {
    await this.need(p, "qa.flags.rules.read");
    return q(
      this.db,
      "SELECT id, name, field, op, value::int AS value, enabled FROM qa_flag_rules WHERE agency_id=$1 ORDER BY name",
      [this.cfg.agencyId],
    );
  }
  async addRule(p: Principal, input: unknown): Promise<void> {
    await this.need(p, "qa.flags.rules.write");
    const b = Rule.parse(input);
    try {
      await this.db.query(
        "INSERT INTO qa_flag_rules (id,agency_id,name,field,op,value,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [randomUUID(), this.cfg.agencyId, b.name, b.field, b.op, b.value, p.id],
      );
    } catch (e) {
      if (e instanceof Error && /unique/i.test(e.message))
        throw new DomainError(
          "duplicate",
          "A rule with that name already exists",
          409,
        );
      throw e;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.flags.rules.write",
      resourceType: "qa_flag",
      outcome: "success",
      detail: { name: b.name, field: b.field, op: b.op, value: b.value },
    });
  }
  async setRuleEnabled(
    p: Principal,
    id: string,
    enabled: boolean,
  ): Promise<void> {
    await this.need(p, "qa.flags.rules.write");
    const r = await this.db.query(
      "UPDATE qa_flag_rules SET enabled=$3 WHERE id=$1 AND agency_id=$2 RETURNING id",
      [id, this.cfg.agencyId, enabled],
    );
    if (!r.rows.length)
      throw new DomainError("not_found", "Rule not found", 404);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.flags.rules.write",
      resourceType: "qa_flag",
      resourceId: id,
      outcome: "success",
      detail: { enabled },
    });
  }

  /** Builds the list for one day from the newest extract. Run daily by the system; a list already made from the same extract is kept. */
  async generate(
    today: string,
  ): Promise<{ listId: string; items: number; created: boolean } | null> {
    const ex = await one<{ id: string }>(
      this.db,
      "SELECT id FROM iee_extracts WHERE agency_id=$1 ORDER BY loaded_at DESC, id LIMIT 1",
      [this.cfg.agencyId],
    );
    if (!ex) return null;
    const had = await one<{ id: string; extract_id: string; n_items: number }>(
      this.db,
      "SELECT id, extract_id, n_items FROM qa_flag_lists WHERE agency_id=$1 AND list_date=$2",
      [this.cfg.agencyId, today],
    );
    if (had && had.extract_id === ex.id)
      return { listId: had.id, items: had.n_items, created: false };
    const rules = await q<{
      name: string;
      field:
        | "householdSize"
        | "earnedCents"
        | "unearnedCents"
        | "medicalCents"
        | "dependentCareCents"
        | "childSupportCents"
        | "rentCents"
        | "utilityCents"
        | "monthsSinceCert"
        | "recomputeDifferenceCents";
      op: "gt" | "lt" | "eq";
      value: number;
    }>(
      this.db,
      "SELECT name, field, op, value::int AS value FROM qa_flag_rules WHERE agency_id=$1 AND enabled",
      [this.cfg.agencyId],
    );
    const diff = new Map<string, number>();
    const run = await one<{ id: string }>(
      this.db,
      "SELECT id FROM iee_recompute_runs WHERE extract_id=$1 ORDER BY run_at DESC LIMIT 1",
      [ex.id],
    );
    if (run)
      for (const r of await q<{
        case_key: string;
        difference_cents: number | null;
      }>(
        this.db,
        "SELECT case_key, difference_cents FROM iee_recompute_results WHERE run_id=$1 AND status='variance'",
        [run.id],
      ))
        diff.set(r.case_key, Number(r.difference_cents));
    const wall = this.cfg.qcSafeguards?.sampleWallMonths;
    const sampled = await sampledCaseKeys(
      this.db,
      this.cfg.agencyId,
      this.caseKey(),
      this.cfg.accountManagement.workHours.timeZone,
      wall,
    );
    let skippedSampled = 0;
    const found = new Map<string, { worker: string; reasons: string[] }>();
    const add = (key: string, worker: string, why: string) => {
      const f = found.get(key) ?? { worker, reasons: [] };
      f.reasons.push(why);
      found.set(key, f);
    };
    for (const c of await q<{ case_key: string; canonical: string }>(
      this.db,
      "SELECT case_key, canonical FROM iee_cases WHERE extract_id=$1 AND agency_id=$2 ORDER BY case_key",
      [ex.id, this.cfg.agencyId],
    )) {
      if (sampled.has(c.case_key)) {
        skippedSampled++;
        continue;
      }
      const canon = JSON.parse(c.canonical);
      const worker = canon.workerRef || "unassigned";
      if (diff.has(c.case_key))
        add(
          c.case_key,
          worker,
          "The benefit amount this tool works out differs from the agency amount",
        );
      for (const r of rules) {
        const actual =
          r.field === "recomputeDifferenceCents"
            ? diff.has(c.case_key)
              ? Math.abs(diff.get(c.case_key)!)
              : null
            : factValue(canon, r.field);
        if (matches(r.op, actual, r.value)) add(c.case_key, worker, r.name);
      }
    }
    const id = had?.id ?? randomUUID();
    await this.db.transaction(async (tx) => {
      if (had) {
        await tx.query("DELETE FROM qa_flag_items WHERE list_id=$1", [id]);
        await tx.query(
          "UPDATE qa_flag_lists SET extract_id=$2, n_items=$3, generated_at=now() WHERE id=$1",
          [id, ex.id, found.size],
        );
      } else
        await tx.query(
          "INSERT INTO qa_flag_lists (id,agency_id,list_date,extract_id,n_items) VALUES ($1,$2,$3,$4,$5)",
          [id, this.cfg.agencyId, today, ex.id, found.size],
        );
      for (const [key, f] of found)
        await tx.query(
          "INSERT INTO qa_flag_items (id,list_id,case_key,worker_ref,reasons) VALUES ($1,$2,$3,$4,$5)",
          [randomUUID(), id, key, f.worker, JSON.stringify(f.reasons)],
        );
    });
    await this.audit.append({
      actorId: "system",
      actorRoles: [],
      action: "qa.flags.generate",
      resourceType: "qa_flag",
      resourceId: id,
      outcome: "success",
      detail: {
        date: today,
        extractId: ex.id,
        items: found.size,
        rules: rules.length,
        skippedSampled,
        sampleWallMonths: wall ?? "all",
      },
    });
    if (this.announce) await this.announce(id, today, found.size);
    return { listId: id, items: found.size, created: true };
  }

  /** A person may ask for today's list to be made now. */
  async generateAs(p: Principal, today: string) {
    await this.need(p, "qa.flags.generate");
    const r = await this.generate(today);
    if (!r)
      throw new DomainError(
        "no_extract",
        "No eligibility-system extract has been loaded",
        409,
      );
    return r;
  }

  async lists(p: Principal) {
    await this.need(p, "qa.flags.read");
    return q(
      this.db,
      'SELECT id, list_date::text AS date, n_items AS items, generated_at AS "generatedAt" FROM qa_flag_lists WHERE agency_id=$1 ORDER BY list_date DESC LIMIT 60',
      [this.cfg.agencyId],
    );
  }
  async list(p: Principal, listId: string) {
    await this.need(p, "qa.flags.read");
    const l = await one<{ id: string; date: string }>(
      this.db,
      "SELECT id, list_date::text AS date FROM qa_flag_lists WHERE id=$1 AND agency_id=$2",
      [listId, this.cfg.agencyId],
    );
    if (!l) throw new DomainError("not_found", "List not found", 404);
    const items = await q<{
      caseKey: string;
      workerRef: string;
      reasons: string;
    }>(
      this.db,
      'SELECT case_key AS "caseKey", worker_ref AS "workerRef", reasons FROM qa_flag_items WHERE list_id=$1 ORDER BY worker_ref, case_key',
      [listId],
    );
    return {
      ...l,
      items: items.map((i) => ({
        ...i,
        reasons: JSON.parse(i.reasons) as string[],
      })),
    };
  }
}
