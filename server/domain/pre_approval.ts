// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Extra checks before approval: while the Recheck flagged cases list settings approved at gate HG-10 are on, runs each published per-element rule list whose own approved setting is on and that has passing evidence over the extract of cases still waiting for approval, keeps one flag per case and FNS 380-1 element, shows the note to the people who work, support or answer calls about those cases, and records what the worker did about each flag.
 * @module domain/pre_approval
 * @see docs/PRE_APPROVAL_CHECKS.md; 7 CFR 273.2; docs/M-25-21_DETERMINATION.md
 * @remarks
 * Data handled: keyed case digests, worker references, offices and element codes from the eligibility-system extract; never names, case numbers, addresses or figures. A case number typed for a lookup is turned into its digest and not kept.
 * Access: preapproval:read (a worker sees flags on their own cases, a supervisor on their team's, county and call center staff on their office's) and preapproval:record (a worker or supervisor records what was done). The run is started by a job. No QC role holds either permission. This file reads the QC sample list only through domain/sampleWall, to leave sampled cases out of every run, and never writes it. It reads the Recheck flagged cases list settings in force and the stored evidence for each element list through domain/second_look_settings and domain/second_look_evidence, and writes neither; an emergency off stops every run and hides earlier flags. It never reads case due dates, documents, letters or the review queue. A flag is advice: nothing here can hold up an approval or move the 30-day clock.
 */
import { sampledCaseKeys } from "./sample_wall.js";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { calc } from "./calc.js";
import { QcRules } from "./qc_rules.js";
import { caseSchema } from "../iee/canonical.js";
import { caseKeyOf } from "../iee/mapping.js";
import { toCertFacts, toInputs } from "../iee/case_for_recompute.js";
import { withStateParameters } from "../iee/parameters.js";
import { secondLookFeatures } from "./second_look_features.js";
import {
  indexRules,
  secondLookIndexed,
  SECOND_LOOK_DIR,
} from "./second_look_rules.js";
import {
  loadElementLists,
  type DeliveredElementList,
} from "./second_look_elements.js";
import { loadSecondLookModel } from "./second_look_service.js";
import { SecondLookSettingsService } from "./second_look_settings.js";
import { plainRule } from "./second_look_plain.js";
import { todayYmd } from "./deadlines.js";

export const OUTCOMES = [
  "checked_no_change",
  "checked_fixed",
  "not_needed",
] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABEL: Record<Outcome, string> = {
  checked_no_change: "Checked, no change needed",
  checked_fixed: "Checked and fixed",
  not_needed: "Not needed",
};
const Respond = z
  .object({
    flagId: z.string().uuid(),
    outcome: z.enum(OUTCOMES),
    reason: z.string().trim().max(500).optional(),
  })
  .strict();

type Scope =
  | { kind: "all" }
  | { kind: "self"; ref: string }
  | { kind: "team"; ref: string }
  | { kind: "office"; office: string };

export interface FlagView {
  id: string;
  element: { code: string; name: string };
  model: {
    id: string;
    version: string;
    listFile: string;
    sha256: string;
    program: "SNAP";
    scope: "element";
  };
  /** The rules that fired, in plain words. */
  why: string[];
  response: {
    outcome: Outcome;
    label: string;
    reason: string | null;
    at: string;
  } | null;
}
export interface CaseItem {
  /** First 12 characters of the case digest: a handle to match against a lookup, not the case number. */
  caseCode: string;
  /** Shown to a supervisor only. */
  workerRef?: string;
  flags: FlagView[];
}
export interface PreApprovalView {
  /** When the cases were last checked. Null when no check has run. */
  checkedAt: string | null;
  /** Checks made with test data are not evidence of anything. */
  practiceData: boolean;
  /** Cases the lists could not be applied to in the last run. They are not clear: they were not checked. */
  uncheckedCases: number;
  items: CaseItem[];
  /** A supervisor's counts per element, with no counts per person. */
  summary?: { code: string; name: string; flagged: number; answered: number }[];
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
/** One flag from `PreApprovalService.SELECT`, with the latest response to it. */
interface FlagRow {
  id: string;
  case_key: string;
  worker_ref: string | null;
  element_code: string;
  element_name: string;
  list_file: string;
  list_sha256: string;
  fired_ranks: string;
  outcome: Outcome | null;
  reason: string | null;
  responded_at: Date | null;
}
const asView = (
  rows: FlagRow[],
  dir: string,
  withWorker: boolean,
): CaseItem[] => {
  const models = new Map<string, ReturnType<typeof loadSecondLookModel>>();
  const modelFor = (file: string, digest: string) => {
    try {
      if (!models.has(file))
        models.set(file, loadSecondLookModel(file, dir, ["core", "buffer"]));
      const model = models.get(file)!;
      if (model.list.fileSha256 !== digest) throw new Error("digest mismatch");
      return model;
    } catch {
      throw new DomainError(
        "preapproval_model_unavailable",
        "The saved suggestions do not match an available approved model. Ask an administrator to verify the model and run the checks again.",
        409,
      );
    }
  };
  const byCase = new Map<string, CaseItem>();
  for (const r of rows) {
    const item = byCase.get(r.case_key) ?? {
      caseCode: String(r.case_key).slice(0, 12),
      ...(withWorker && r.worker_ref ? { workerRef: r.worker_ref } : {}),
      flags: [],
    };
    const model = modelFor(r.list_file, r.list_sha256);
    const fired = JSON.parse(r.fired_ranks) as number[];
    const rules = new Map(
      model.list.rules.map((rule) => [rule.rank, plainRule(rule)]),
    );
    if (fired.some((rank) => !rules.has(rank)))
      throw new DomainError(
        "preapproval_model_unavailable",
        "A saved suggestion cannot be explained by its recorded model. Ask an administrator to run the checks again.",
        409,
      );
    item.flags.push({
      id: r.id,
      element: { code: r.element_code, name: r.element_name },
      model: {
        id: model.id,
        version: model.version,
        listFile: model.listFile,
        sha256: r.list_sha256,
        program: "SNAP",
        scope: "element",
      },
      why: fired.map((rank) => rules.get(rank)!),
      response: r.outcome
        ? {
            outcome: r.outcome,
            label: OUTCOME_LABEL[r.outcome],
            reason: r.reason ?? null,
            at: new Date(r.responded_at!).toISOString(),
          }
        : null,
    });
    byCase.set(r.case_key, item);
  }
  return [...byCase.values()];
};

export class PreApprovalService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private caseKey: () => string,
    private dir: string = SECOND_LOOK_DIR,
  ) {
    this.policy = new Policy(cfg);
  }

  // ---------- the run ----------

  /**
   * Checks the newest extract that holds cases waiting for approval against every published element list. Runs as a job.
   * Does nothing unless the State turned it on and named the extract, the Recheck flagged cases list settings approved at gate HG-10 are on (an emergency off stops every run), and at least one published element list has passing evidence.
   * An element list is used only when stored evidence (back-test, hold-out and fairness) for that file passes every promotion gate, scored the file's current digest with the running scoring code, and is not too old. A list without it is left out.
   * The same extract with the same lists is checked once. A case the lists cannot be applied to is counted as unchecked, never as clear.
   */
  async generate(
    runBy = "system",
    now = new Date(),
  ): Promise<{
    runId: string;
    created: boolean;
    flags: number;
    unchecked: number;
  } | null> {
    const pa = this.cfg.preApproval;
    if (!pa?.enabled) return null;
    const state = this.cfg.brand.jurisdictionId;
    if (!state)
      throw new DomainError(
        "no_state",
        "Name the State in the deployment settings before extra checks can run.",
        409,
      );
    const ex = await one<{ id: string }>(
      this.db,
      "SELECT id FROM iee_extracts WHERE agency_id=$1 AND source_label=$2 ORDER BY loaded_at DESC, id LIMIT 1",
      [this.cfg.agencyId, pa.sourceLabel],
    );
    if (!ex) return null;
    const approved = await this.approvedModels(now);
    if (!approved) return null;
    const { lists, digest } = approved;
    const had = await one<{ id: string; n_flags: number; n_unchecked: number }>(
      this.db,
      "SELECT id, n_flags, n_unchecked FROM preapproval_runs WHERE agency_id=$1 AND extract_id=$2 AND lists_sha256=$3",
      [this.cfg.agencyId, ex.id, digest],
    );
    if (had)
      return {
        runId: had.id,
        created: false,
        flags: had.n_flags,
        unchecked: had.n_unchecked,
      };

    const ctx = (
      await QcRules.fromDb(
        this.db,
        state.toUpperCase(),
        this.cfg.solverTimeoutMs,
      )
    ).context(
      todayYmd(this.cfg.accountManagement.workHours.timeZone, now).slice(0, 7),
    );
    const indexed = lists.map((l) => ({
      l,
      idx: indexRules(l.list, approved.roles[l.code]),
    }));
    const offices = new Map<string, string>();
    for (const u of await q<{ staff_ref: string; office: string }>(
      this.db,
      "SELECT staff_ref, office FROM users WHERE agency_id=$1 AND staff_ref IS NOT NULL AND office IS NOT NULL",
      [this.cfg.agencyId],
    ))
      offices.set(u.staff_ref, u.office);

    const runId = randomUUID();
    const flags: unknown[][] = [];
    let nCases = 0,
      unchecked = 0;
    const flaggedCases = new Set<string>();
    // Cases in the QC sample are never checked, so no flag points staff at them (domain/sampleWall).
    const wall = this.cfg.qcSafeguards?.sampleWallMonths;
    const sampled = await sampledCaseKeys(
      this.db,
      this.cfg.agencyId,
      this.caseKey(),
      this.cfg.accountManagement.workHours.timeZone,
      wall,
      now,
    );
    let skippedSampled = 0;
    for (let last = ""; ;) {
      const page = await q<{ case_key: string; canonical: string }>(
        this.db,
        "SELECT case_key, canonical FROM iee_cases WHERE extract_id=$1 AND agency_id=$2 AND case_key > $3 ORDER BY case_key LIMIT 500",
        [ex.id, this.cfg.agencyId, last],
      );
      if (!page.length) break;
      last = page[page.length - 1].case_key;
      for (const row of page) {
        if (sampled.has(row.case_key)) {
          skippedSampled++;
          continue;
        }
        nCases++;
        let canon;
        try {
          canon = withStateParameters(
            caseSchema.parse(JSON.parse(row.canonical)),
            ctx,
          );
        } catch {
          unchecked++;
          continue;
        }
        // The lists were learned from SNAP cases only (X-16.6), so any other program is not checked.
        const inputs = toInputs(canon);
        if (canon.program.trim().toUpperCase() !== "SNAP" || !inputs.ok) {
          unchecked++;
          continue;
        }
        let result;
        try {
          result = calc(inputs.value, ctx);
        } catch {
          unchecked++;
          continue;
        }
        const f = secondLookFeatures({
          ew: inputs.value,
          result,
          cert: toCertFacts(canon),
        });
        let evaluated = 0;
        for (const { l, idx } of indexed) {
          const s = secondLookIndexed(idx, f);
          if (s.status !== "unavailable") evaluated++;
          if (s.status !== "flagged") continue;
          flaggedCases.add(row.case_key);
          flags.push([
            randomUUID(),
            this.cfg.agencyId,
            runId,
            row.case_key,
            canon.workerRef ?? null,
            canon.workerRef ? (offices.get(canon.workerRef) ?? null) : null,
            l.code,
            l.name,
            l.file,
            l.list.fileSha256,
            JSON.stringify(s.firedRanks),
          ]);
        }
        if (evaluated === 0) unchecked++;
      }
    }
    const provenance = lists.some((l) => l.provenance === "seeded")
      ? "seeded"
      : "real";
    const done = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO preapproval_runs (id, agency_id, extract_id, lists_sha256, n_lists, n_cases, n_unchecked, n_flagged_cases, n_flags, provenance, run_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          runId,
          this.cfg.agencyId,
          ex.id,
          digest,
          lists.length,
          nCases,
          unchecked,
          flaggedCases.size,
          flags.length,
          provenance,
          runBy,
        ],
      );
      for (const f of flags)
        await tx.query(
          "INSERT INTO preapproval_flags (id, agency_id, run_id, case_key, worker_ref, office, element_code, element_name, list_file, list_sha256, fired_ranks) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
          f,
        );
      return this.audit.appendIn(tx, {
        actorId: runBy,
        actorRoles: [],
        action: "preapproval.run",
        resourceType: "preapproval_run",
        resourceId: runId,
        outcome: "success",
        detail: {
          extract: ex.id,
          lists: lists.length,
          cases: nCases,
          unchecked,
          skippedSampled,
          sampleWallMonths: wall ?? "all",
          flaggedCases: flaggedCases.size,
          flags: flags.length,
          provenance,
        },
      });
    });
    done();
    return { runId, created: true, flags: flags.length, unchecked };
  }

  // ---------- who sees what ----------

  private async deny(
    p: Principal,
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "preapproval_flag",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  private async scopeOf(
    p: Principal,
    perm: string,
    action: string,
  ): Promise<Scope> {
    if (this.policy.isSoftwareOwner(p)) return { kind: "all" };
    if (p.kind !== "human" || !this.policy.has(p, perm))
      return this.deny(
        p,
        action,
        "You do not have permission to see extra checks before approval.",
      );
    const staff = this.policy.staffScope(p);
    if (staff) {
      if (!p.staffRef)
        throw new DomainError(
          "no_staff_ref",
          "Your sign-in did not carry your staff id from the eligibility system, so your cases cannot be found. Ask the eligibility system team to send it.",
          409,
        );
      return { kind: staff, ref: p.staffRef };
    }
    if (p.roles.some((r) => this.cfg.roles[r]?.officeScoped)) {
      if (!p.office)
        throw new DomainError(
          "no_office",
          "Your account has no office, so the cases in your office cannot be found. Ask your administrator to set it.",
          409,
        );
      return { kind: "office", office: p.office };
    }
    return this.deny(
      p,
      action,
      "You do not have permission to see extra checks before approval.",
    );
  }

  private scopeSql(s: Scope, at: number): { sql: string; args: unknown[] } {
    // Every caller also filters by this agency and the current approved run.
    if (s.kind === "all") return { sql: "true", args: [] };
    if (s.kind === "self")
      return { sql: `f.worker_ref = $${at}`, args: [s.ref] };
    if (s.kind === "team")
      return {
        sql: `f.worker_ref IN (SELECT staff_ref FROM users WHERE agency_id=f.agency_id AND staff_manager_ref=$${at} AND staff_ref IS NOT NULL)`,
        args: [s.ref],
      };
    return { sql: `f.office = $${at}`, args: [s.office] };
  }

  /** Approval editions form part of a run's identity, even when the file bytes have not changed. */
  private async approvedModels(now: Date) {
    const settings = new SecondLookSettingsService(
      this.db,
      this.cfg,
      this.audit,
      this.dir,
    );
    const main = await settings.current();
    if (!main?.enabled) return null;
    const active = await settings.elements();
    const files = new Set(
      Object.values(active)
        .filter((s) => s.enabled)
        .map((s) => s.listFile),
    );
    let delivered: DeliveredElementList[];
    try {
      delivered = loadElementLists(this.dir, files);
    } catch {
      throw new DomainError(
        "preapproval_model_unavailable",
        "An approved model is missing or its digest has changed. Ask an administrator to verify the model before running or using these checks.",
        409,
      );
    }
    const lists = await this.withEvidence(delivered, now);
    if (!lists.length) return null;
    const digest = sha(
      JSON.stringify({
        schema: 2,
        mainVersion: main.version,
        models: lists.map((l) => ({
          element: l.code,
          file: l.file,
          sha256: l.list.fileSha256,
          version: active[l.code].version,
          evidenceId: active[l.code].evidenceId,
          roles: active[l.code].rolesText,
        })),
      }),
    );
    const roles = Object.fromEntries(
      lists.map((l) => [l.code, active[l.code].roles]),
    );
    return { lists, digest, roles };
  }

  /**
   * The element lists this run may use: each one's own approved setting is on, names this file, and rests on evidence for these exact bytes,
   * and that evidence passes every promotion gate for the scoring code in use now.
   */
  private async withEvidence(
    lists: DeliveredElementList[],
    now: Date,
  ): Promise<DeliveredElementList[]> {
    const settings = new SecondLookSettingsService(
      this.db,
      this.cfg,
      this.audit,
      this.dir,
    );
    const out: DeliveredElementList[] = [];
    for (const l of lists) {
      const active = await settings.current(l.code);
      if (!active?.enabled || active.listFile !== l.file || !active.evidenceId)
        continue;
      const approved = await settings.evidence.get(active.evidenceId);
      if (approved.rulesSha256 !== l.list.fileSha256) continue;
      if (
        await settings.evidence.passing(
          l.file,
          active.rolesText,
          l.list.fileSha256,
          now,
        )
      )
        out.push(l);
    }
    return out;
  }

  private async latestRun() {
    const approved = await this.approvedModels(new Date());
    if (!approved) return null;
    const run = await one<{
      id: string;
      created_at: Date;
      provenance: "seeded" | "real";
      n_unchecked: number;
      lists_sha256: string;
    }>(
      this.db,
      "SELECT id, created_at, provenance, n_unchecked, lists_sha256 FROM preapproval_runs WHERE agency_id=$1 ORDER BY created_at DESC, id DESC LIMIT 1",
      [this.cfg.agencyId],
    );
    if (run && run.lists_sha256 !== approved.digest)
      throw new DomainError(
        "preapproval_approval_changed",
        "The approved models have changed since these checks ran. Run the checks again before using or answering earlier suggestions.",
        409,
      );
    return run;
  }

  private static SELECT = `SELECT f.id, f.case_key, f.worker_ref, f.element_code, f.element_name, f.list_file, f.list_sha256, f.fired_ranks,
      (SELECT x.outcome FROM preapproval_responses x WHERE x.agency_id=f.agency_id AND x.case_key=f.case_key AND x.element_code=f.element_code ORDER BY x.responded_at DESC, x.id DESC LIMIT 1) AS outcome,
      (SELECT x.reason FROM preapproval_responses x WHERE x.agency_id=f.agency_id AND x.case_key=f.case_key AND x.element_code=f.element_code ORDER BY x.responded_at DESC, x.id DESC LIMIT 1) AS reason,
      (SELECT x.responded_at FROM preapproval_responses x WHERE x.agency_id=f.agency_id AND x.case_key=f.case_key AND x.element_code=f.element_code ORDER BY x.responded_at DESC, x.id DESC LIMIT 1) AS responded_at
    FROM preapproval_flags f`;

  /**
   * The flags in the newest run that this person may see, grouped by case, in case-digest order. The order carries no meaning:
   * nothing here ranks cases or people. A supervisor also gets counts per element and each case's worker, never counts per person.
   */
  async list(p: Principal): Promise<PreApprovalView> {
    const scope = await this.scopeOf(p, "preapproval:read", "preapproval.read");
    const run = await this.latestRun();
    if (!run)
      return {
        checkedAt: null,
        practiceData: false,
        uncheckedCases: 0,
        items: [],
      };
    const sc = this.scopeSql(scope, 3);
    const rows = await q<FlagRow>(
      this.db,
      `${PreApprovalService.SELECT} WHERE f.agency_id=$1 AND f.run_id=$2 AND ${sc.sql} ORDER BY f.case_key, f.element_code LIMIT 2000`,
      [this.cfg.agencyId, run.id, ...sc.args],
    );
    const items = asView(rows, this.dir, scope.kind === "team");
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "preapproval.read",
      resourceType: "preapproval_flag",
      outcome: "success",
      detail: { scope: scope.kind, cases: items.length, flags: rows.length },
    });
    const view: PreApprovalView = {
      checkedAt: new Date(run.created_at).toISOString(),
      practiceData: run.provenance === "seeded",
      uncheckedCases: run.n_unchecked,
      items,
    };
    if (scope.kind === "team") {
      const by = new Map<
        string,
        { code: string; name: string; flagged: number; answered: number }
      >();
      for (const r of rows) {
        const e = by.get(r.element_code) ?? {
          code: r.element_code,
          name: r.element_name,
          flagged: 0,
          answered: 0,
        };
        e.flagged++;
        if (r.outcome) e.answered++;
        by.set(r.element_code, e);
      }
      view.summary = [...by.values()].sort((a, b) =>
        a.code.localeCompare(b.code),
      );
    }
    return view;
  }

  /**
   * The note for one case, found by the case number the person types. The number is turned into its digest and not kept.
   * A case with no visible flags, a case that is not in the newest check and a case outside this person's scope all read the same,
   * so the lookup cannot be used to learn whether a case exists.
   */
  async forCase(p: Principal, caseNumber: string): Promise<PreApprovalView> {
    const scope = await this.scopeOf(p, "preapproval:read", "preapproval.read");
    const number = String(caseNumber ?? "").trim();
    if (!number || number.length > 40)
      throw new DomainError(
        "bad_case_number",
        "Enter the case number, up to 40 characters.",
        400,
      );
    const run = await this.latestRun();
    if (!run)
      return {
        checkedAt: null,
        practiceData: false,
        uncheckedCases: 0,
        items: [],
      };
    const sc = this.scopeSql(scope, 4);
    const rows = await q<FlagRow>(
      this.db,
      `${PreApprovalService.SELECT} WHERE f.agency_id=$1 AND f.run_id=$2 AND f.case_key=$3 AND ${sc.sql} ORDER BY f.element_code`,
      [
        this.cfg.agencyId,
        run.id,
        caseKeyOf(this.caseKey(), number),
        ...sc.args,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "preapproval.read",
      resourceType: "preapproval_flag",
      outcome: "success",
      detail: { scope: scope.kind, lookup: true, flags: rows.length },
    });
    return {
      checkedAt: new Date(run.created_at).toISOString(),
      practiceData: run.provenance === "seeded",
      uncheckedCases: run.n_unchecked,
      items: asView(rows, this.dir, scope.kind === "team"),
    };
  }

  // ---------- what the worker did ----------

  /**
   * Records what was done about one flag. A reason is needed only to say a check was not needed. Answers are never changed:
   * a new answer on the same flag replaces the old one on screen and both stay on record. Not answering has no effect on the case.
   */
  async respond(
    p: Principal,
    input: unknown,
  ): Promise<{ outcome: Outcome; label: string }> {
    const scope = await this.scopeOf(
      p,
      "preapproval:record",
      "preapproval.respond",
    );
    if (scope.kind === "office")
      return this.deny(
        p,
        "preapproval.respond",
        "Only the worker or the supervisor can record what was done.",
      );
    const b = Respond.parse(input);
    if (b.outcome === "not_needed" && (b.reason ?? "").length < 10)
      throw new DomainError(
        "reason_needed",
        "Say why the check is not needed, in at least 10 characters.",
        400,
      );
    const run = await this.latestRun();
    const sc = this.scopeSql(scope, 4);
    const flag = run
      ? await one<{ id: string; case_key: string; element_code: string }>(
          this.db,
          `SELECT f.id, f.case_key, f.element_code FROM preapproval_flags f WHERE f.agency_id=$1 AND f.run_id=$2 AND f.id=$3 AND ${sc.sql}`,
          [this.cfg.agencyId, run.id, b.flagId, ...sc.args],
        )
      : null;
    if (!flag)
      throw new DomainError(
        "not_found",
        "That check was not found. The case may have been checked again. Open the list to see the current checks.",
        404,
      );
    const done = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO preapproval_responses (id, agency_id, flag_id, case_key, element_code, outcome, reason, responded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          randomUUID(),
          this.cfg.agencyId,
          flag.id,
          flag.case_key,
          flag.element_code,
          b.outcome,
          b.outcome === "not_needed" ? b.reason : null,
          p.id,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "preapproval.respond",
        resourceType: "preapproval_flag",
        resourceId: flag.id,
        outcome: "success",
        detail: { outcome: b.outcome, element: flag.element_code },
      });
    });
    done();
    return { outcome: b.outcome, label: OUTCOME_LABEL[b.outcome] };
  }
}
