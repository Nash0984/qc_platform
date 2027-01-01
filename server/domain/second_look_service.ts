// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Runs the Recheck flagged cases list: on one sampled case (one prediction row, and an HG-2 suggestion when flagged) or over a whole month's file (prediction rows, then a supervisor's work list of flagged cases plus a blind random comparison group, and the supervisor's recorded decisions). It never reads or writes the QC sample tables.
 * @module domain/second_look_service
 * @remarks
 * A month run under the approved settings is refused when the list file's digest is not the one its approval evidence scored (`second_look_evidence.rules_sha256`, reason `list_changed`), when the running scoring code is not the code that scored that evidence (`second_look_evidence.code_sha256`, reason `list_changed`), or when the list does not load (reason `bad_list`), for example because it was published by, or checked against, other scoring code (see second_look_rules.ts). A refused run still records every case of the month as unavailable with that reason, then reports the refusal. When there is no approved digest or no case in the month it writes one second_look.file_run failure audit entry instead.
 * Data handled: case figures (income, deductions, household size) from the case record, the list's fired rule ranks, and the reviewer's id; the audit entry holds the result and reason but not the figures.
 * Access: scoring is called by server code on behalf of a signed-in user or a job; the suggestion is assigned to the case's reviewer and decided only by a qc_reviewer through the HG-2 route. The work list is read with second_look:work (a supervisor sees all of it, a reviewer only the cases given to them) or second_look:read (all of it, unblinded); decisions need second_look:work, and a reviewer can decide only an assigned case; a reviewed decision is final and is the only one that unblinds; while the screen is off (emergency off included) working, deciding and assigning are refused; a supervisor assigns with second_look:work and case:assign, to a reviewer who reports to them; a run is started by a person with second_look:run; reports need second_look:read.
 */
import { certFactsOf } from "./labelled_cases.js";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import { type AgencyConfig, roleSql } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { calc, type CalcResult, type Inputs } from "./calc.js";
import { scoreCalibratedFeatures } from "./conformal_calibration.js";
import type { QcRules } from "./qc_rules.js";
import { DomainError } from "./errors.js";
import {
  secondLookFeatures,
  FEATURE_NAMES,
  type CertFacts,
  type FeatureSet,
} from "./second_look_features.js";
import {
  loadDeliveredList,
  indexRules,
  RuleListError,
  runningCodeSha256,
  SECOND_LOOK_DIR,
  secondLookIndexed,
  type CaseSecondLook,
  type RuleIndex,
  type RuleList,
} from "./second_look_rules.js";
import type { ModelCard } from "./second_look_train.js";
import { scoreVoteFeatures } from "./second_look_voting.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { SecondLookSettingsService } from "./second_look_settings.js";

interface SecondLookRunRow {
  id: string;
  agency_id: string;
  sample_month: string;
  model_id: string;
  model_version: string;
  list_file: string;
  list_sha256: string;
  budget: "05" | "10" | "learned";
  roles: string;
  comparison_seed: string;
  n_cases: number;
  n_flagged: number;
  n_not_flagged: number;
  n_unavailable: number;
  n_comparison: number;
  run_by: string;
  created_at: Date;
  settings_version: number | null;
}

/** What was run: the list file, its trusted digest, the review budget and which rule roles were active. */
export interface SecondLookModel {
  id: string;
  version: string;
  listFile: string;
  budget: "05" | "10" | "learned";
  roles: ("core" | "buffer")[];
  list: RuleList;
  card?: ModelCard | null;
}
export const MODEL_ID = "snap_qc_rule_list";
const SOURCE_VERSION = "giannella-v2.7.0";
/** A learned list's model version: the first 12 hex characters of its file digest. */
const LEARNED_VERSION_CHARS = 12;
const CARD_FILE = /^learned_[a-z0-9_]{1,60}\.card\.json$/;
export { SECOND_LOOK_DIR };

/** Builds the model identity for a delivered list, from the manifest. The file name carries the budget (budget05 or budget10). */
export function loadSecondLookModel(
  listFile: string,
  dir: string = SECOND_LOOK_DIR,
  roles: ("core" | "buffer")[] = ["core"],
): SecondLookModel {
  const list = loadDeliveredList(dir, listFile);
  let card: ModelCard | null = null;
  const manifestPath = join(dir, "MANIFEST.json");
  if (existsSync(manifestPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      learned?: Record<string, { cardFile?: unknown }>;
    };
    const entry =
      manifest.learned && Object.hasOwn(manifest.learned, listFile)
        ? manifest.learned[listFile]
        : undefined;
    if (
      entry &&
      typeof entry.cardFile === "string" &&
      CARD_FILE.test(entry.cardFile)
    ) {
      const cardPath = join(dir, "cards", entry.cardFile);
      if (existsSync(cardPath))
        card = JSON.parse(readFileSync(cardPath, "utf8")) as ModelCard;
    }
  }
  return {
    ...modelIdentity(listFile, list.fileSha256),
    listFile,
    roles,
    list,
    card,
  };
}

/** The model id, version and budget of a list file with this digest. A learned list has no review budget; it is identified by its own digest. */
function modelIdentity(
  listFile: string,
  sha256: string,
): Pick<SecondLookModel, "id" | "version" | "budget"> {
  // A learned list file name: matches "learned_test.csv", rejects "learned-test.csv" and "learned_x.csv.bak".
  if (/^learned_[a-z0-9_]+\.csv$/.test(listFile))
    return {
      id: "learned-rules",
      version: sha256.slice(0, LEARNED_VERSION_CHARS),
      budget: "learned",
    };
  // A delivered list's review budget: matches "..._budget05.csv" (captures "05"), rejects "..._budget5.csv".
  const m = /budget(05|10)\.csv$/.exec(listFile);
  if (!m)
    throw new DomainError(
      "bad_model",
      "List file name must end in budget05.csv or budget10.csv, or be a learned list",
      400,
    );
  return { id: MODEL_ID, version: SOURCE_VERSION, budget: m[1] as "05" | "10" };
}

/** Why a run under the approved settings was refused, recorded on every case of the month: the error codes the settings checks already use. */
export type RefusedReason = "bad_list" | "list_changed";
export type UnavailableReason =
  | Extract<CaseSecondLook, { status: "unavailable" }>["reason"]
  | "case_type_not_modelled"
  | "program_not_modelled"
  | "calculation_failed"
  | "case_data_unreadable"
  | RefusedReason;
/** Every reason a look can record as unavailable, for code that must cover each one (the case page words them for staff). */
export const UNAVAILABLE_REASONS = [
  "household_size_unavailable",
  "rule_inputs_unavailable",
  "no_rules_for_band",
  "case_type_not_modelled",
  "program_not_modelled",
  "calculation_failed",
  "case_data_unreadable",
  "bad_list",
  "list_changed",
] as const satisfies readonly UnavailableReason[];
/** Fails to compile when a reason is added to UnavailableReason but not to UNAVAILABLE_REASONS. */
const everyReasonListed: Exclude<
  UnavailableReason,
  (typeof UNAVAILABLE_REASONS)[number]
> extends never
  ? true
  : never = true;
void everyReasonListed;
export type SecondLookResult = "flagged" | "not_flagged" | "unavailable";
export interface PredictionRow {
  id: string;
  caseId: string | null;
  runKind: "sampled_case" | "file_run";
  sampleMonth: string;
  modelId: string;
  modelVersion: string;
  listFile: string;
  listSha256: string;
  budget: string;
  result: SecondLookResult;
  unavailableReason: UnavailableReason | null;
  firedRanks: number[];
  needs: string[];
  features: Record<string, number | null>;
  errorProbability: number | null;
  conformalUncertainty:
    "confident_error" | "confident_clean" | "uncertain" | "unavailable" | null;
  voteCount: number | null;
  expectedErrorDollars: number | null;
  provenance: "unvalidated_prior" | "validated";
  runBy: string;
  createdAt: string;
}

export const DISPOSITIONS = [
  "reviewed_no_issue",
  "reviewed_corrected",
  "not_reviewed",
] as const;
export type Disposition = (typeof DISPOSITIONS)[number];
/** Decisions that say the case was looked at. Only these reveal why a case is listed, and once one is recorded it is final. */
const REVIEWED: ReadonlySet<string> = new Set([
  "reviewed_no_issue",
  "reviewed_corrected",
]);
export interface RunSummary {
  id: string;
  sampleMonth: string;
  modelId: string;
  modelVersion: string;
  listFile: string;
  listSha256: string;
  budget: string;
  comparisonSeed: string;
  nCases: number;
  nFlagged: number;
  nNotFlagged: number;
  nUnavailable: number;
  nComparison: number;
  runBy: string;
  createdAt: string;
}
/** One line of a supervisor's list. `arm` and `firedRanks` are present only when the viewer may see why the case is listed. */
export interface WorkItem {
  position: number;
  predictionId: string;
  caseId: string;
  caseNumber: string;
  disposition: Disposition | null;
  decidedAt: string | null;
  assignedTo: string | null;
  arm?: "flagged" | "comparison";
  firedRanks?: number[];
}
export interface ArmReport {
  onList: number;
  decided: number;
  notReviewed: number;
  reviewed: number;
  corrected: number;
}
export interface RunReport {
  runId: string;
  sampleMonth: string;
  nCases: number;
  nFlagged: number;
  nNotFlagged: number;
  nUnavailable: number;
  nComparison: number;
  provenance: "unvalidated_prior";
  flagged: ArmReport;
  comparison: ArmReport;
}

/** A reproducible shuffle: the same seed and input always give the same order (Fisher-Yates over a generator seeded from SHA-256 of the seed). */
export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const h = createHash("sha256").update(seed).digest();
  let s = h.readUInt32BE(0) >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const DataSchema = z
  .object({
    ew: z.object({ hh: z.number() }).passthrough(),
    face: z.object({ program: z.string() }).passthrough(),
  })
  .passthrough();
const featureValues = (f: FeatureSet): Record<string, number | null> =>
  Object.fromEntries(
    FEATURE_NAMES.map((n) => [
      n,
      f[n].ok ? (f[n] as { value: number }).value : null,
    ]),
  );

/**
 * The Recheck flagged cases list as it touches cases. It records what it saw and, for a flagged sampled case, opens one human decision (HG-2).
 * It reads cases and writes only second_look_predictions, hitl_tasks and the audit log. It has no access to the sample tables or to
 * sample selection, by construction (test/second_look_service.test.ts reads this file and the migration to prove it).
 */
export class SecondLookService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private qc: QcRules,
    /** Where the delivered lists and their manifest live; a month run loads its list from here. */
    private dir: string = SECOND_LOOK_DIR,
  ) {
    this.policy = new Policy(cfg);
  }

  /** Facts beyond calc(), read from the case's IEE record when it carries one. A case without one (or with an unreadable one) supplies none, so only the features that need them are unavailable: never defaulted. */
  protected certFacts(data: unknown): CertFacts {
    // One definition of the certified facts, shared with the labelled-case loader so training and scoring read the same inputs.
    return certFactsOf(data ?? {});
  }

  /**
   * Screens one case already drawn for the QC sample, using only the agency's certified figures (the EW side), never the reviewer's.
   * Writes one prediction row. A flagged case also gets one open HG-2 suggestion for the assigned reviewer; an unavailable result is recorded and shown
   * but never blocks the case. `runBy` is a user id or a job name; the caller authorises the run.
   */
  async scoreSampledCase(
    caseId: string,
    model: SecondLookModel,
    runBy: string,
  ): Promise<PredictionRow> {
    const c = await one<{
      id: string;
      case_type: "Active" | "Negative";
      sample_month: string;
      reviewer_id: string | null;
      data: string;
    }>(
      this.db,
      "SELECT id, case_type, sample_month, reviewer_id, data FROM cases WHERE id=$1 AND agency_id=$2 AND kind='qc'",
      [caseId, this.cfg.agencyId],
    );
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    const row = this.evaluate(
      c,
      model,
      indexRules(model.list, model.roles),
      "sampled_case",
      runBy,
    );
    const ruleText = row.firedRanks
      .map((r) => model.list.rules.find((x) => x.rank === r)?.text)
      .filter(Boolean);
    const gate = this.cfg.humanGates.find((g) => g.id === "HG-2");
    const done = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO second_look_predictions (id, agency_id, case_id, run_kind, sample_month, model_id, model_version, list_file, list_sha256, budget, roles, result, unavailable_reason, fired_ranks, needs, features, error_probability, conformal_uncertainty, vote_count, expected_error_dollars, provenance, run_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)",
        [
          row.id,
          this.cfg.agencyId,
          row.caseId,
          row.runKind,
          row.sampleMonth,
          row.modelId,
          row.modelVersion,
          row.listFile,
          row.listSha256,
          row.budget,
          model.roles.join(","),
          row.result,
          row.unavailableReason,
          JSON.stringify(row.firedRanks),
          JSON.stringify(row.needs),
          JSON.stringify(row.features),
          row.errorProbability,
          row.conformalUncertainty,
          row.voteCount,
          row.expectedErrorDollars,
          row.provenance,
          row.runBy,
        ],
      );
      if (row.result === "flagged" && gate) {
        const prior = await q<{ payload: string }>(
          tx,
          "SELECT payload FROM hitl_tasks WHERE case_id=$1 AND agency_id=$2 AND gate_id='HG-2' AND kind='second-look'",
          [row.caseId, this.cfg.agencyId],
        );
        const already = prior.some((t) => {
          try {
            return JSON.parse(t.payload).listSha256 === row.listSha256;
          } catch {
            return false;
          }
        });
        if (!already)
          await tx.query(
            "INSERT INTO hitl_tasks (id, agency_id, gate_id, kind, case_id, required_role, assignee_id, payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
            [
              randomUUID(),
              this.cfg.agencyId,
              "HG-2",
              "second-look",
              row.caseId,
              gate.requiredRole,
              c.reviewer_id ?? null,
              JSON.stringify({
                predictionId: row.id,
                listSha256: row.listSha256,
                firedRanks: row.firedRanks,
                rules: ruleText,
                provenance: row.provenance,
                note: "This case matches a pattern seen in past payment errors. It is a reason to look closely, not a finding.",
              }),
            ],
          );
      }
      return this.audit.appendIn(tx, {
        actorId: runBy,
        actorRoles: [],
        action: "second_look.run",
        resourceType: "case",
        resourceId: row.caseId ?? "",
        outcome: "success",
        detail: {
          result: row.result,
          reason: row.unavailableReason,
          model: row.modelId,
          version: row.modelVersion,
          list: row.listFile,
          sha256: row.listSha256,
        },
      });
    });
    done();
    return row;
  }

  /** Scores one case row against an indexed list and returns the prediction (not yet stored). Never throws for bad case data: that is recorded as unavailable. */
  private evaluate(
    c: {
      id: string;
      sample_month: string;
      case_type: "Active" | "Negative";
      data: string;
    },
    model: SecondLookModel,
    idx: RuleIndex,
    kind: PredictionRow["runKind"],
    runBy: string,
  ): PredictionRow {
    const base = {
      caseId: c.id,
      sampleMonth: String(c.sample_month),
    };
    let screen:
      | CaseSecondLook
      | { status: "unavailable"; reason: UnavailableReason; needs: string[] };
    let features: Record<string, number | null> = {};
    let errorProbability: number | null = null;
    let conformalUncertainty: PredictionRow["conformalUncertainty"] = model.card
      ?.calibrator
      ? "unavailable"
      : null;
    let voteCount: number | null = null;
    let expectedErrorDollars: number | null = null;
    try {
      if (c.case_type === "Negative")
        screen = {
          status: "unavailable",
          reason: "case_type_not_modelled",
          needs: [],
        };
      else {
        const parsed = DataSchema.safeParse(JSON.parse(c.data));
        if (!parsed.success)
          screen = {
            status: "unavailable",
            reason: "case_data_unreadable",
            needs: [],
          };
        // X-16.6: the list was built from SNAP cases only, so any other program is refused, never scored.
        else if (parsed.data.face.program.trim().toUpperCase() !== "SNAP")
          screen = {
            status: "unavailable",
            reason: "program_not_modelled",
            needs: [],
          };
        else {
          const ew = parsed.data.ew as unknown as Inputs;
          let result: CalcResult | undefined;
          try {
            result = calc(ew, this.qc.context(base.sampleMonth));
          } catch {
            /* a figure the computation refuses is recorded as unavailable below */
          }
          if (!result)
            screen = {
              status: "unavailable",
              reason: "calculation_failed",
              needs: [],
            };
          else {
            const f = secondLookFeatures({
              ew,
              result,
              cert: this.certFacts(parsed.data),
            });
            features = featureValues(f);
            screen = secondLookIndexed(idx, f);
            if (screen.status !== "unavailable") {
              if (model.card?.calibrator) {
                const cal = scoreCalibratedFeatures(
                  model.card.calibrator,
                  idx,
                  f,
                );
                errorProbability = cal.pError;
                conformalUncertainty = cal.uncertainty;
              }
              if (model.card?.voteScorer) {
                const voted = scoreVoteFeatures(model.card.voteScorer, idx, f);
                voteCount = voted.voteCount;
                expectedErrorDollars = voted.expectedErrorDollars;
              } else {
                voteCount =
                  screen.status === "flagged" ? screen.firedRanks.length : 0;
              }
            }
          }
        }
      }
    } catch {
      screen = {
        status: "unavailable",
        reason: "case_data_unreadable",
        needs: [],
      };
    }

    const row: PredictionRow = {
      id: randomUUID(),
      caseId: base.caseId,
      runKind: kind,
      sampleMonth: base.sampleMonth,
      modelId: model.id,
      modelVersion: model.version,
      listFile: model.listFile,
      listSha256: model.list.fileSha256,
      budget: model.budget,
      result:
        screen.status === "flagged"
          ? "flagged"
          : screen.status === "not_flagged"
            ? "not_flagged"
            : "unavailable",
      unavailableReason: screen.status === "unavailable" ? screen.reason : null,
      firedRanks: screen.status === "flagged" ? screen.firedRanks : [],
      needs: screen.status === "unavailable" ? screen.needs : [],
      features,
      errorProbability,
      conformalUncertainty,
      voteCount,
      expectedErrorDollars,
      provenance: "unvalidated_prior",
      runBy,
      createdAt: new Date().toISOString(),
    };
    return row;
  }

  // ---------- whole monthly file ----------

  /**
   * Scores every case in a month's file, then builds the supervisor's work list: every flagged case, plus an equal number of cases the
   * screen did not flag, drawn at random (the comparison group), all in a seeded random order. Nothing on the list shows which is which
   * until the supervisor records a decision. The draw uses only the screen's own results and a recorded seed; it never reads or changes
   * which cases are sampled for QC. `runBy` is a user id or a job name; the caller authorises the run.
   */
  async scoreFile(
    sampleMonth: string,
    model: SecondLookModel,
    runBy: string,
    settingsVersion: number | null = null,
  ): Promise<RunSummary> {
    const cases = await this.monthCases(sampleMonth);
    const idx = indexRules(model.list, model.roles); // built once; every case is checked against only its own household band
    const rows = cases.map((c) =>
      this.evaluate(c, model, idx, "file_run", runBy),
    );
    return this.writeRun(
      sampleMonth,
      { ...model, sha256: model.list.fileSha256 },
      rows,
      runBy,
      settingsVersion,
    );
  }

  /** Every case of a month's file, in a fixed order. Refuses a badly written month and a month with no cases. */
  private async monthCases(sampleMonth: string) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(sampleMonth))
      throw new DomainError("bad_month", "Month must look like 2026-09", 400);
    const cases = await q<{
      id: string;
      case_type: "Active" | "Negative";
      sample_month: string;
      reviewer_id: string | null;
      data: string;
    }>(
      this.db,
      "SELECT id, case_type, sample_month, reviewer_id, data FROM cases WHERE agency_id=$1 AND sample_month=$2 AND kind='qc' ORDER BY id",
      [this.cfg.agencyId, sampleMonth],
    );
    if (!cases.length)
      throw new DomainError(
        "no_cases",
        "There are no cases for that month",
        404,
      );
    return cases;
  }

  /**
   * Stores a month run: its prediction rows, the run row, the work list (flagged cases plus a random comparison group of the same size)
   * and the audit entry. A refused run has only unavailable rows, so its work list is empty and its audit outcome is `failure` with the reason.
   */
  private async writeRun(
    sampleMonth: string,
    model: Pick<
      SecondLookModel,
      "id" | "version" | "listFile" | "budget" | "roles"
    > & { sha256: string },
    rows: PredictionRow[],
    runBy: string,
    settingsVersion: number | null,
    refused?: RefusedReason,
  ): Promise<RunSummary> {
    const seed = randomBytes(8).toString("hex");
    const flagged = rows.filter((r) => r.result === "flagged"),
      notFlagged = rows.filter((r) => r.result === "not_flagged");
    const comparison = seededShuffle(notFlagged, `${seed}:draw`).slice(
      0,
      flagged.length,
    );
    const list = seededShuffle(
      [
        ...flagged.map((r) => ({ r, arm: "flagged" as const })),
        ...comparison.map((r) => ({ r, arm: "comparison" as const })),
      ],
      `${seed}:order`,
    );
    const run: RunSummary = {
      id: randomUUID(),
      sampleMonth,
      modelId: model.id,
      modelVersion: model.version,
      listFile: model.listFile,
      listSha256: model.sha256,
      budget: model.budget,
      comparisonSeed: seed,
      nCases: rows.length,
      nFlagged: flagged.length,
      nNotFlagged: notFlagged.length,
      nUnavailable: rows.length - flagged.length - notFlagged.length,
      nComparison: comparison.length,
      runBy,
      createdAt: new Date().toISOString(),
    };
    const done = await this.db.transaction(async (tx) => {
      for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100);
        const args: unknown[] = [];
        const values = chunk.map((row, k) => {
          const o = k * 22;
          args.push(
            row.id,
            this.cfg.agencyId,
            row.caseId,
            row.runKind,
            row.sampleMonth,
            row.modelId,
            row.modelVersion,
            row.listFile,
            row.listSha256,
            row.budget,
            model.roles.join(","),
            row.result,
            row.unavailableReason,
            JSON.stringify(row.firedRanks),
            JSON.stringify(row.needs),
            JSON.stringify(row.features),
            row.errorProbability,
            row.conformalUncertainty,
            row.voteCount,
            row.expectedErrorDollars,
            row.provenance,
            row.runBy,
          );
          return `(${Array.from({ length: 22 }, (_, j) => `$${o + j + 1}`).join(",")})`;
        });
        await tx.query(
          `INSERT INTO second_look_predictions (id, agency_id, case_id, run_kind, sample_month, model_id, model_version, list_file, list_sha256, budget, roles, result, unavailable_reason, fired_ranks, needs, features, error_probability, conformal_uncertainty, vote_count, expected_error_dollars, provenance, run_by) VALUES ${values.join(",")}`,
          args,
        );
      }
      await tx.query(
        "INSERT INTO second_look_runs (id, agency_id, sample_month, model_id, model_version, list_file, list_sha256, budget, roles, comparison_seed, n_cases, n_flagged, n_not_flagged, n_unavailable, n_comparison, run_by, settings_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)",
        [
          run.id,
          this.cfg.agencyId,
          sampleMonth,
          run.modelId,
          run.modelVersion,
          run.listFile,
          run.listSha256,
          run.budget,
          model.roles.join(","),
          seed,
          run.nCases,
          run.nFlagged,
          run.nNotFlagged,
          run.nUnavailable,
          run.nComparison,
          runBy,
          settingsVersion,
        ],
      );
      for (let i = 0; i < list.length; i++)
        await tx.query(
          "INSERT INTO second_look_worklist (run_id, prediction_id, agency_id, case_id, position, arm) VALUES ($1,$2,$3,$4,$5,$6)",
          [
            run.id,
            list[i].r.id,
            this.cfg.agencyId,
            list[i].r.caseId,
            i + 1,
            list[i].arm,
          ],
        );
      return this.audit.appendIn(tx, {
        actorId: runBy,
        actorRoles: [],
        action: "second_look.file_run",
        resourceType: "second_look_run",
        resourceId: run.id,
        outcome: refused ? "failure" : "success",
        detail: {
          ...(refused ? { reason: refused } : {}),
          month: sampleMonth,
          model: run.modelId,
          version: run.modelVersion,
          list: run.listFile,
          sha256: run.listSha256,
          settings: settingsVersion,
          cases: run.nCases,
          flagged: run.nFlagged,
          unavailable: run.nUnavailable,
          comparison: run.nComparison,
        },
      });
    });
    done();
    return run;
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
      resourceType: "second_look_run",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  /**
   * Whether work on a run's list has stopped because the screen is off: the settings in force are switched off (an emergency off included),
   * or the run was made under approved settings and none are in force now. A run made outside the settings path while nothing was ever approved is not stopped.
   */
  private async listOff(runId: string): Promise<boolean> {
    const run = await one<{ settings_version: number | null }>(
      this.db,
      "SELECT settings_version FROM second_look_runs WHERE id=$1 AND agency_id=$2",
      [runId, this.cfg.agencyId],
    );
    const cur = await new SecondLookSettingsService(
      this.db,
      this.cfg,
      this.audit,
      this.dir,
    ).current();
    return (
      (cur !== null || (run?.settings_version ?? null) !== null) &&
      cur?.enabled !== true
    );
  }
  private static OFF =
    "Recheck flagged cases is switched off, so work on this list has stopped. It starts again only when the State QC Director turns it back on.";

  /**
   * The supervisor's list, in its random order. For the person working the list each item is only a case number and whether a decision has
   * been recorded; why the case is on the list (flagged or comparison) and the rules that fired show only after they record a reviewed decision
   * (reviewed with no issue, or reviewed and corrected), or to someone with state-level analytics access, so the comparison is not tipped off.
   * A "not reviewed" decision reveals nothing. While the screen is off, the person working the list is refused; analytics readers still see it.
   */
  async workList(p: Principal, runId: string): Promise<WorkItem[]> {
    const canWork = this.policy.has(p, "second_look:work"),
      canReport = this.policy.has(p, "second_look:read");
    if (p.kind !== "human" || !(canWork || canReport))
      return this.deny(
        p,
        "second_look.worklist",
        "no permission to read the screen work list",
      );
    const unblinded = canReport; // report readers see the whole list and why each case is on it; they cannot decide
    if (!unblinded && (await this.listOff(runId)))
      throw new DomainError("second_look_off", SecondLookService.OFF, 409);
    const seesAll = canReport || this.policy.has(p, "case:assign"); // a supervisor sees the whole list; anyone else sees only what was given to them
    const rows = await q<{
      position: number;
      prediction_id: string;
      case_id: string;
      arm: "flagged" | "comparison";
      case_number: string;
      fired_ranks: string;
      disposition:
        "reviewed_no_issue" | "reviewed_corrected" | "not_reviewed" | null;
      decided_at: Date | null;
      assigned_to: string | null;
    }>(
      this.db,
      `
      SELECT w.position, w.prediction_id, w.case_id, w.arm, c.case_number, pr.fired_ranks,
        (SELECT d.disposition FROM second_look_dispositions d WHERE d.run_id=w.run_id AND d.prediction_id=w.prediction_id ORDER BY d.decided_at DESC, d.id DESC LIMIT 1) AS disposition,
        (SELECT d.decided_at FROM second_look_dispositions d WHERE d.run_id=w.run_id AND d.prediction_id=w.prediction_id ORDER BY d.decided_at DESC, d.id DESC LIMIT 1) AS decided_at,
        (SELECT a.assigned_to FROM second_look_assignments a WHERE a.run_id=w.run_id AND a.prediction_id=w.prediction_id ORDER BY a.assigned_at DESC, a.id DESC LIMIT 1) AS assigned_to
      FROM second_look_worklist w JOIN cases c ON c.id=w.case_id JOIN second_look_predictions pr ON pr.id=w.prediction_id
      WHERE w.run_id=$1 AND w.agency_id=$2 ORDER BY w.position`,
      [runId, this.cfg.agencyId],
    );
    return rows
      .filter((r) => seesAll || r.assigned_to === p.id)
      .map((r) => {
        const item: WorkItem = {
          position: r.position,
          predictionId: r.prediction_id,
          caseId: r.case_id,
          caseNumber: r.case_number,
          disposition: r.disposition ?? null,
          decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
          assignedTo: r.assigned_to ?? null,
        };
        if (unblinded || (r.disposition && REVIEWED.has(r.disposition))) {
          item.arm = r.arm;
          item.firedRanks = JSON.parse(r.fired_ranks);
        }
        return item;
      });
  }

  /**
   * Records what the supervisor did with one case on the list. Decisions are never edited: a later one is a new row and the newest counts.
   * A case that was not reviewed needs a reason of at least 10 characters. A reviewed decision is final, because it shows why the case is listed:
   * a later decision on that case is refused, so seeing the arm cannot change the answer. No household-facing action follows from a decision here.
   * Refused while the screen is off.
   */
  async recordDisposition(
    p: Principal,
    runId: string,
    predictionId: string,
    disposition: Disposition,
    reason?: string,
  ): Promise<WorkItem> {
    if (p.kind !== "human" || !this.policy.has(p, "second_look:work"))
      return this.deny(
        p,
        "second_look.disposition",
        "no permission to record a decision on the screen work list",
      );
    if (!DISPOSITIONS.includes(disposition))
      throw new DomainError(
        "bad_disposition",
        "Choose reviewed with no issue, reviewed and corrected, or not reviewed",
        400,
      );
    const text = (reason ?? "").trim();
    if (disposition === "not_reviewed" && text.length < 10)
      throw new DomainError(
        "reason_required",
        "Say why the case was not reviewed (at least 10 characters)",
        400,
      );
    const item = await one<{ ok: number }>(
      this.db,
      "SELECT 1 AS ok FROM second_look_worklist WHERE run_id=$1 AND prediction_id=$2 AND agency_id=$3",
      [runId, predictionId, this.cfg.agencyId],
    );
    if (!item)
      throw new DomainError(
        "not_found",
        "That case is not on this work list",
        404,
      );
    if (await this.listOff(runId))
      throw new DomainError("second_look_off", SecondLookService.OFF, 409);
    if (!this.policy.has(p, "case:assign")) {
      // a reviewer decides only the cases a supervisor gave them
      const mine = await one<{ assigned_to: string }>(
        this.db,
        "SELECT assigned_to FROM second_look_assignments WHERE run_id=$1 AND prediction_id=$2 ORDER BY assigned_at DESC, id DESC LIMIT 1",
        [runId, predictionId],
      );
      if (mine?.assigned_to !== p.id)
        return this.deny(
          p,
          "second_look.disposition",
          "that case on the screen work list is not assigned to you",
        );
    }
    const done = await this.db.transaction(async (tx) => {
      const prev = (
        await tx.query<{ disposition: string }>(
          "SELECT disposition FROM second_look_dispositions WHERE run_id=$1 AND prediction_id=$2 ORDER BY decided_at DESC, id DESC LIMIT 1",
          [runId, predictionId],
        )
      ).rows.at(0);
      if (prev && REVIEWED.has(prev.disposition))
        throw new DomainError(
          "already_reviewed",
          "A review decision is already recorded for this case, so it cannot be changed.",
          409,
        );
      await tx.query(
        "INSERT INTO second_look_dispositions (id, agency_id, run_id, prediction_id, disposition, reason, decided_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [
          randomUUID(),
          this.cfg.agencyId,
          runId,
          predictionId,
          disposition,
          text || null,
          p.id,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "second_look.disposition",
        resourceType: "second_look_run",
        resourceId: runId,
        outcome: "success",
        detail: { predictionId, disposition },
      });
    });
    done();
    const list = await this.workList({ ...p, roles: p.roles }, runId);
    return list.find((x) => x.predictionId === predictionId)!;
  }

  /**
   * A supervisor gives one case on the list to one of their own QC reviewers (one who reports to them). A later assignment replaces the
   * earlier one in the list; every assignment is kept. The reviewer then sees and decides only the cases given to them. Refused while the screen is off.
   */
  async assign(
    p: Principal,
    runId: string,
    predictionId: string,
    assigneeId: string,
  ): Promise<WorkItem> {
    if (
      p.kind !== "human" ||
      !this.policy.has(p, "second_look:work") ||
      !this.policy.has(p, "case:assign")
    )
      return this.deny(
        p,
        "second_look.assign",
        "no permission to assign cases on the screen work list",
      );
    const item = await one<{ ok: number }>(
      this.db,
      "SELECT 1 AS ok FROM second_look_worklist WHERE run_id=$1 AND prediction_id=$2 AND agency_id=$3",
      [runId, predictionId, this.cfg.agencyId],
    );
    if (!item)
      throw new DomainError(
        "not_found",
        "That case is not on this work list",
        404,
      );
    if (await this.listOff(runId))
      throw new DomainError("second_look_off", SecondLookService.OFF, 409);
    const who = await one<{ id: string }>(
      this.db,
      `SELECT u.id FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role_id IN (${roleSql(this.cfg, "reviewer")})
      WHERE u.id=$1 AND u.agency_id=$2 AND u.kind='human' AND u.status='active' AND u.supervisor_id=$3`,
      [assigneeId, this.cfg.agencyId, p.id],
    );
    if (!who)
      throw new DomainError(
        "bad_assignee",
        "Choose an active QC reviewer who reports to you",
        400,
      );
    const done = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO second_look_assignments (id, agency_id, run_id, prediction_id, assigned_to, assigned_by) VALUES ($1,$2,$3,$4,$5,$6)",
        [
          randomUUID(),
          this.cfg.agencyId,
          runId,
          predictionId,
          assigneeId,
          p.id,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "second_look.assign",
        resourceType: "second_look_run",
        resourceId: runId,
        outcome: "success",
        detail: { predictionId, assignedTo: assigneeId },
      });
    });
    done();
    return (await this.workList(p, runId)).find(
      (x) => x.predictionId === predictionId,
    )!;
  }

  /**
   * Runs the screen over a month under the approved settings (see SecondLookSettingsService): refused when nothing is approved or the screen is off,
   * and the settings version is recorded on the run. Only second_look:run may start one by hand.
   */
  async runAs(p: Principal, sampleMonth: string): Promise<RunSummary> {
    if (p.kind !== "human" || !this.policy.has(p, "second_look:run"))
      return this.deny(
        p,
        "second_look.file_run",
        "no permission to start a screen run",
      );
    return this.runUnderSettings(sampleMonth, p.id);
  }

  /** The scheduled scoring job's entry point: the same settings gate, under the job's own service account. */
  async runJob(sampleMonth: string, jobId: string): Promise<RunSummary> {
    if (!/^job:[a-z0-9_.-]+$/.test(jobId))
      throw new DomainError(
        "bad_job",
        "A scheduled run must name its job (job:name)",
        400,
      );
    return this.runUnderSettings(sampleMonth, jobId);
  }

  private async runUnderSettings(
    sampleMonth: string,
    runBy: string,
  ): Promise<RunSummary> {
    const cur = await new SecondLookSettingsService(
      this.db,
      this.cfg,
      this.audit,
      this.dir,
    ).current();
    if (!cur?.enabled)
      throw new DomainError(
        "second_look_off",
        "Recheck flagged cases is off. Settings must be approved and enabled before it can run",
        409,
      );
    // The approval rests on evidence that scored one exact file. A list published again since then is not the approved list.
    const ev = cur.evidenceId
      ? await one<{ rules_sha256: string; code_sha256: string }>(
          this.db,
          "SELECT rules_sha256, code_sha256 FROM second_look_evidence WHERE id=$1 AND agency_id=$2",
          [cur.evidenceId, this.cfg.agencyId],
        )
      : null;
    const approved = ev?.rules_sha256 ?? null;
    const name = JSON.stringify(cur.listFile);
    let model: SecondLookModel;
    try {
      model = loadSecondLookModel(cur.listFile, this.dir, cur.roles);
    } catch (e) {
      if (!(e instanceof RuleListError)) throw e;
      return this.refuse(
        sampleMonth,
        cur,
        approved,
        runBy,
        "bad_list",
        `The rule list ${name} cannot be used, so no case was scored: ${e.message}. Until then, turn Recheck flagged cases off`,
      );
    }
    if (approved !== model.list.fileSha256)
      return this.refuse(
        sampleMonth,
        cur,
        approved,
        runBy,
        "list_changed",
        `The rule list ${name} is not the file that was approved: it was published again after its evidence was prepared. Turn Recheck flagged cases off, prepare new evidence for the list as it is now, then propose and approve the change again.`,
      );
    // The approval also rests on the scoring code that scored the evidence. Other code running now is not the approved model.
    if (ev?.code_sha256 !== runningCodeSha256())
      return this.refuse(
        sampleMonth,
        cur,
        approved,
        runBy,
        "list_changed",
        `The scoring code changed after the evidence for ${name} was prepared, so the approval does not cover the code running now. Turn Recheck flagged cases off, prepare new evidence for the list with the code running now, then propose and approve the change again`,
      );
    return this.scoreFile(sampleMonth, model, runBy, cur.version);
  }

  /**
   * A month run whose approved list is not loaded (GRD-09): every case of the month is recorded as unavailable, with the refusal's code
   * as the reason and the digest the approval scored, so the case page and the run list show why no score exists. Then the refusal is
   * thrown (409). With no approval digest to record (no evidence row), or no case in the month, no prediction is written: one
   * second_look.file_run failure entry with the reason goes on the audit chain and the refusal is thrown (AU-2, AU-12).
   */
  private async refuse(
    sampleMonth: string,
    cur: { listFile: string; roles: ("core" | "buffer")[]; version: number },
    approvedSha256: string | null,
    runBy: string,
    code: RefusedReason,
    message: string,
  ): Promise<never> {
    const why = new DomainError(code, message, 409);
    const auditOnly = async (): Promise<never> => {
      await this.audit.append({
        actorId: runBy,
        actorRoles: [],
        action: "second_look.file_run",
        resourceType: "second_look_run",
        outcome: "failure",
        detail: {
          reason: code,
          month: sampleMonth,
          list: cur.listFile,
          sha256: approvedSha256 ?? "",
          settings: cur.version,
          cases: 0,
        },
      });
      throw why;
    };
    if (approvedSha256 === null) return auditOnly();
    // A month with no cases has nothing to record but the audit entry; the refusal is still what the person needs to see.
    const cases = await this.monthCases(sampleMonth).catch(() => null);
    if (!cases) return auditOnly();
    const model = {
      ...modelIdentity(cur.listFile, approvedSha256),
      listFile: cur.listFile,
      roles: cur.roles,
      sha256: approvedSha256,
    };
    const rows = cases.map((c): PredictionRow => ({
      id: randomUUID(),
      caseId: c.id,
      runKind: "file_run",
      sampleMonth: String(c.sample_month),
      modelId: model.id,
      modelVersion: model.version,
      listFile: model.listFile,
      listSha256: model.sha256,
      budget: model.budget,
      result: "unavailable",
      unavailableReason: code,
      firedRanks: [],
      needs: [],
      features: {},
      errorProbability: null,
      conformalUncertainty: null,
      voteCount: null,
      expectedErrorDollars: null,
      provenance: "unvalidated_prior",
      runBy,
      createdAt: new Date().toISOString(),
    }));
    await this.writeRun(sampleMonth, model, rows, runBy, cur.version, code);
    throw why;
  }

  /**
   * How the run went, for reporting: counts, how much of the list has a decision, and among decided cases the share each group had corrected.
   * That comparison is what shows whether flagging picks out more problems than chance. It carries no names or figures.
   */
  async runReport(p: Principal, runId: string): Promise<RunReport> {
    if (p.kind !== "human" || !this.policy.has(p, "second_look:read"))
      return this.deny(
        p,
        "second_look.report",
        "no permission to read screen reports",
      );
    const run = await one<SecondLookRunRow>(
      this.db,
      "SELECT * FROM second_look_runs WHERE id=$1 AND agency_id=$2",
      [runId, this.cfg.agencyId],
    );
    if (!run) throw new DomainError("not_found", "Run not found", 404);
    const rows = await q<{
      arm: "flagged" | "comparison";
      disposition:
        "reviewed_no_issue" | "reviewed_corrected" | "not_reviewed" | null;
    }>(
      this.db,
      `
      SELECT w.arm, (SELECT d.disposition FROM second_look_dispositions d WHERE d.run_id=w.run_id AND d.prediction_id=w.prediction_id ORDER BY d.decided_at DESC, d.id DESC LIMIT 1) AS disposition
      FROM second_look_worklist w WHERE w.run_id=$1 AND w.agency_id=$2`,
      [runId, this.cfg.agencyId],
    );
    const arm = (a: "flagged" | "comparison") => {
      const g = rows.filter((r) => r.arm === a);
      const reviewed = g.filter(
        (r) =>
          r.disposition === "reviewed_no_issue" ||
          r.disposition === "reviewed_corrected",
      );
      return {
        onList: g.length,
        decided: g.filter((r) => r.disposition).length,
        notReviewed: g.filter((r) => r.disposition === "not_reviewed").length,
        reviewed: reviewed.length,
        corrected: reviewed.filter(
          (r) => r.disposition === "reviewed_corrected",
        ).length,
      };
    };
    return {
      runId,
      sampleMonth: run.sample_month,
      nCases: run.n_cases,
      nFlagged: run.n_flagged,
      nNotFlagged: run.n_not_flagged,
      nUnavailable: run.n_unavailable,
      nComparison: run.n_comparison,
      provenance: "unvalidated_prior",
      flagged: arm("flagged"),
      comparison: arm("comparison"),
    };
  }

  /** Runs, newest first, so a person can open the work list or report of one. Counts only; the seed that fixed the comparison draw is not returned, so nobody can rebuild which cases were the comparison. */
  async runs(p: Principal): Promise<Omit<RunSummary, "comparisonSeed">[]> {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "second_look:work") ||
        this.policy.has(p, "second_look:read") ||
        this.policy.has(p, "second_look:run")
      )
    )
      return this.deny(
        p,
        "second_look.runs",
        "no permission to list screen runs",
      );
    const rows = await q<SecondLookRunRow>(
      this.db,
      "SELECT * FROM second_look_runs WHERE agency_id=$1 ORDER BY created_at DESC, id LIMIT 100",
      [this.cfg.agencyId],
    );
    return rows.map((r) => ({
      id: r.id,
      sampleMonth: r.sample_month,
      modelId: r.model_id,
      modelVersion: r.model_version,
      listFile: r.list_file,
      listSha256: r.list_sha256,
      budget: r.budget,
      nCases: r.n_cases,
      nFlagged: r.n_flagged,
      nNotFlagged: r.n_not_flagged,
      nUnavailable: r.n_unavailable,
      nComparison: r.n_comparison,
      runBy: r.run_by,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  /** The supervisor's own QC reviewers, for assigning cases on the work list. */
  async myReviewers(p: Principal): Promise<{ id: string; name: string }[]> {
    if (
      p.kind !== "human" ||
      !this.policy.has(p, "second_look:work") ||
      !this.policy.has(p, "case:assign")
    )
      return this.deny(
        p,
        "second_look.reviewers",
        "no permission to assign cases on the screen work list",
      );
    const rows = await q<{ id: string; display_name: string }>(
      this.db,
      `SELECT u.id, u.display_name FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role_id IN (${roleSql(this.cfg, "reviewer")})
      WHERE u.agency_id=$1 AND u.kind='human' AND u.status='active' AND u.supervisor_id=$2 ORDER BY u.display_name, u.id`,
      [this.cfg.agencyId, p.id],
    );
    return rows.map((r) => ({ id: r.id, name: r.display_name }));
  }

  /** The history of a case for someone who may read screen reports. The caller has already checked that the person may read the case. */
  async historyAs(p: Principal, caseId: string): Promise<PredictionRow[]> {
    if (p.kind !== "human" || !this.policy.has(p, "second_look:read"))
      return this.deny(
        p,
        "second_look.case_history",
        "no permission to read screen results for a case",
      );
    return this.history(caseId);
  }

  /** Every recorded look at a case, newest first. The caller checks that the person may read the case. */
  async history(caseId: string): Promise<PredictionRow[]> {
    const rows = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      run_kind: "sampled_case" | "file_run";
      sample_month: string;
      model_id: string;
      model_version: string;
      list_file: string;
      list_sha256: string;
      budget: "05" | "10" | "learned";
      roles: string;
      result: "flagged" | "not_flagged" | "unavailable";
      unavailable_reason: string | null;
      fired_ranks: string;
      needs: string;
      features: string;
      error_probability: number | null;
      conformal_uncertainty: PredictionRow["conformalUncertainty"];
      vote_count: number | null;
      expected_error_dollars: number | null;
      provenance: "unvalidated_prior" | "validated";
      run_by: string;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM second_look_predictions WHERE case_id=$1 AND agency_id=$2 ORDER BY created_at DESC, id",
      [caseId, this.cfg.agencyId],
    );
    return rows.map((r) => ({
      id: r.id,
      caseId: r.case_id,
      runKind: r.run_kind,
      sampleMonth: r.sample_month,
      modelId: r.model_id,
      modelVersion: r.model_version,
      listFile: r.list_file,
      listSha256: r.list_sha256,
      budget: r.budget,
      result: r.result,
      unavailableReason: r.unavailable_reason as UnavailableReason | null,
      firedRanks: JSON.parse(r.fired_ranks),
      needs: JSON.parse(r.needs),
      features: JSON.parse(r.features),
      errorProbability: r.error_probability ?? null,
      conformalUncertainty: r.conformal_uncertainty ?? null,
      voteCount: r.vote_count ?? null,
      expectedErrorDollars: r.expected_error_dollars ?? null,
      provenance: r.provenance,
      runBy: r.run_by,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }
}
