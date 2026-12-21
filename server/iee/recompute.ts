// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Recomputes every case in a loaded extract with the platform's own engine and State rules (the Z3 solver decides each allotment, and the evaluator's steps must agree), compares it with the agency's certified allotment, and keeps each run as append-only rows; a run can be resumed, and a rerun adds a new run rather than replacing an old one.
 * @module iee/recompute
 * @see docs/IEE_ADAPTERS_DESIGN.md; server/db/schema.sql
 * @remarks
 * Data handled: keyed case digests and whole-cent amounts, including earned and unearned income (recomputed and agency-certified); never names, case numbers or addresses.
 * Access: iee:load to run or resume (qc_director), iee:read to read results; every refusal is audited. The agency figure is only compared, never an input.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "../domain/errors.js";
import { calc, decide, type Inputs } from "../domain/calc.js";
import { RuleError } from "../rules/types.js";
import { loadRuleSet } from "../rules/store.js";
import { QcRules } from "../domain/qc_rules.js";
import { caseSchema } from "./canonical.js";
import { compareAllotment } from "./case_for_recompute.js";
import { withStateParameters } from "./parameters.js";

export interface RunRow {
  id: string;
  extractId: string;
  stateCode: string;
  sampleMonth: string;
  nCases: number;
  done: number;
  complete: boolean;
  runAt: string;
  counts: Record<string, number>;
}
const BATCH = 200;

export class IeeRecompute {
  private policy: Policy;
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
      resourceType: "iee_recompute",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private canRun = (p: Principal) =>
    p.kind === "human" && this.policy.has(p, "iee:load");
  private canRead = (p: Principal) =>
    p.kind === "human" && this.policy.has(p, "iee:read");

  /** Starts a new run over every case of the extract, then works through it. */
  async start(
    p: Principal,
    extractId: string,
    stateCode: string,
    sampleMonth: string,
  ): Promise<RunRow> {
    if (!this.canRun(p))
      return this.deny(p, "iee.recompute", "no permission to run a recompute");
    if (!/^[A-Za-z]{2}$/.test(stateCode))
      throw new DomainError("invalid", "Give the two-letter State code", 400);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(sampleMonth))
      throw new DomainError("invalid", "Give the sample month as YYYY-MM", 400);
    const ex = await one<{
      id: string;
      agency_id: string;
      source_label: string;
      mapping_id: string;
      mapping_version: number;
      files_sha256: string;
      n_cases: number;
      n_rejects: number;
      loaded_by: string;
      loaded_at: Date;
    }>(this.db, "SELECT * FROM iee_extracts WHERE id=$1 AND agency_id=$2", [
      extractId,
      this.cfg.agencyId,
    ]);
    if (!ex) throw new DomainError("not_found", "No such extract", 404);
    const state = stateCode.toUpperCase();
    const reg = await one<{ state_code: string }>(
      this.db,
      "SELECT state_code FROM iee_mappings WHERE agency_id=$1 AND status IN ('active','superseded') AND (mapping::jsonb->>'id')=$2 AND (mapping::jsonb->>'version')::int=$3 LIMIT 1",
      [this.cfg.agencyId, ex.mapping_id, ex.mapping_version],
    );
    if (reg && reg.state_code !== state)
      throw new DomainError(
        "state_mismatch",
        `This extract was read under ${reg.state_code}'s mapping, not ${state}'s`,
        409,
      );
    await this.assertRulesInForce(p, extractId, state, sampleMonth);
    const id = randomUUID();
    await this.db
      .transaction(async (tx) => {
        await tx.query(
          "INSERT INTO iee_recompute_runs (id, agency_id, extract_id, state_code, sample_month, n_cases, run_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
          [
            id,
            this.cfg.agencyId,
            extractId,
            state,
            sampleMonth,
            ex.n_cases,
            p.id,
          ],
        );
        return this.audit.appendIn(tx, {
          actorId: p.id,
          actorRoles: p.roles,
          action: "iee.recompute.start",
          resourceType: "iee_recompute",
          resourceId: id,
          outcome: "success",
          detail: { extract: extractId, state, sampleMonth, cases: ex.n_cases },
        });
      })
      .then((n) => {
        n();
      });
    return this.resume(p, id);
  }

  /**
   * Refuses, loudly and on the audit trail, when the platform has no rules to recompute with for this State and month: no federal benefit rules in force,
   * or no State-layer rules at all (options, waivers, allowances, certification rules). Nothing is computed and no run is recorded.
   */
  private async assertRulesInForce(
    p: Principal,
    extractId: string,
    state: string,
    sampleMonth: string,
  ): Promise<void> {
    const rulesInForceOn = `${sampleMonth}-01`;
    const missing: string[] = [];
    const rs = await loadRuleSet(this.db);
    const probe = {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    } as Inputs;
    try {
      calc(probe, {
        rules: rs,
        scope: { rulesInForceOn, jurisdiction: state },
        enforceTier: false,
      });
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      missing.push("federal benefit rules");
    }
    const stateRules = rs
      .all()
      .filter(
        (r) =>
          r.jurisdiction === state &&
          r.status === "active" &&
          r.effective.from <= rulesInForceOn &&
          (!r.effective.to || rulesInForceOn <= r.effective.to),
      );
    if (!stateRules.length) missing.push(`${state} State rules`);
    if (!missing.length) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "iee.recompute.start",
      resourceType: "iee_recompute",
      outcome: "deny",
      detail: { extract: extractId, state, sampleMonth, missing },
    });
    throw new DomainError(
      "no_rules_in_force",
      `Nothing was computed: the platform has no ${missing.join(" and no ")} in force for ${sampleMonth}. Enter and approve them for that month first`,
      409,
    );
  }

  /** Computes whichever cases of the run have no result yet, in batches; safe to call again after an interruption. */
  async resume(p: Principal, runId: string): Promise<RunRow> {
    if (!this.canRun(p))
      return this.deny(p, "iee.recompute", "no permission to run a recompute");
    const run = await one<{
      id: string;
      agency_id: string;
      extract_id: string;
      state_code: string;
      sample_month: string;
      n_cases: number;
      run_by: string;
      run_at: Date;
    }>(
      this.db,
      "SELECT * FROM iee_recompute_runs WHERE id=$1 AND agency_id=$2",
      [runId, this.cfg.agencyId],
    );
    if (!run) throw new DomainError("not_found", "No such run", 404);
    const rules = await QcRules.fromDb(
      this.db,
      run.state_code,
      this.cfg.solverTimeoutMs,
    );
    const ctx = rules.context(run.sample_month);
    for (;;) {
      const todo = await q<{ case_key: string; canonical: string }>(
        this.db,
        "SELECT c.case_key, c.canonical FROM iee_cases c WHERE c.extract_id=$1 AND NOT EXISTS (SELECT 1 FROM iee_recompute_results r WHERE r.run_id=$2 AND r.case_key=c.case_key) ORDER BY c.case_key LIMIT $3",
        [run.extract_id, runId, BATCH],
      );
      if (!todo.length) break;
      await this.db.transaction(async (tx) => {
        for (const t of todo) {
          let status = "error",
            rec: number | null = null,
            ag: number | null = null,
            diff: number | null = null,
            detail: string | null = null;
          try {
            const c = withStateParameters(
              caseSchema.parse(JSON.parse(t.canonical)),
              ctx,
            );
            // Z3 decides the correct allotment; the evaluator's steps must agree (domain/calc decide).
            const { result: r } = await decide(ctx, (z) =>
              compareAllotment(c, (i) => calc(i, z).allot),
            );
            status = r.status;
            if (r.status === "unavailable") detail = r.needs.join(",");
            else {
              rec = r.recomputedCents;
              ag = r.agencyCents;
              diff = r.differenceCents;
            }
          } catch (e) {
            detail = e instanceof Error ? e.message.slice(0, 300) : "unknown";
          }
          await tx.query(
            "INSERT INTO iee_recompute_results (id, run_id, case_key, status, recomputed_cents, agency_cents, difference_cents, detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (run_id, case_key) DO NOTHING",
            [randomUUID(), runId, t.case_key, status, rec, ag, diff, detail],
          );
        }
      });
    }
    return this.shape(run);
  }

  private async shape(run: {
    id: string;
    extract_id: string;
    state_code: string;
    sample_month: string;
    n_cases: number;
    run_at: Date;
  }): Promise<RunRow> {
    const rows = await q<{
      status: "match" | "variance" | "unavailable" | "error";
      n: number;
    }>(
      this.db,
      "SELECT status, count(*)::int n FROM iee_recompute_results WHERE run_id=$1 GROUP BY status",
      [run.id],
    );
    const counts = Object.fromEntries(rows.map((r) => [r.status, r.n]));
    const done = rows.reduce((a, r) => a + r.n, 0);
    return {
      id: run.id,
      extractId: run.extract_id,
      stateCode: run.state_code,
      sampleMonth: run.sample_month,
      nCases: run.n_cases,
      done,
      complete: done >= run.n_cases,
      runAt: new Date(run.run_at).toISOString(),
      counts,
    };
  }

  async runs(p: Principal, extractId: string): Promise<RunRow[]> {
    if (!this.canRead(p))
      return this.deny(
        p,
        "iee.recompute.read",
        "no permission to read recompute runs",
      );
    const rows = await q<{
      id: string;
      agency_id: string;
      extract_id: string;
      state_code: string;
      sample_month: string;
      n_cases: number;
      run_by: string;
      run_at: Date;
    }>(
      this.db,
      "SELECT * FROM iee_recompute_runs WHERE extract_id=$1 AND agency_id=$2 ORDER BY run_at DESC, id",
      [extractId, this.cfg.agencyId],
    );
    return Promise.all(rows.map((r) => this.shape(r)));
  }

  /** Variances and cases that could not be recomputed come first; matches are counted, not listed. */
  async results(
    p: Principal,
    runId: string,
  ): Promise<
    {
      caseKey: string;
      status: string;
      recomputedCents: number | null;
      agencyCents: number | null;
      differenceCents: number | null;
      detail: string | null;
    }[]
  > {
    if (!this.canRead(p))
      return this.deny(
        p,
        "iee.recompute.read",
        "no permission to read recompute runs",
      );
    const rows = await q<{
      id: string;
      run_id: string;
      case_key: string;
      status: "match" | "variance" | "unavailable" | "error";
      recomputed_cents: number | null;
      agency_cents: number | null;
      difference_cents: number | null;
      detail: string | null;
    }>(
      this.db,
      "SELECT r.* FROM iee_recompute_results r JOIN iee_recompute_runs u ON u.id=r.run_id WHERE r.run_id=$1 AND u.agency_id=$2 AND r.status<>'match' ORDER BY r.status, abs(coalesce(r.difference_cents,0)) DESC, r.case_key LIMIT 1000",
      [runId, this.cfg.agencyId],
    );
    return rows.map((r) => ({
      caseKey: r.case_key,
      status: r.status,
      recomputedCents: r.recomputed_cents,
      agencyCents: r.agency_cents,
      differenceCents: r.difference_cents,
      detail: r.detail,
    }));
  }
}
