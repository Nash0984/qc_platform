// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the risk screen on a sampled case: reads the certified figures, scores them against a loaded rule list, stores one append-only prediction row, and (only when flagged) opens one HG-2 suggestion for the case's reviewer. It never reads or writes the QC sample tables.
 * @module domain/screenService
 * @remarks
 * Data handled: case figures (income, deductions, household size) from the case record, the list's fired rule ranks, and the reviewer's id; the audit entry holds the result and reason but not the figures.
 * Access: scoring is called by server code on behalf of a signed-in user; the suggestion is assigned to the case's reviewer and decided only by a qc_reviewer through the HG-2 route.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { one, q } from '../db/client.js';
import type { TenantConfig } from '../config.js';
import type { Audit } from '../audit/chain.js';
import { calc, type CalcResult, type Inputs } from './calc.js';
import type { QcRules } from './qcRules.js';
import { DomainError } from './errors.js';
import { screenFeatures, FEATURE_NAMES, type CertFacts, type FeatureSet } from './screenFeatures.js';
import { loadDeliveredList, screenCase, type CaseScreen, type RuleList } from './screenRules.js';

/** What was run: the list file, its trusted digest, the review budget and which rule roles were active. */
export interface ScreenModel {
  id: string; version: string; listFile: string; budget: '05' | '10'; roles: ('core' | 'buffer')[]; list: RuleList;
}
export const MODEL_ID = 'snap_qc_rule_list';
const SOURCE_VERSION = 'giannella-v2.7.0';
export const SCREEN_DIR = 'config/screening/giannella-snap-qc';

/** Builds the model identity for a delivered list, from the manifest. The file name carries the budget (budget05 or budget10). */
export function loadScreenModel(listFile: string, dir: string = SCREEN_DIR, roles: ('core' | 'buffer')[] = ['core']): ScreenModel {
  const m = /budget(05|10)\.csv$/.exec(listFile);
  if (!m) throw new DomainError('bad_model', 'List file name must end in budget05.csv or budget10.csv', 400);
  return { id: MODEL_ID, version: SOURCE_VERSION, listFile, budget: m[1] as '05' | '10', roles, list: loadDeliveredList(dir, listFile) };
}

export type UnavailableReason = Extract<CaseScreen, { status: 'unavailable' }>['reason'] | 'case_type_not_modelled' | 'calculation_failed' | 'case_data_unreadable';
export type ScreenResult = 'flagged' | 'not_flagged' | 'unavailable';
export interface PredictionRow {
  id: string; caseId: string | null; runKind: 'sampled_case' | 'file_run'; sampleMonth: string; modelId: string; modelVersion: string; listFile: string; listSha256: string; budget: string;
  result: ScreenResult; unavailableReason: UnavailableReason | null; firedRanks: number[]; needs: string[]; features: Record<string, number | null>; provenance: 'unvalidated_prior' | 'validated'; runBy: string; createdAt: string;
}

const DataSchema = z.object({ ew: z.object({ hh: z.number() }).passthrough(), face: z.object({ program: z.string() }).passthrough() }).passthrough();
const featureValues = (f: FeatureSet): Record<string, number | null> => Object.fromEntries(FEATURE_NAMES.map((n) => [n, f[n].ok ? (f[n] as { value: number }).value : null]));

/**
 * The risk screen as it touches cases. It records what it saw and, for a flagged sampled case, opens one human decision (HG-2).
 * It reads cases and writes only screen_predictions, hitl_tasks and the audit log. It has no access to the sample tables or to
 * sample selection, by construction (test/screenService.test.ts reads this file and the migration to prove it).
 */
export class ScreenService {
  constructor(private db: Db, private cfg: TenantConfig, private audit: Audit, private qc: QcRules) {}

  /** Facts the case record carries beyond the FNS-380 inputs. Empty until the case-record plumbing supplies them; each missing one makes only its own feature unavailable. */
  protected certFacts(_data: unknown): CertFacts { return {}; }

  /**
   * Screens one case already drawn for the QC sample, using only the agency's certified figures (the EW side), never the reviewer's.
   * Writes one prediction row. A flagged case also gets one open HG-2 suggestion for the assigned reviewer; an unavailable result is recorded and shown
   * but never blocks the case. `runBy` is a user id or a job name; the caller authorises the run.
   */
  async scoreSampledCase(caseId: string, model: ScreenModel, runBy: string): Promise<PredictionRow> {
    const c = await one<any>(this.db, 'SELECT id, case_type, sample_month, reviewer_id, data FROM cases WHERE id=$1 AND tenant_id=$2', [caseId, this.cfg.tenantId]);
    if (!c) throw new DomainError('not_found', 'Case not found', 404);
    const base = { caseId: c.id as string, sampleMonth: String(c.sample_month) };
    let screen: CaseScreen | { status: 'unavailable'; reason: UnavailableReason; needs: string[] }; let features: Record<string, number | null> = {};
    try {
      if (c.case_type === 'Negative') screen = { status: 'unavailable', reason: 'case_type_not_modelled', needs: [] };
      else {
        const parsed = DataSchema.safeParse(JSON.parse(c.data));
        if (!parsed.success) screen = { status: 'unavailable', reason: 'case_data_unreadable', needs: [] };
        else {
          const ew = parsed.data.ew as unknown as Inputs;
          let result: CalcResult | undefined;
          try { result = calc(ew, this.qc.context(base.sampleMonth)); } catch { /* a figure the computation refuses is recorded as unavailable below */ }
          if (!result) screen = { status: 'unavailable', reason: 'calculation_failed', needs: [] };
          else { const f = screenFeatures({ ew, result, cert: this.certFacts(parsed.data) }); features = featureValues(f); screen = screenCase(model.list, f, { roles: model.roles }); }
        }
      }
    } catch { screen = { status: 'unavailable', reason: 'case_data_unreadable', needs: [] }; }

    const row: PredictionRow = {
      id: randomUUID(), caseId: base.caseId, runKind: 'sampled_case', sampleMonth: base.sampleMonth, modelId: model.id, modelVersion: model.version, listFile: model.listFile, listSha256: model.list.fileSha256, budget: model.budget,
      result: screen.status === 'flagged' ? 'flagged' : screen.status === 'not_flagged' ? 'not_flagged' : 'unavailable',
      unavailableReason: screen.status === 'unavailable' ? screen.reason : null,
      firedRanks: screen.status === 'flagged' ? screen.firedRanks : [], needs: screen.status === 'unavailable' ? screen.needs : [], features, provenance: 'unvalidated_prior', runBy, createdAt: new Date().toISOString(),
    };
    const ruleText = row.firedRanks.map((r) => model.list.rules.find((x) => x.rank === r)?.text).filter(Boolean);
    const gate = this.cfg.humanGates.find((g) => g.id === 'HG-2');
    const done = await this.db.transaction(async (tx) => {
      await tx.query(
        'INSERT INTO screen_predictions (id, tenant_id, case_id, run_kind, sample_month, model_id, model_version, list_file, list_sha256, budget, roles, result, unavailable_reason, fired_ranks, needs, features, provenance, run_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)',
        [row.id, this.cfg.tenantId, row.caseId, row.runKind, row.sampleMonth, row.modelId, row.modelVersion, row.listFile, row.listSha256, row.budget, model.roles.join(','), row.result, row.unavailableReason, JSON.stringify(row.firedRanks), JSON.stringify(row.needs), JSON.stringify(row.features), row.provenance, row.runBy]);
      if (row.result === 'flagged' && gate) {
        const prior = await q<any>(tx, "SELECT payload FROM hitl_tasks WHERE case_id=$1 AND tenant_id=$2 AND gate_id='HG-2' AND kind='risk-screen'", [row.caseId, this.cfg.tenantId]);
        const already = prior.some((t) => { try { return JSON.parse(t.payload).listSha256 === row.listSha256; } catch { return false; } });
        if (!already) await tx.query('INSERT INTO hitl_tasks (id, tenant_id, gate_id, kind, case_id, required_role, assignee_id, payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [randomUUID(), this.cfg.tenantId, 'HG-2', 'risk-screen', row.caseId, gate.requiredRole, c.reviewer_id ?? null,
            JSON.stringify({ predictionId: row.id, listSha256: row.listSha256, firedRanks: row.firedRanks, rules: ruleText, provenance: row.provenance, note: 'This case matches a pattern seen in past payment errors. It is a reason to look closely, not a finding.' })]);
      }
      return this.audit.appendIn(tx, { actorId: runBy, actorRoles: [], action: 'screen.run', resourceType: 'case', resourceId: row.caseId ?? '', outcome: 'success', detail: { result: row.result, reason: row.unavailableReason, model: row.modelId, version: row.modelVersion, list: row.listFile, sha256: row.listSha256 } });
    });
    done();
    return row;
  }

  /** Every recorded look at a case, newest first. The caller checks that the person may read the case. */
  async history(caseId: string): Promise<PredictionRow[]> {
    const rows = await q<any>(this.db, 'SELECT * FROM screen_predictions WHERE case_id=$1 AND tenant_id=$2 ORDER BY created_at DESC, id', [caseId, this.cfg.tenantId]);
    return rows.map((r) => ({ id: r.id, caseId: r.case_id, runKind: r.run_kind, sampleMonth: r.sample_month, modelId: r.model_id, modelVersion: r.model_version, listFile: r.list_file, listSha256: r.list_sha256, budget: r.budget, result: r.result, unavailableReason: r.unavailable_reason, firedRanks: JSON.parse(r.fired_ranks), needs: JSON.parse(r.needs), features: JSON.parse(r.features), provenance: r.provenance, runBy: r.run_by, createdAt: new Date(r.created_at).toISOString() }));
  }
}
