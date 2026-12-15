// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Pre-registers and analyzes agency-authorized advisory impact studies without retaining row-level outcomes.
 * @module domain/advisory_impact
 * @remarks Data handled: study design, data-use references, digests, and aggregate outcomes. Opaque case rows exist only in memory during attestation and analysis.
 * Access: second_look:configure to prepare, attest, or analyze; second_look:read or second_look:configure to view; HG-10 with a separate human decision to authorize.
 */
import {createHash, randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Audit} from '../audit/chain.js';
import type {AgencyConfig} from '../config.js';
import {one, q, type Db} from '../db/client.js';
import {DomainError} from './errors.js';
import {
  type AdvisoryImpactResult,
  type ImpactOutcomeRow,
} from './advisory_impact_evaluation.js';
import type {ModelMonitoringService} from './model_monitoring.js';
import {Policy, type Principal} from '../policy/permissions.js';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM months');
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const referenceCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{2,159}$/, 'Use a short reference code');
const studyProtocolSchema = z
  .object({
    title: z.string().trim().min(5).max(160),
    workflow: z.string().trim().min(10).max(1000),
    eligiblePopulation: z.string().trim().min(10).max(2000),
    originalInputSnapshotReference: referenceCode,
    comparison: z.literal('advisory_available_vs_usual_practice'),
    analysisMethod: z.enum([
      'fisher_exact_complete_case_randomization',
      'cluster_permutation_complete_randomization',
    ]),
    assignmentUnit: z.enum(['case', 'worker_team', 'office']),
    randomizationMethod: z.literal('randomized'),
    spilloverPlan: z.string().trim().min(10).max(2000),
    primaryOutcome: z.literal('independent_counted_qc_error'),
    outcomeDefinition: z.string().trim().min(10).max(1200),
    blindedQcAssessment: z.literal(true),
    baseline: z.object({start: month, end: month}).strict(),
    followup: z.object({start: month, end: month}).strict(),
    power: z
      .object({
        baselineErrorRate: z.number().min(0.0001).max(0.9999),
        minimumDetectableReduction: z.number().min(0.0001).max(0.9999),
        alpha: z.number().min(0.001).max(0.2),
        targetPower: z.number().min(0.5).max(0.999),
        plannedOutcomeCountPerArm: z.number().int().min(1).max(1_000_000),
        minimumClustersPerArm: z.number().int().min(2).max(100_000),
        method: z.string().trim().min(5).max(240),
      })
      .strict(),
    reviewCapacity: z
      .object({
        plannedCasesPerWeek: z.number().int().min(1).max(1_000_000),
        plannedReviewerHoursPerWeek: z.number().min(0.1).max(100_000),
      })
      .strict(),
    measures: z
      .object({
        burdenDefinition: z.string().trim().min(5).max(500),
        burdenUnit: z.string().trim().min(1).max(80),
        processingDelayDefinition: z.string().trim().min(5).max(500),
        reviewTimeDefinition: z.string().trim().min(5).max(500),
        missingOutcomePlan: z.string().trim().min(10).max(2000),
      })
      .strict(),
    subgroupPlans: z
      .array(
        z
          .object({
            dimension: z.enum(['household_size', 'geography']),
            allowedValues: z
              .array(z.string().trim().min(1).max(80))
              .min(2)
              .max(20),
            minimumCases: z.number().int().min(1).max(1_000_000),
            lawfulBasisReference: referenceCode,
          })
          .strict(),
      )
      .max(4),
    preserveFederalQcSample: z.literal(true),
    preserveRequiredAssistance: z.literal(true),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.baseline.start > v.baseline.end)
      ctx.addIssue({
        code: 'custom',
        path: ['baseline', 'end'],
        message: 'Baseline end must not precede its start',
      });
    if (v.followup.start > v.followup.end)
      ctx.addIssue({
        code: 'custom',
        path: ['followup', 'end'],
        message: 'Follow-up end must not precede its start',
      });
    if (v.baseline.end >= v.followup.start)
      ctx.addIssue({
        code: 'custom',
        path: ['followup', 'start'],
        message: 'Follow-up must start after the baseline period',
      });
    if (v.power.minimumDetectableReduction >= v.power.baselineErrorRate)
      ctx.addIssue({
        code: 'custom',
        path: ['power', 'minimumDetectableReduction'],
        message:
          'Minimum detectable reduction must be below the baseline error rate',
      });
    if (
      v.assignmentUnit === 'case' &&
      v.analysisMethod !== 'fisher_exact_complete_case_randomization'
    )
      ctx.addIssue({
        code: 'custom',
        path: ['analysisMethod'],
        message:
          'Case-level studies must use fisher_exact_complete_case_randomization',
      });
    if (
      v.assignmentUnit !== 'case' &&
      v.analysisMethod !== 'cluster_permutation_complete_randomization'
    )
      ctx.addIssue({
        code: 'custom',
        path: ['analysisMethod'],
        message:
          'Cluster-level studies must use cluster_permutation_complete_randomization',
      });
    const seenDimensions = new Set<string>();
    for (const [index, plan] of v.subgroupPlans.entries()) {
      if (seenDimensions.has(plan.dimension))
        ctx.addIssue({
          code: 'custom',
          path: ['subgroupPlans', index, 'dimension'],
          message: 'A subgroup dimension can be planned only once',
        });
      seenDimensions.add(plan.dimension);
      if (new Set(plan.allowedValues).size !== plan.allowedValues.length)
        ctx.addIssue({
          code: 'custom',
          path: ['subgroupPlans', index, 'allowedValues'],
          message: 'Subgroup values must be distinct',
        });
    }
  });

const impactRowSchema = z
  .object({
    caseKey: digest,
    assignmentUnitKey: digest,
    arm: z.enum(['baseline', 'advisory_available', 'usual_practice']),
    period: z.enum(['baseline', 'followup']),
    caseMonth: month,
    qcError: z.boolean().nullable(),
    advisoryFlag: z.enum(['flagged', 'not_flagged', 'unavailable']),
    reviewMinutes: z.number().min(0).max(1_000_000).nullable(),
    processingDelayDays: z.number().min(0).max(100_000).nullable(),
    burdenValue: z.number().min(0).max(1_000_000).nullable(),
    requiredAssistanceAvailable: z.boolean(),
    subgroupValues: z.record(
      z.string().min(1).max(80),
      z.string().min(1).max(80),
    ),
  })
  .strict();
const rowsSchema = z.array(impactRowSchema).min(1).max(100_000);
const blindedOutcomeSchema = z
  .object({
    caseKey: digest,
    caseMonth: month,
    qcError: z.boolean(),
  })
  .strict();
const blindedOutcomesSchema = z.array(blindedOutcomeSchema).min(1).max(100_000);
const allocationSchema = z
  .object({
    caseKey: digest,
    assignmentUnitKey: digest,
    arm: z.enum(['advisory_available', 'usual_practice']),
  })
  .strict();
const allocationsSchema = z.array(allocationSchema).min(1).max(100_000);

type StudyProtocol = z.infer<typeof studyProtocolSchema>;
interface StudyRow {
  id: string;
  agency_id: string;
  protocol: StudyProtocol | string;
  protocol_sha256: string;
  status: 'draft' | 'submitted' | 'authorized' | 'rejected';
  created_by: string;
  decided_by: string | null;
  authorization_reference: string | null;
  decision_note: string | null;
  created_at: Date | string;
  submitted_at: Date | string | null;
  decided_at: Date | string | null;
}
interface AttestationRow {
  id: string;
  study_id: string;
  agency_id: string;
  source_sha256: string;
  source_reference: string;
  record_count: number;
  blinded_closed_qc: boolean;
  attested_by: string;
  attested_at: Date | string;
}
interface AssignmentAttestationRow {
  id: string;
  study_id: string;
  agency_id: string;
  source_sha256: string;
  source_reference: string;
  record_count: number;
  randomization_verified: boolean;
  attested_by: string;
  attested_at: Date | string;
}

const parsedJson = <T>(value: T | string): T =>
  typeof value === 'string' ? (JSON.parse(value) as T) : value;

function normalizedImpactRows(rows: readonly ImpactOutcomeRow[]): string {
  return JSON.stringify(
    [...rows]
      .sort((a, b) => a.caseKey.localeCompare(b.caseKey))
      .map(r => ({
        caseKey: r.caseKey,
        assignmentUnitKey: r.assignmentUnitKey,
        arm: r.arm,
        period: r.period,
        caseMonth: r.caseMonth,
        qcError: r.qcError,
        advisoryFlag: r.advisoryFlag,
        reviewMinutes: r.reviewMinutes,
        processingDelayDays: r.processingDelayDays,
        burdenValue: r.burdenValue,
        requiredAssistanceAvailable: r.requiredAssistanceAvailable,
        subgroupValues: Object.fromEntries(
          Object.entries(r.subgroupValues).sort(([a], [b]) =>
            a.localeCompare(b),
          ),
        ),
      })),
  );
}

export function impactRowsDigest(rows: readonly ImpactOutcomeRow[]): string {
  return createHash('sha256').update(normalizedImpactRows(rows)).digest('hex');
}

function impactOutcomeDigest(
  rows: readonly z.infer<typeof blindedOutcomeSchema>[],
): string {
  const normalized = [...rows]
    .sort((a, b) => a.caseKey.localeCompare(b.caseKey))
    .map(r => ({
      caseKey: r.caseKey,
      caseMonth: r.caseMonth,
      qcError: r.qcError,
    }));
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

function impactAllocationDigest(
  rows: readonly z.infer<typeof allocationSchema>[],
): string {
  const normalized = [...rows]
    .sort((a, b) => a.caseKey.localeCompare(b.caseKey))
    .map(r => ({
      caseKey: r.caseKey,
      assignmentUnitKey: r.assignmentUnitKey,
      arm: r.arm,
    }));
  return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

export interface ImpactStudyView {
  id: string;
  status: StudyRow['status'];
  protocol: StudyProtocol;
  protocolSha256: string;
  createdAt: string;
  submittedAt: string | null;
  authorization: {
    reference: string;
    decidedAt: string;
    decisionNote: string;
  } | null;
  latestRun: {
    id: string;
    sourceSha256: string;
    attestationId: string;
    allocationAttestationId: string;
    analyzedAt: string;
    result: AdvisoryImpactResult;
  } | null;
  attestations: {
    id: string;
    sourceSha256: string;
    sourceReference: string;
    recordCount: number;
    attestedAt: string;
  }[];
  allocationAttestations: {
    id: string;
    sourceSha256: string;
    sourceReference: string;
    recordCount: number;
    attestedAt: string;
  }[];
}

export class AdvisoryImpactService {
  private readonly policy: Policy;

  constructor(
    private readonly db: Db,
    private readonly cfg: AgencyConfig,
    private readonly audit: Audit,
    private readonly monitoring: ModelMonitoringService,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    id: string | undefined,
    why: string,
    step = false,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'advisory_impact_study',
      resourceId: id,
      outcome: 'deny',
      detail: {reason: why},
    });
    throw new DomainError(
      step ? 'step_up_required' : 'forbidden',
      why,
      step ? 401 : 403,
    );
  }

  private async mustConfigure(p: Principal, action: string): Promise<void> {
    if (p.kind !== 'human' || !this.policy.has(p, 'second_look:configure'))
      await this.deny(
        p,
        action,
        undefined,
        'no permission to manage advisory impact studies',
      );
  }

  private async row(id: string): Promise<StudyRow> {
    const r = await one<StudyRow>(
      this.db,
      'SELECT * FROM advisory_impact_studies WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError('not_found', 'Study not found', 404);
    return r;
  }

  async list(p: Principal): Promise<ImpactStudyView[]> {
    if (
      p.kind !== 'human' ||
      !this.policy.hasAny(p, ['second_look:configure', 'second_look:read'])
    )
      await this.deny(
        p,
        'second_look.impact.read',
        undefined,
        'no permission to read advisory impact studies',
      );
    const studies = await q<StudyRow>(
      this.db,
      'SELECT * FROM advisory_impact_studies WHERE agency_id=$1 ORDER BY created_at DESC,id',
      [this.cfg.agencyId],
    );
    const views: ImpactStudyView[] = [];
    for (const s of studies) {
      const attestations = await q<AttestationRow>(
        this.db,
        'SELECT * FROM advisory_impact_attestations WHERE study_id=$1 AND agency_id=$2 ORDER BY attested_at DESC,id',
        [s.id, this.cfg.agencyId],
      );
      const allocationAttestations = await q<AssignmentAttestationRow>(
        this.db,
        'SELECT * FROM advisory_impact_assignment_attestations WHERE study_id=$1 AND agency_id=$2 ORDER BY attested_at DESC,id',
        [s.id, this.cfg.agencyId],
      );
      const run = await one<{
        id: string;
        source_sha256: string;
        attestation_id: string;
        allocation_attestation_id: string;
        analyzed_at: Date | string;
        aggregate_result: AdvisoryImpactResult | string;
      }>(
        this.db,
        'SELECT id,source_sha256,attestation_id,allocation_attestation_id,analyzed_at,aggregate_result FROM advisory_impact_runs WHERE study_id=$1 AND agency_id=$2 ORDER BY analyzed_at DESC,id LIMIT 1',
        [s.id, this.cfg.agencyId],
      );
      views.push({
        id: s.id,
        status: s.status,
        protocol: parsedJson(s.protocol),
        protocolSha256: s.protocol_sha256,
        createdAt: new Date(s.created_at).toISOString(),
        submittedAt: s.submitted_at
          ? new Date(s.submitted_at).toISOString()
          : null,
        authorization:
          s.status === 'authorized' && s.decided_at
            ? {
                reference: s.authorization_reference!,
                decidedAt: new Date(s.decided_at).toISOString(),
                decisionNote: s.decision_note!,
              }
            : null,
        latestRun: run
          ? {
              id: run.id,
              sourceSha256: run.source_sha256,
              attestationId: run.attestation_id,
              allocationAttestationId: run.allocation_attestation_id,
              analyzedAt: new Date(run.analyzed_at).toISOString(),
              result: parsedJson(run.aggregate_result),
            }
          : null,
        attestations: attestations.map(a => ({
          id: a.id,
          sourceSha256: a.source_sha256,
          sourceReference: a.source_reference,
          recordCount: a.record_count,
          attestedAt: new Date(a.attested_at).toISOString(),
        })),
        allocationAttestations: allocationAttestations.map(a => ({
          id: a.id,
          sourceSha256: a.source_sha256,
          sourceReference: a.source_reference,
          recordCount: a.record_count,
          attestedAt: new Date(a.attested_at).toISOString(),
        })),
      });
    }
    return views;
  }

  async create(
    p: Principal,
    input: unknown,
  ): Promise<{id: string; protocolSha256: string}> {
    await this.mustConfigure(p, 'second_look.impact.create');
    const protocol = studyProtocolSchema.parse(input);
    const protocolText = JSON.stringify(protocol);
    const protocolSha256 = createHash('sha256')
      .update(protocolText)
      .digest('hex');
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO advisory_impact_studies (id,agency_id,protocol,protocol_sha256,created_by) VALUES ($1,$2,$3::jsonb,$4,$5)',
      [id, this.cfg.agencyId, protocolText, protocolSha256, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.impact.create',
      resourceType: 'advisory_impact_study',
      resourceId: id,
      outcome: 'success',
      detail: {protocolSha256},
    });
    return {id, protocolSha256};
  }

  async submit(p: Principal, id: string): Promise<void> {
    await this.mustConfigure(p, 'second_look.impact.submit');
    const r = await this.row(id);
    if (r.created_by !== p.id)
      return this.deny(
        p,
        'second_look.impact.submit',
        id,
        'only the person who prepared the protocol can submit it',
      );
    const updated = await this.db.query(
      "UPDATE advisory_impact_studies SET status='submitted',submitted_at=now() WHERE id=$1 AND agency_id=$2 AND status='draft'",
      [id, this.cfg.agencyId],
    );
    if (!updated.affectedRows)
      throw new DomainError(
        'wrong_state',
        'Only a draft protocol can be submitted',
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.impact.submit',
      resourceType: 'advisory_impact_study',
      resourceId: id,
      outcome: 'success',
      detail: {protocolSha256: r.protocol_sha256},
    });
  }

  async decide(
    p: Principal,
    id: string,
    input: {
      approve: boolean;
      authorizationReference?: string;
      note: string;
    },
  ): Promise<void> {
    const decision = this.policy.canDecide(p, 'HG-10');
    if (!decision.allow)
      return this.deny(
        p,
        'second_look.impact.decide',
        id,
        decision.reason,
        !!decision.needsStepUp,
      );
    const r = await this.row(id);
    if (r.status !== 'submitted')
      throw new DomainError(
        'wrong_state',
        'Only a submitted protocol can be decided',
        409,
      );
    if (r.created_by === p.id)
      return this.deny(
        p,
        'second_look.impact.decide',
        id,
        'the protocol preparer cannot authorize their own study',
      );
    const note = input.note.trim();
    if (note.length < 10 || note.length > 4000)
      throw new DomainError(
        'bad_decision',
        'Add a decision note of 10 to 4,000 characters',
        400,
      );
    const reference = input.approve
      ? referenceCode.parse(input.authorizationReference)
      : null;
    const status = input.approve ? 'authorized' : 'rejected';
    const updated = await this.db.query(
      'UPDATE advisory_impact_studies SET status=$3,decided_by=$4,decided_at=now(),authorization_reference=$5,decision_note=$6 WHERE id=$1 AND agency_id=$2 AND status=$7',
      [id, this.cfg.agencyId, status, p.id, reference, note, 'submitted'],
    );
    if (!updated.affectedRows)
      throw new DomainError(
        'wrong_state',
        'This protocol was already decided',
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.impact.decide',
      resourceType: 'advisory_impact_study',
      resourceId: id,
      outcome: 'success',
      detail: {
        status,
        protocolSha256: r.protocol_sha256,
        authorizationReference: reference,
      },
    });
  }

  async attest(
    p: Principal,
    id: string,
    input: {
      sourceReference: string;
      blindedClosedQc: true;
      records: unknown;
    },
  ): Promise<{id: string; sourceSha256: string; recordCount: number}> {
    await this.mustConfigure(p, 'second_look.impact.attest');
    const study = await this.row(id);
    if (study.status !== 'authorized')
      throw new DomainError(
        'study_not_authorized',
        'The study must be authorized before outcome data can be submitted',
        409,
      );
    if (p.id === study.created_by || p.id === study.decided_by)
      return this.deny(
        p,
        'second_look.impact.attest',
        id,
        'the protocol preparer and authorizer cannot attest the QC outcome file',
      );
    const records = blindedOutcomesSchema.parse(input.records);
    if (new Set(records.map(r => r.caseKey)).size !== records.length)
      throw new DomainError(
        'duplicate_case_key',
        'Each opaque case key may appear only once in the blinded QC file',
        400,
      );
    const protocol = parsedJson(study.protocol);
    for (const r of records) {
      if (
        !(
          r.caseMonth >= protocol.baseline.start &&
          r.caseMonth <= protocol.baseline.end
        ) &&
        !(
          r.caseMonth >= protocol.followup.start &&
          r.caseMonth <= protocol.followup.end
        )
      )
        throw new DomainError(
          'period_outside_protocol',
          'A closed-QC outcome falls outside the pre-registered periods',
          400,
        );
    }
    const sourceReference = referenceCode.parse(input.sourceReference);
    const sourceSha256 = impactOutcomeDigest(records);
    const attestationId = randomUUID();
    try {
      await this.db.transaction(async tx => {
        const current = await one<StudyRow>(
          tx,
          'SELECT * FROM advisory_impact_studies WHERE id=$1 AND agency_id=$2 FOR UPDATE',
          [id, this.cfg.agencyId],
        );
        if (current?.status !== 'authorized')
          throw new DomainError(
            'study_not_authorized',
            'The study must be authorized before outcome data can be submitted',
            409,
          );
        if (current.created_by === p.id || current.decided_by === p.id)
          throw new DomainError(
            'forbidden',
            'the protocol preparer and authorizer cannot attest the QC outcome file',
            403,
          );
        const allocationAttester = await one<{attested_by: string}>(
          tx,
          'SELECT attested_by FROM advisory_impact_assignment_attestations WHERE study_id=$1 AND agency_id=$2 AND attested_by=$3 LIMIT 1',
          [id, this.cfg.agencyId, p.id],
        );
        if (allocationAttester)
          throw new DomainError(
            'forbidden',
            'the allocation reviewer cannot attest the QC outcome file',
            403,
          );
        await tx.query(
          'INSERT INTO advisory_impact_attestations (id,agency_id,study_id,source_sha256,source_reference,record_count,blinded_closed_qc,attested_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            attestationId,
            this.cfg.agencyId,
            id,
            sourceSha256,
            sourceReference,
            records.length,
            input.blindedClosedQc,
            p.id,
          ],
        );
      });
    } catch (e) {
      if (e instanceof DomainError && e.status === 403)
        return this.deny(p, 'second_look.impact.attest', id, e.message);
      if ((e as {code?: string}).code === '23505')
        throw new DomainError(
          'attestation_exists',
          'This exact outcome dataset has already been attested',
          409,
        );
      throw e;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.impact.attest',
      resourceType: 'advisory_impact_study',
      resourceId: id,
      outcome: 'success',
      detail: {sourceSha256, recordCount: records.length},
    });
    return {id: attestationId, sourceSha256, recordCount: records.length};
  }

  async attestAllocation(
    p: Principal,
    id: string,
    input: {
      sourceReference: string;
      randomizationVerified: true;
      records: unknown;
    },
  ): Promise<{id: string; sourceSha256: string; recordCount: number}> {
    await this.mustConfigure(p, 'second_look.impact.attest_allocation');
    const study = await this.row(id);
    if (study.status !== 'authorized')
      throw new DomainError(
        'study_not_authorized',
        'The study must be authorized before assignment records can be submitted',
        409,
      );
    if (p.id === study.created_by || p.id === study.decided_by)
      return this.deny(
        p,
        'second_look.impact.attest_allocation',
        id,
        'the protocol preparer and authorizer cannot attest the assignment file',
      );
    const assignments = allocationsSchema.parse(input.records);
    if (new Set(assignments.map(r => r.caseKey)).size !== assignments.length)
      throw new DomainError(
        'duplicate_case_key',
        'Each opaque case key may appear only once in the assignment file',
        400,
      );
    const protocol = parsedJson(study.protocol);
    const unitArms = new Map<string, string>();
    for (const row of assignments) {
      const priorArm = unitArms.get(row.assignmentUnitKey);
      if (priorArm && priorArm !== row.arm)
        throw new DomainError(
          'unit_split',
          'An assignment unit cannot appear in both study arms',
          400,
        );
      unitArms.set(row.assignmentUnitKey, row.arm);
      if (
        protocol.assignmentUnit === 'case' &&
        row.assignmentUnitKey !== row.caseKey
      )
        throw new DomainError(
          'case_assignment_key',
          'Case-level assignment must use the same opaque case and unit key',
          400,
        );
    }
    const sourceReference = referenceCode.parse(input.sourceReference);
    const sourceSha256 = impactAllocationDigest(assignments);
    const attestationId = randomUUID();
    try {
      await this.db.transaction(async tx => {
        const current = await one<StudyRow>(
          tx,
          'SELECT * FROM advisory_impact_studies WHERE id=$1 AND agency_id=$2 FOR UPDATE',
          [id, this.cfg.agencyId],
        );
        if (current?.status !== 'authorized')
          throw new DomainError(
            'study_not_authorized',
            'The study must be authorized before assignment records can be submitted',
            409,
          );
        if (current.created_by === p.id || current.decided_by === p.id)
          throw new DomainError(
            'forbidden',
            'the protocol preparer and authorizer cannot attest the assignment file',
            403,
          );
        const priorQcAttestation = await one<{attested_by: string}>(
          tx,
          'SELECT attested_by FROM advisory_impact_attestations WHERE study_id=$1 AND agency_id=$2 AND attested_by=$3 LIMIT 1',
          [id, this.cfg.agencyId, p.id],
        );
        if (priorQcAttestation)
          throw new DomainError(
            'forbidden',
            'the QC outcome attester cannot verify the assignment file',
            403,
          );
        await tx.query(
          'INSERT INTO advisory_impact_assignment_attestations (id,agency_id,study_id,source_sha256,source_reference,record_count,randomization_verified,attested_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
          [
            attestationId,
            this.cfg.agencyId,
            id,
            sourceSha256,
            sourceReference,
            assignments.length,
            input.randomizationVerified,
            p.id,
          ],
        );
      });
    } catch (e) {
      if (e instanceof DomainError && e.status === 403)
        return this.deny(
          p,
          'second_look.impact.attest_allocation',
          id,
          e.message,
        );
      if ((e as {code?: string}).code === '23505')
        throw new DomainError(
          'allocation_attestation_exists',
          'This exact assignment dataset has already been attested',
          409,
        );
      throw e;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.impact.attest_allocation',
      resourceType: 'advisory_impact_study',
      resourceId: id,
      outcome: 'success',
      detail: {sourceSha256, recordCount: assignments.length},
    });
    return {id: attestationId, sourceSha256, recordCount: assignments.length};
  }

  async analyze(
    p: Principal,
    id: string,
    input: {
      attestationId: string;
      allocationAttestationId: string;
      records: unknown;
    },
  ): Promise<{id: string; result: AdvisoryImpactResult}> {
    await this.mustConfigure(p, 'second_look.impact.analyze');
    const study = await this.row(id);
    if (study.status !== 'authorized' || !study.authorization_reference?.trim())
      throw new DomainError(
        'study_not_authorized',
        'The study must be authorized with a documented lawful basis before outcome data can be analyzed',
        409,
      );
    const protocol = parsedJson(study.protocol);
    const currentMonth = this.now().toISOString().slice(0, 7);
    if (currentMonth <= protocol.followup.end)
      throw new DomainError(
        'followup_not_closed',
        `Follow-up period ending ${protocol.followup.end} must close before running the registered impact analysis`,
        409,
      );
    const attestation = await one<AttestationRow>(
      this.db,
      'SELECT * FROM advisory_impact_attestations WHERE id=$1 AND study_id=$2 AND agency_id=$3',
      [input.attestationId, id, this.cfg.agencyId],
    );
    if (!attestation)
      throw new DomainError(
        'attestation_not_found',
        'No matching blinded closed-QC attestation was found',
        404,
      );
    const allocationAttestation = await one<AssignmentAttestationRow>(
      this.db,
      'SELECT * FROM advisory_impact_assignment_attestations WHERE id=$1 AND study_id=$2 AND agency_id=$3',
      [input.allocationAttestationId, id, this.cfg.agencyId],
    );
    if (!allocationAttestation)
      throw new DomainError(
        'allocation_attestation_not_found',
        'No matching assignment verification was found',
        404,
      );
    if (
      p.id === attestation.attested_by ||
      p.id === allocationAttestation.attested_by ||
      p.id === study.created_by ||
      p.id === study.decided_by
    )
      return this.deny(
        p,
        'second_look.impact.analyze',
        id,
        'the protocol preparer, authorizer, QC attester, allocation verifier, and analyst must be separate',
      );
    const records = rowsSchema.parse(input.records) as ImpactOutcomeRow[];
    this.validateRows(protocol, records);
    const outcomeRecords = records
      .filter(r => r.qcError !== null)
      .map(r => ({
        caseKey: r.caseKey,
        caseMonth: r.caseMonth,
        qcError: r.qcError!,
      }));
    const outcomeSha256 = impactOutcomeDigest(outcomeRecords);
    if (
      outcomeSha256 !== attestation.source_sha256 ||
      outcomeRecords.length !== attestation.record_count
    )
      throw new DomainError(
        'outcome_digest_mismatch',
        'The records do not match the separately attested QC dataset',
        409,
      );
    const assignments = records
      .filter(r => r.period === 'followup')
      .map(r => ({
        caseKey: r.caseKey,
        assignmentUnitKey: r.assignmentUnitKey,
        arm: r.arm as 'advisory_available' | 'usual_practice',
      }));
    const allocationSha256 = impactAllocationDigest(assignments);
    if (
      allocationSha256 !== allocationAttestation.source_sha256 ||
      assignments.length !== allocationAttestation.record_count
    )
      throw new DomainError(
        'allocation_digest_mismatch',
        'The follow-up assignments do not match the separately verified randomization file',
        409,
      );
    const sourceSha256 = impactRowsDigest(records);
    const result = this.monitoring.evaluateImpact(
      protocol,
      records,
      {
        blindedQcAttested: attestation.blinded_closed_qc,
        allocationAttested: allocationAttestation.randomization_verified,
        digestSeed: sourceSha256,
      },
    );
    const runId = randomUUID();
    await this.db.query(
      'INSERT INTO advisory_impact_runs (id,agency_id,study_id,attestation_id,allocation_attestation_id,source_sha256,aggregate_result,analyzed_by) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)',
      [
        runId,
        this.cfg.agencyId,
        id,
        attestation.id,
        allocationAttestation.id,
        sourceSha256,
        JSON.stringify(result),
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.impact.analyze',
      resourceType: 'advisory_impact_study',
      resourceId: id,
      outcome: 'success',
      detail: {
        sourceSha256,
        allocationSha256,
        runId,
        measured: result.measured,
        status: result.status,
        assigned:
          result.comparison.advisoryAvailable.assigned +
          result.comparison.usualPractice.assigned,
      },
    });
    return {id: runId, result};
  }

  private validateRows(
    protocol: StudyProtocol,
    rows: readonly ImpactOutcomeRow[],
  ): void {
    if (new Set(rows.map(r => r.caseKey)).size !== rows.length)
      throw new DomainError(
        'duplicate_case_key',
        'Each opaque case key may appear only once',
        400,
      );
    const units = new Map<string, string>();
    const subgroups = new Map<string, Set<string>>(
      protocol.subgroupPlans.map(plan => [
        plan.dimension,
        new Set(plan.allowedValues),
      ]),
    );
    for (const r of rows) {
      if (r.period === 'baseline' && r.arm !== 'baseline')
        throw new DomainError(
          'baseline_assignment',
          'Baseline records must be marked baseline, not assigned to an intervention arm',
          400,
        );
      if (r.period === 'followup' && r.arm === 'baseline')
        throw new DomainError(
          'followup_assignment',
          'Every follow-up record must belong to one randomized study arm',
          400,
        );
      if (r.period === 'followup') {
        const prior = units.get(r.assignmentUnitKey);
        if (prior && prior !== r.arm)
          throw new DomainError(
            'unit_split',
            'An assignment unit cannot appear in both study arms',
            400,
          );
        units.set(r.assignmentUnitKey, r.arm);
      }
      if (
        r.period === 'followup' &&
        protocol.assignmentUnit === 'case' &&
        r.assignmentUnitKey !== r.caseKey
      )
        throw new DomainError(
          'case_assignment_key',
          'Case-level assignment must use the same opaque case and unit key',
          400,
        );
      const period =
        r.period === 'baseline' ? protocol.baseline : protocol.followup;
      if (r.caseMonth < period.start || r.caseMonth > period.end)
        throw new DomainError(
          'period_outside_protocol',
          'A record falls outside its pre-registered period',
          400,
        );
      const keys = Object.keys(r.subgroupValues);
      if (keys.some(k => !subgroups.has(k)))
        throw new DomainError(
          'subgroup_not_preregistered',
          'A dataset contains a subgroup not listed in the approved protocol',
          400,
        );
      for (const [key, value] of Object.entries(r.subgroupValues)) {
        if (!subgroups.get(key)?.has(value))
          throw new DomainError(
            'subgroup_value_not_preregistered',
            'A dataset contains a subgroup value not listed in the approved protocol',
            400,
          );
      }
    }
  }
}
