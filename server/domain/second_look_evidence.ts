// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Prepares and keeps the evidence a second-look rule list needs before it goes live: reads a file of labelled past cases, scores the delivered list against it (back-test, latest-year hold-out, fairness by a named group), records the aggregate results with the policy they are judged by, re-checks the promotion gates at approval with the approver in place, and finds the newest passing evidence for a published list that is applied without its own settings change (element lists before approval), and measures a list on real cases the same way the back-test does (share of flagged cases whose final QC result is an error).
 * @module domain/second_look_evidence
 * @see docs/SECOND_LOOK_DESIGN.md (Labels, validation and promotion; slice 7); HG-10; SOD-5
 * @remarks
 * Data handled: labelled cases are read in memory to compute counts and rates and are not stored; only a digest of the file, the digests of the rule list that was scored and of the scoring code that scored it, counts, rates, group names and user ids are kept. Labels must come from random-sample cases only (a caller attests to this).
 * Access: `second_look:configure` or `second_look:train` to prepare evidence (human only); `second_look:configure` or `second_look:read` to view it.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import {
  backtest,
  holdOutLatestYear,
  type LabelledCase,
} from "./second_look_backtest.js";
import {
  evaluatePromotion,
  fairnessReport,
  minFlaggedForLift,
  type Gate,
  type PromotionEvidence,
  type PromotionPolicy,
} from "./second_look_fairness.js";
import {
  FEATURE_NAMES,
  FEATURE_LABELS,
  type FeatureName,
  type FeatureSet,
} from "./second_look_features.js";
import {
  elementLabel,
  elementOutcomeKnown,
  isElementCode,
} from "./second_look_elements.js";
import { CLOSED_REVIEW_SQL, qcError } from "./labelled_cases.js";
import { QcRules } from "./qc_rules.js";
import { evaluateClosedQcVersion } from "./closed_qc_model_evaluation.js";
import {
  indexRules,
  loadDeliveredList,
  RuleListError,
  runningCodeSha256,
  SECOND_LOOK_DIR,
} from "./second_look_rules.js";
import {
  elementCodeOf,
  SecondLookSettingsService,
  type RuleRoles,
} from "./second_look_settings.js";

export const MAX_EVIDENCE_CASES = 200_000;
/** Evidence older than this is not accepted for a new approval. */
export const MAX_EVIDENCE_AGE_DAYS = 180;
/** Stated basis of the minimum flagged sample: detect a precision of 1.5 times a 10 percent error rate at 5 percent one-sided and 80 percent power. */
export const POLICY_BASIS = {
  baseRate: 0.1,
  lift: 1.5,
  alpha: 0.05,
  power: 0.8,
} as const;
export function defaultPolicy(requireHealth: boolean): PromotionPolicy {
  return {
    minScored: 500,
    minFlagged: minFlaggedForLift(POLICY_BASIS.baseRate, POLICY_BASIS.lift),
    minLiftLow: 1,
    maxUnavailableShare: 0.1,
    requireHealth,
    healthTolerance: 0.1,
  };
}

export interface EvidenceRecord {
  id: string;
  listFile: string;
  roles: RuleRoles;
  /** SHA-256 of the list file that was scored. */
  rulesSha256: string;
  /** SHA-256 of the scoring code that scored it (`runningCodeSha256` when the evidence was prepared). */
  codeSha256: string;
  casesSha256: string;
  nCases: number;
  groupName: string;
  policy: PromotionPolicy;
  backtest: PromotionEvidence["backtest"];
  holdout: PromotionEvidence["holdout"];
  fairness: PromotionEvidence["fairness"];
  health: PromotionEvidence["health"];
  preparedBy: string;
  preparedByName: string | null;
  preparedAt: string;
}
interface EvidencePrepareInput {
  listFile: string;
  roles?: string;
  cases: unknown;
  groupName?: string;
  health?: { labelled: number; rollingPrecision: number | null };
  requireHealth?: boolean;
  attestRandomSample: boolean;
}
interface EvidencePrepareResult {
  id: string;
  gates: Gate[];
  pass: boolean;
  warnings: string[];
  summary: string[];
}
/** One row of the second-look evidence table, with the preparer's name joined in. */
interface EvidenceRow {
  id: string;
  agency_id: string;
  list_file: string;
  roles: "core" | "core,buffer";
  rules_sha256: string;
  code_sha256: string;
  cases_sha256: string;
  n_cases: number;
  group_name: string;
  policy: unknown;
  backtest: unknown;
  holdout: unknown;
  fairness: unknown;
  health: unknown;
  prepared_by: string;
  prepared_at: Date;
  prepared_by_name: string;
}
const toRecord = (r: EvidenceRow): EvidenceRecord => ({
  id: r.id,
  listFile: r.list_file,
  roles: r.roles,
  rulesSha256: r.rules_sha256,
  codeSha256: r.code_sha256,
  casesSha256: r.cases_sha256,
  nCases: r.n_cases,
  groupName: r.group_name,
  policy: r.policy as PromotionPolicy,
  backtest: r.backtest as PromotionEvidence["backtest"],
  holdout: r.holdout as PromotionEvidence["holdout"],
  fairness: r.fairness as PromotionEvidence["fairness"],
  health: r.health as PromotionEvidence["health"],
  preparedBy: r.prepared_by,
  preparedByName: r.prepared_by_name ?? null,
  preparedAt: new Date(r.prepared_at).toISOString(),
});

const bad: (m: string) => never = (m) => {
  throw new DomainError("bad_cases", m, 400);
};
/** Checks an uploaded list of labelled cases field by field; anything odd refuses the whole file. */
export function parseLabelledCases(input: unknown): LabelledCase[] {
  if (!Array.isArray(input) || !input.length)
    bad("Send a non-empty list of labelled cases");
  const arr = input as unknown[];
  if (arr.length > MAX_EVIDENCE_CASES)
    bad(`At most ${MAX_EVIDENCE_CASES} cases at a time`);
  const keys = new Set<string>();
  return arr.map((raw, i) => {
    const c = raw as {
      key?: unknown;
      month?: unknown;
      error?: unknown;
      errorDollars?: unknown;
      features?: Record<
        string,
        { ok?: unknown; value?: unknown; needs?: unknown } | undefined
      > | null;
      groups?: unknown;
      elements?: unknown;
    };
    const at = `case ${i + 1}`;
    if (!c || typeof c !== "object") bad(`${at}: not an object`);
    if (
      typeof c.key !== "string" ||
      !c.key ||
      c.key.length > 100 ||
      keys.has(c.key)
    )
      bad(`${at}: key must be a unique short text`);
    keys.add(c.key);
    if (typeof c.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(c.month))
      bad(`${at}: month must be YYYY-MM`);
    if (typeof c.error !== "boolean") bad(`${at}: error must be true or false`);
    if (
      typeof c.errorDollars !== "number" ||
      !Number.isFinite(c.errorDollars) ||
      c.errorDollars < 0 ||
      c.errorDollars > 1_000_000
    )
      bad(`${at}: errorDollars must be 0 or more`);
    if (!c.error && c.errorDollars !== 0)
      bad(`${at}: a case without an error cannot have error dollars`);
    if (!c.features || typeof c.features !== "object")
      bad(`${at}: features missing`);
    for (const n of FEATURE_NAMES) {
      const f = c.features[n];
      const ok =
        f &&
        ((f.ok === true &&
          typeof f.value === "number" &&
          Number.isFinite(f.value)) ||
          (f.ok === false &&
            Array.isArray(f.needs) &&
            f.needs.every((x: unknown) => typeof x === "string")));
      if (!ok) bad(`${at}: feature ${n} is missing or malformed`);
    }
    let groups: Record<string, string> | undefined;
    if (c.groups !== undefined) {
      if (!c.groups || typeof c.groups !== "object" || Array.isArray(c.groups))
        bad(`${at}: groups must be an object`);
      const pairs = Object.entries(c.groups);
      for (const [k, v] of pairs)
        if (typeof v !== "string" || v.length > 60 || k.length > 60)
          bad(`${at}: group values must be short text`);
      // Object.fromEntries defines each key as the object's own value, so a key such as "__proto__" stays plain data.
      groups = Object.fromEntries(pairs);
    }
    let elements: string[] | undefined;
    if (c.elements !== undefined) {
      if (
        !Array.isArray(c.elements) ||
        c.elements.length > 10 ||
        !c.elements.every(isElementCode)
      )
        bad(`${at}: elements must be a short list of FNS 380-1 element codes`);
      if (!c.error && c.elements.length)
        bad(`${at}: a case without an error cannot have element codes`);
      elements = c.elements;
    }
    return {
      key: c.key,
      month: c.month,
      features: c.features as FeatureSet,
      error: c.error,
      errorDollars: c.errorDollars,
      groups,
      elements,
    };
  });
}

/** Share of (error, no-error) pairs the feature orders correctly (the AUC). Near 1 or near 0 for a single input means it may carry the answer itself. Ties count half. */
function featureAuc(
  cases: readonly LabelledCase[],
  name: string,
): number | null {
  const pts: { v: number; e: boolean }[] = [];
  for (const c of cases) {
    const f = c.features[name as keyof FeatureSet];
    if (f?.ok) pts.push({ v: f.value, e: c.error });
  }
  const pos = pts.filter((x) => x.e).length;
  const neg = pts.length - pos;
  if (pos < 5 || neg < 5) return null;
  pts.sort((a, b) => a.v - b.v);
  let rankSum = 0;
  let i = 0;
  while (i < pts.length) {
    let j = i;
    while (j + 1 < pts.length && pts[j + 1].v === pts[i].v) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) if (pts[k].e) rankSum += avg;
    i = j + 1;
  }
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg);
}
/** What the leakage check found: a result too good to be honest, and each input that almost decides the answer alone. */
export function leakageFindings(
  cases: readonly LabelledCase[],
  bt: {
    nFlagged: number;
    precision: { estimate: number | null };
    recall: { estimate: number | null };
  },
): { nearPerfect: boolean; inputs: { name: string; pct: number }[] } {
  const nearPerfect =
    bt.nFlagged >= 30 &&
    ((bt.precision.estimate ?? 0) >= 0.98 || (bt.recall.estimate ?? 0) >= 0.98);
  const inputs: { name: string; pct: number }[] = [];
  for (const n of FEATURE_NAMES) {
    const a = featureAuc(cases, n);
    if (a !== null && (a >= 0.98 || a <= 0.02))
      inputs.push({ name: n, pct: Math.max(a, 1 - a) * 100 });
  }
  return { nearPerfect, inputs };
}
/** Warnings a person should read before trusting a result: a result too good to be honest, or one input that almost decides the answer alone. These warn and never block, because a strong honest rule list is possible. */
export function leakageWarnings(
  cases: readonly LabelledCase[],
  bt: {
    nFlagged: number;
    precision: { estimate: number | null };
    recall: { estimate: number | null };
  },
): string[] {
  const f = leakageFindings(cases, bt);
  const out: string[] = [];
  if (f.nearPerfect)
    out.push(
      "The result is almost perfect. Check that no input was recorded after the final QC result was known.",
    );
  for (const i of f.inputs)
    out.push(
      `Input "${i.name}" alone separates errors from non-errors almost perfectly (${i.pct.toFixed(1)}%). Check that it was not filled in after the review.`,
    );
  return out;
}
/** Short lines shown first on screen: what to check by hand, grouped so each kind of warning appears once however many inputs it covers. */
export function warningSummary(
  f: { nearPerfect: boolean; inputs: { name: string }[] },
  reusedLists: number,
): string[] {
  const out: string[] = [];
  if (f.inputs.length)
    out.push(
      `Check that ${f.inputs.length === 1 ? "this input was" : "these inputs were"} not filled in after the QC review: ${f.inputs.map((i) => FEATURE_LABELS[i.name as FeatureName] ?? i.name).join(", ")}.`,
    );
  else if (f.nearPerfect)
    out.push(
      "The result is almost perfect. Check that no input was filled in after the QC review.",
    );
  if (reusedLists > 0)
    out.push(
      `These cases already scored ${reusedLists} other rule ${reusedLists === 1 ? "list" : "lists"}. Confirm with newer cases.`,
    );
  return out;
}

/** One sample month of the list's flagged cases with a final QC result: how many, and how many of them had a QC error. */
export interface FlaggedMonth {
  month: string;
  judged: number;
  errors: number;
}

/**
 * How one exact list (file name and digest) does on real cases, measured the way the back-test measures precision: among the cases it flagged
 * onto a work list, the share whose final QC result is an error (qcError, the agency's label rule). Only closed reviews count (CLOSED_REVIEW_SQL),
 * each case once, in its sample month. A case without a final result yet, or whose month has no published tolerance, is not counted.
 */
export async function flaggedQcErrors(
  db: Db,
  cfg: AgencyConfig,
  listFile: string,
  listSha256: string,
): Promise<FlaggedMonth[]> {
  const rows = await q<{
    month: string;
    item8: number;
    error_amount_cents: string | number;
  }>(
    db,
    `
    SELECT DISTINCT ON (c.id) c.sample_month AS month, res.item8, res.error_amount_cents
    FROM second_look_worklist w
      JOIN second_look_runs r ON r.id=w.run_id AND r.agency_id=w.agency_id
      JOIN second_look_predictions p ON p.id=w.prediction_id AND p.agency_id=w.agency_id AND p.case_id=w.case_id
      JOIN cases c ON c.id=w.case_id AND c.agency_id=w.agency_id
      JOIN LATERAL (SELECT item8, error_amount_cents, frozen_at FROM case_results WHERE case_id=c.id AND agency_id=c.agency_id ORDER BY round DESC LIMIT 1) res ON true
    WHERE w.agency_id=$1 AND r.list_file=$2 AND r.list_sha256=$3 AND w.arm='flagged'
      AND c.kind='qc' AND c.case_type='Active'
      AND upper(trim(c.data::jsonb->'face'->>'program'))='SNAP'
      AND p.sample_month=c.sample_month AND r.sample_month=c.sample_month
      AND p.list_file=r.list_file AND p.list_sha256=r.list_sha256
      AND p.created_at < res.frozen_at
      AND EXISTS (SELECT 1 FROM second_look_settings s
        JOIN second_look_evidence e ON e.id=s.evidence_id AND e.agency_id=s.agency_id
        WHERE s.agency_id=w.agency_id AND s.element_code IS NULL AND s.enabled
          AND s.status IN ('active','superseded') AND s.list_file=r.list_file
          AND e.rules_sha256=r.list_sha256 AND s.decided_at <= p.created_at)
      AND ${CLOSED_REVIEW_SQL}
    ORDER BY c.id`,
    [cfg.agencyId, listFile, listSha256],
  );
  if (!rows.length) return [];
  const qc = await QcRules.fromDb(
    db,
    cfg.brand.jurisdictionId,
    cfg.solverTimeoutMs,
  );
  const rule = cfg.qcSafeguards?.errorLabel ?? "fns";
  const by = new Map<string, FlaggedMonth>();
  for (const x of rows) {
    const err = qcError(
      Number(x.item8),
      Number(x.error_amount_cents),
      qc.toleranceCentsOrNull(x.month),
      rule,
    );
    if (err === "no_tolerance") continue;
    const m = by.get(x.month) ?? { month: x.month, judged: 0, errors: 0 };
    m.judged++;
    if (err) m.errors++;
    by.set(x.month, m);
  }
  return [...by.values()].sort((a, b) => (a.month < b.month ? -1 : 1));
}

/** The list's record on real cases over every month (flaggedQcErrors): cases judged and the share with a QC error. Null precision when none is judged yet. */
export async function productionHealth(
  db: Db,
  cfg: AgencyConfig,
  listFile: string,
  listSha256: string,
): Promise<{ labelled: number; rollingPrecision: number | null }> {
  const months = await flaggedQcErrors(db, cfg, listFile, listSha256);
  const judged = months.reduce((a, m) => a + m.judged, 0);
  const errors = months.reduce((a, m) => a + m.errors, 0);
  return {
    labelled: judged,
    rollingPrecision: judged ? errors / judged : null,
  };
}

export class SecondLookEvidenceService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private dir: string = SECOND_LOOK_DIR,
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
      resourceType: "second_look_evidence",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  async prepare(
    p: Principal,
    input: EvidencePrepareInput,
  ): Promise<EvidencePrepareResult> {
    if (p.kind !== "human" || !this.policy.has(p, "second_look:configure"))
      return this.deny(
        p,
        "second_look.evidence.prepare",
        "no permission to prepare second-look evidence",
      );
    return this.prepareAuthorized(p, input);
  }

  /** The learner may prepare evidence only for labels it loaded from that agency's cleared random QC sample. */
  async prepareForTraining(
    p: Principal,
    input: EvidencePrepareInput,
  ): Promise<EvidencePrepareResult> {
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, ["second_look:configure", "second_look:train"])
    )
      return this.deny(
        p,
        "second_look.training.evidence.prepare",
        "no permission to prepare evidence for a training candidate",
      );
    return this.prepareAuthorized(p, input, true);
  }

  private async prepareAuthorized(
    p: Principal,
    input: EvidencePrepareInput,
    untouchedEvaluation = false,
  ): Promise<EvidencePrepareResult> {
    if (input.attestRandomSample !== true)
      throw new DomainError(
        "attestation_required",
        "Confirm every labelled case is from the random QC sample, not from the SNAP QC review-prioritization list",
        400,
      );
    const roles = (input.roles ?? "core") as RuleRoles;
    if (roles !== "core" && roles !== "core,buffer")
      throw new DomainError(
        "bad_settings",
        "Rule roles must be core, or core and buffer",
        400,
      );
    let list;
    try {
      list = loadDeliveredList(this.dir, String(input.listFile ?? ""));
    } catch (e) {
      throw new DomainError(
        "bad_list",
        `That rule list cannot be scored: ${e instanceof RuleListError ? e.message : "it is not one of the delivered lists"}. Choose a delivered list, or publish this one again`,
        400,
      );
    }
    const parsed = parseLabelledCases(input.cases);
    const elementCode = elementCodeOf(this.dir, input.listFile);
    const cases = elementCode
      ? parsed
          .filter(elementOutcomeKnown)
          .map((c) => elementLabel(c, elementCode))
      : parsed;
    if (!cases.length)
      throw new DomainError(
        "bad_cases",
        "No known QC element outcomes are available; errors without counted elements cannot be treated as negatives.",
        400,
      );
    const groupName = String(input.groupName ?? "household").slice(0, 60);
    let health: PromotionEvidence["health"] = null;
    const live = await new SecondLookSettingsService(
      this.db,
      this.cfg,
      this.audit,
      this.dir,
    ).current(elementCodeOf(this.dir, String(input.listFile ?? "")));
    if (live?.enabled) {
      // A list is in force: its record on real reviewed cases is computed here, never taken from the caller.
      // Measured on the exact file the live approval's evidence scored, so a list published again starts a new record.
      const liveSha = live.evidenceId
        ? (await this.get(live.evidenceId)).rulesSha256
        : null;
      health = { labelled: 0, rollingPrecision: null };
      if (liveSha) {
        const approval = await one<{ decided_at: Date | string }>(
          this.db,
          "SELECT decided_at FROM second_look_settings WHERE agency_id=$1 AND element_code IS NOT DISTINCT FROM $2 AND version=$3 AND status='active'",
          [this.cfg.agencyId, live.elementCode, live.version],
        );
        const later = approval
          ? await evaluateClosedQcVersion(this.db, this.cfg, this.dir, {
              listFile: live.listFile,
              rulesSha256: liveSha,
              roles: live.roles,
              elementCode: live.elementCode,
              approvedAt: new Date(approval.decided_at).toISOString(),
            })
          : null;
        health = later
          ? {
              labelled: later.metrics.nFlagged,
              rollingPrecision: later.metrics.precision.estimate,
            }
          : live.elementCode
            ? health
            : await productionHealth(this.db, this.cfg, live.listFile, liveSha);
      }
    } else if (input.health) {
      const h = input.health;
      if (
        !Number.isInteger(h.labelled) ||
        h.labelled < 0 ||
        (h.rollingPrecision !== null &&
          !(h.rollingPrecision >= 0 && h.rollingPrecision <= 1))
      )
        throw new DomainError(
          "bad_health",
          "Health needs a whole number of labelled cases and a precision between 0 and 1",
          400,
        );
      health = { labelled: h.labelled, rollingPrecision: h.rollingPrecision };
    }
    const idx = indexRules(list, roles.split(",") as ("core" | "buffer")[]);
    const split = holdOutLatestYear(cases);
    const ev: PromotionEvidence = {
      backtest: backtest(cases, idx),
      holdout: untouchedEvaluation
        ? backtest(cases, idx)
        : split
          ? backtest(split.holdout, idx)
          : null,
      fairness: fairnessReport(cases, idx, groupName),
      health,
      preparedBy: p.id,
      approverId: "",
    };
    const pol = defaultPolicy(input.requireHealth === true);
    const sha = createHash("sha256")
      .update(
        JSON.stringify(
          cases
            .map((c) => [c.key, c.month, c.error, c.errorDollars])
            // The default `Array.sort` order: each row as text, by UTF-16 code unit. It does not depend on the row order of the file, the host language or a tie on key and month, so the same cases always give the same digest, and a digest stored before 2026-12-18 still matches.
            .sort((a, b) => comparePaths(String(a), String(b))),
        ),
      )
      .digest("hex");
    const id = randomUUID();
    // Choosing the best of several lists on one labelled file lets the file pick the winner. Count the other lists already scored on exactly these cases.
    const others = await q<{ list_file: string }>(
      this.db,
      "SELECT DISTINCT list_file FROM second_look_evidence WHERE agency_id=$1 AND cases_sha256=$2 AND list_file<>$3",
      [this.cfg.agencyId, sha, input.listFile],
    );
    const warnings = leakageWarnings(cases, ev.backtest);
    const summary = warningSummary(
      leakageFindings(cases, ev.backtest),
      others.length,
    );
    if (others.length)
      warnings.push(
        `This same set of cases has already been used to score ${others.length} other rule list(s). Picking the best of several lists on one file can overstate how well the winner will do. Use newer labelled cases to confirm.`,
      );
    await this.db.query(
      "INSERT INTO second_look_evidence (id, agency_id, list_file, roles, rules_sha256, code_sha256, cases_sha256, n_cases, group_name, policy, backtest, holdout, fairness, health, prepared_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)",
      [
        id,
        this.cfg.agencyId,
        input.listFile,
        roles,
        list.fileSha256,
        runningCodeSha256(),
        sha,
        cases.length,
        groupName,
        JSON.stringify(pol),
        JSON.stringify(ev.backtest),
        JSON.stringify(ev.holdout),
        JSON.stringify(ev.fairness),
        JSON.stringify(health),
        p.id,
      ],
    );
    const r = evaluatePromotion({ ...ev, approverId: "pending-approver" }, pol);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "second_look.evidence.prepare",
      resourceType: "second_look_evidence",
      resourceId: id,
      outcome: "success",
      detail: {
        list: input.listFile,
        roles,
        rulesSha256: list.fileSha256,
        codeSha256: runningCodeSha256(),
        nCases: cases.length,
        casesSha256: sha,
        gatesFailed: r.gates.filter((g) => !g.pass).map((g) => g.id),
        warnings: warnings.length,
      },
    });
    return { id, gates: r.gates, pass: r.pass, warnings, summary };
  }

  async get(id: string): Promise<EvidenceRecord> {
    const r = await one<EvidenceRow>(
      this.db,
      "SELECT e.*, u.display_name AS prepared_by_name FROM second_look_evidence e JOIN users u ON u.id=e.prepared_by WHERE e.id=$1 AND e.agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Evidence not found", 404);
    return toRecord(r);
  }

  async list(p: Principal): Promise<EvidenceRecord[]> {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "second_look:configure") ||
        this.policy.has(p, "second_look:read")
      )
    )
      return this.deny(
        p,
        "second_look.evidence.read",
        "no permission to read second-look evidence",
      );
    return (
      await q<EvidenceRow>(
        this.db,
        "SELECT e.*, u.display_name AS prepared_by_name FROM second_look_evidence e JOIN users u ON u.id=e.prepared_by WHERE e.agency_id=$1 ORDER BY e.prepared_at DESC, e.id LIMIT 200",
        [this.cfg.agencyId],
      )
    ).map(toRecord);
  }

  /** Whether this evidence can back a change to the given list and roles at all: right list, right roles, not too old. Gate results come from `check`. */
  async assertFits(
    id: string,
    listFile: string,
    roles: RuleRoles,
    now = new Date(),
  ): Promise<EvidenceRecord> {
    const e = await this.get(id);
    if (e.listFile !== listFile || e.roles !== roles)
      throw new DomainError(
        "evidence_mismatch",
        "That evidence was prepared for a different rule list or rule roles",
        400,
      );
    if (
      now.getTime() - new Date(e.preparedAt).getTime() >
      MAX_EVIDENCE_AGE_DAYS * 86_400_000
    )
      throw new DomainError(
        "evidence_stale",
        `That evidence is more than ${MAX_EVIDENCE_AGE_DAYS} days old; prepare it again`,
        409,
      );
    return e;
  }

  /**
   * The newest evidence for this list file and roles that scored these exact bytes with the scoring code running now, is not too old, and passes every promotion gate; null when there is none.
   * Used where a published list is applied with no settings change of its own (element lists before approval).
   */
  async passing(
    listFile: string,
    roles: RuleRoles,
    rulesSha256: string,
    now = new Date(),
  ): Promise<EvidenceRecord | null> {
    const r = await one<{ id: string }>(
      this.db,
      "SELECT id FROM second_look_evidence WHERE agency_id=$1 AND list_file=$2 AND roles=$3 AND rules_sha256=$4 AND code_sha256=$5 AND prepared_at > $6 ORDER BY prepared_at DESC, id DESC LIMIT 1",
      [
        this.cfg.agencyId,
        listFile,
        roles,
        rulesSha256,
        runningCodeSha256(),
        new Date(now.getTime() - MAX_EVIDENCE_AGE_DAYS * 86_400_000),
      ],
    );
    if (!r) return null;
    const e = await this.get(r.id);
    return this.check(e, "pending-approver", false).pass ? e : null;
  }

  /** Runs every promotion gate on stored evidence with the given approver. When a live list is being replaced the health gate applies whatever the stored policy said. */
  check(
    e: EvidenceRecord,
    approverId: string,
    replacingLiveList: boolean,
    soloOwnerApproval = false,
  ): { pass: boolean; gates: Gate[] } {
    const pol: PromotionPolicy = {
      ...e.policy,
      requireHealth: e.policy.requireHealth || replacingLiveList,
    };
    return evaluatePromotion(
      {
        backtest: e.backtest,
        holdout: e.holdout,
        fairness: e.fairness,
        health: e.health,
        preparedBy: e.preparedBy,
        approverId,
      },
      pol,
      { soloOwnerApproval },
    );
  }
}
