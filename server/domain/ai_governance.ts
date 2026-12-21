// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Agency-scoped inventory, versioned assessments, human decisions, and monitoring records for AI use cases.
 * @module domain/ai_governance
 * @remarks
 * Data handled: agency-owned governance metadata, evidence references, staff decisions, and feedback; no case records or credentials.
 * Access: ai_governance:read, ai_governance:manage, ai_governance:review, ai_governance:decide, and ai_governance:feedback; agency-scoped and audited.
 * This service does not change model, sampling, eligibility, case, or policy-chat decisions.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { ModelMonitoringService } from "./model_monitoring.js";
import { todayYmd } from "./deadlines.js";

const text = (max: number) => z.string().trim().max(max);
const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date in YYYY-MM-DD format")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Enter a real calendar date");
const applicability = z.enum(["undetermined", "relevant", "not_relevant"]);
const sensitiveText = (max: number) =>
  text(max).refine(
    (value) =>
      !/\b\d{3}-\d{2}-\d{4}\b/.test(value) &&
      !/\b\d{9}\b/.test(value) &&
      !/\b(?:case|client|member|applicant|resident|recipient)[ \t]*(?:id|no\.?|number|#)(?:[ \t]*[:#-][ \t]*|[ \t]*)[\w-]{3,}/i.test(
        value,
      ) &&
      !/\b(?:password|api[_ -]?key|secret|token)\s*[:=]\s*\S+/i.test(value) &&
      !/\bBearer\s+[A-Za-z0-9._~+/-]+=*/i.test(value) &&
      !/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(value) &&
      !/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/.test(value),
    "Do not include case-level details, personal identifiers, or credentials",
  );

const SourceReferenceSchema = z
  .object({
    title: sensitiveText(160).min(2),
    citation: sensitiveText(500).optional(),
    url: z
      .string()
      .trim()
      .max(500)
      .url()
      .refine((value) => {
        try {
          const parsed = new URL(value);
          const secretParameter = [...parsed.searchParams.keys()].some((key) =>
            /token|secret|password|api[_-]?key|authorization|credential/i.test(
              key,
            ),
          );
          return (
            parsed.protocol === "https:" &&
            !parsed.username &&
            !parsed.password &&
            !secretParameter
          );
        } catch {
          return false;
        }
      }, "Use a plain HTTPS link")
      .optional(),
  })
  .strict();

const EvidenceLinkSchema = z
  .object({
    kind: z.enum([
      "model_source",
      "second_look_evidence",
      "second_look_training",
      "second_look_setting",
      "second_look_monitoring",
      "pilot_impact_study",
      "error_rate_forecast",
      "review_intake_forecast",
      "qc_calibration_digest",
      "policy_chat_settings",
      "policy_chat_output_checks",
      "policy_chat_audit",
      "policy_chat_feedback",
    ]),
    recordId: z.string().trim().min(1).max(100).optional(),
  })
  .strict()
  .superRefine((link, ctx) => {
    const needsRecord =
      link.kind === "model_source" ||
      link.kind === "second_look_evidence" ||
      link.kind === "second_look_training" ||
      link.kind === "second_look_setting";
    if (needsRecord !== Boolean(link.recordId))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: needsRecord
          ? "Select a record for this evidence type"
          : "This evidence type is an agency-wide summary and takes no record id",
        path: ["recordId"],
      });
  });

export const AiGovernanceUseCaseSchema = z
  .object({
    name: sensitiveText(160).min(2),
    purpose: sensitiveText(3000).min(3),
    owner: sensitiveText(160).min(2),
    systemName: sensitiveText(160).min(2),
    modelName: sensitiveText(160).min(2),
    provider: sensitiveText(160).min(2),
    providerVersion: sensitiveText(120).min(1),
    dataUseSummary: sensitiveText(3000).min(3),
    affectedGroups: z.array(sensitiveText(160).min(2)).max(30),
    intendedUsers: z.array(sensitiveText(160).min(2)).max(30),
    lifecycleStatus: z.enum(["planned", "active", "paused", "retired"]),
    sourceReferences: z.array(SourceReferenceSchema).max(30),
    evidenceLinks: z.array(EvidenceLinkSchema).max(60),
    nextReviewOn: ymd.nullable(),
    expectedVersion: z.number().int().positive().optional(),
  })
  .strict();
export const AiGovernanceUseCaseUpdateSchema = AiGovernanceUseCaseSchema.extend(
  {
    expectedVersion: z.number().int().positive(),
  },
);

const blank = (max = 3000) => text(max).default("");
const assessmentSection = <T extends z.ZodRawShape>(shape: T) =>
  z.object(shape).strict();
export const AiGovernanceAssessmentSchema = z
  .object({
    frameworks: assessmentSection({
      nistAiRmf10: assessmentSection({
        applicability: applicability.default("undetermined"),
        rationale: blank(1000),
      }).default({ applicability: "undetermined", rationale: "" }),
      ombM2521: assessmentSection({
        applicability: applicability.default("undetermined"),
        rationale: blank(1000),
      }).default({ applicability: "undetermined", rationale: "" }),
    }).default({
      nistAiRmf10: { applicability: "undetermined", rationale: "" },
      ombM2521: { applicability: "undetermined", rationale: "" },
    }),
    intendedBenefits: assessmentSection({
      description: blank(),
      baseline: blank(),
      measures: blank(),
    }).default({ description: "", baseline: "", measures: "" }),
    dataAndModelFitness: assessmentSection({
      dataSummary: blank(),
      modelSummary: blank(),
      limitations: blank(),
    }).default({ dataSummary: "", modelSummary: "", limitations: "" }),
    privacyAndCivilRights: assessmentSection({
      privacyImpacts: blank(),
      civilRightsImpacts: blank(),
      civilLibertiesImpacts: blank(),
    }).default({
      privacyImpacts: "",
      civilRightsImpacts: "",
      civilLibertiesImpacts: "",
    }),
    mitigations: assessmentSection({
      planned: blank(),
      residualRisks: blank(),
    }).default({ planned: "", residualRisks: "" }),
    testing: assessmentSection({
      plan: blank(),
      results: blank(),
      evidenceReferences: z.array(text(300)).max(30).default([]),
    }).default({ plan: "", results: "", evidenceReferences: [] }),
    humanOversight: assessmentSection({
      reviewPoints: blank(),
      overrideRoute: blank(),
      escalation: blank(),
    }).default({ reviewPoints: "", overrideRoute: "", escalation: "" }),
    operatorTraining: assessmentSection({
      plan: blank(),
      completionEvidence: blank(),
    }).default({ plan: "", completionEvidence: "" }),
    monitoring: assessmentSection({
      measures: blank(),
      cadence: blank(500),
      owner: blank(160),
    }).default({ measures: "", cadence: "", owner: "" }),
    feedbackAndRemedies: assessmentSection({
      applicable: z.boolean().default(true),
      feedbackPath: blank(),
      remedyPath: blank(),
      notApplicableRationale: blank(1000),
    }).default({
      applicable: true,
      feedbackPath: "",
      remedyPath: "",
      notApplicableRationale: "",
    }),
    independentReviewPlan: assessmentSection({
      scope: blank(),
      plannedDate: ymd.nullable().default(null),
    }).default({ scope: "", plannedDate: null }),
    riskAcceptance: assessmentSection({
      residualRisk: blank(),
      rationale: blank(),
    }).default({ residualRisk: "", rationale: "" }),
    reassessmentTriggers: z.array(text(500)).max(30).default([]),
  })
  .strict()
  .superRefine((value, ctx) => {
    const serialized = JSON.stringify(value);
    const checked = sensitiveText(100_000).safeParse(serialized);
    if (!checked.success)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Assessment text must not contain case-level details, personal identifiers, or credentials",
      });
  });

export const AiGovernanceDeterminationSchema = z
  .object({
    status: z.enum([
      "unresolved",
      "reviewed",
      "accepted",
      "restricted",
      "suspended",
      "retired",
    ]),
    nistApplicability: applicability,
    ombM2521Applicability: applicability,
    assessmentId: z.string().trim().min(1).max(100).nullable(),
    rationale: sensitiveText(3000).min(3),
    residualRisk: sensitiveText(3000).optional(),
    acceptanceRationale: sensitiveText(3000).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      value.status === "accepted" &&
      (!value.residualRisk?.trim() || !value.acceptanceRationale?.trim())
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "An accepted determination requires a residual-risk statement and acceptance rationale",
      });
  });

export const AiGovernanceIndependentReviewSchema = z
  .object({
    assessmentId: z.string().trim().min(1).max(100),
    outcome: z.enum(["concerns", "no_concerns", "incomplete"]),
    scope: sensitiveText(2000).min(3),
    findings: sensitiveText(3000).min(3),
  })
  .strict();

export const AiGovernanceScheduleSchema = z
  .object({
    status: z.enum(["active", "paused", "ended"]),
    cadenceDays: z.number().int().min(1).max(3650),
    nextReviewOn: ymd,
    owner: sensitiveText(160).min(2),
  })
  .strict();

export const AiGovernanceEventSchema = z
  .object({
    eventType: z.enum(["incident", "adverse_impact", "staff_feedback"]),
    category: z.enum([
      "system_performance",
      "fairness",
      "privacy",
      "security",
      "unexpected_use",
      "monitoring",
      "usability",
      "other",
    ]),
    urgency: z.enum(["routine", "prompt", "immediate"]),
    summary: sensitiveText(3000).min(3),
    observedOn: ymd.nullable(),
  })
  .strict();

export const AiGovernanceEventUpdateSchema = z
  .object({
    status: z.enum(["open", "triaged", "actioned", "resolved", "escalated"]),
    note: sensitiveText(2000).min(3),
    assignedTo: z.string().trim().min(1).max(100).nullable(),
  })
  .strict();

type UseCaseInput = z.infer<typeof AiGovernanceUseCaseSchema>;
type AssessmentInput = z.infer<typeof AiGovernanceAssessmentSchema>;
type EvidenceLink = z.infer<typeof EvidenceLinkSchema>;
interface CurrentVersion {
  id: string;
  use_case_id: string;
  version: number;
  name: string;
  purpose: string;
  owner: string;
  system_name: string;
  model_name: string;
  provider: string;
  provider_version: string;
  data_use_summary: string;
  affected_groups: string[];
  intended_users: string[];
  lifecycle_status: string;
  source_references: unknown[];
  evidence_links: EvidenceLink[];
  next_review_on: string | null;
  created_by: string;
  created_at: Date | string;
}

const requiredAssessmentPaths: [string, string][] = [
  ["intendedBenefits.description", "Intended benefit"],
  ["intendedBenefits.baseline", "Baseline"],
  ["intendedBenefits.measures", "Benefit measures"],
  ["dataAndModelFitness.dataSummary", "Data fitness"],
  ["dataAndModelFitness.modelSummary", "Model fitness"],
  ["dataAndModelFitness.limitations", "Known limitations"],
  ["privacyAndCivilRights.privacyImpacts", "Privacy impacts"],
  ["privacyAndCivilRights.civilRightsImpacts", "Civil-rights impacts"],
  ["privacyAndCivilRights.civilLibertiesImpacts", "Civil-liberties impacts"],
  ["mitigations.planned", "Mitigations"],
  ["mitigations.residualRisks", "Residual risks"],
  ["testing.plan", "Testing plan"],
  ["testing.results", "Testing results"],
  ["humanOversight.reviewPoints", "Human review points"],
  ["humanOversight.overrideRoute", "Override route"],
  ["humanOversight.escalation", "Escalation path"],
  ["operatorTraining.plan", "Operator training"],
  ["operatorTraining.completionEvidence", "Training evidence"],
  ["monitoring.measures", "Monitoring measures"],
  ["monitoring.cadence", "Monitoring cadence"],
  ["monitoring.owner", "Monitoring owner"],
  ["independentReviewPlan.scope", "Independent review plan"],
  ["riskAcceptance.residualRisk", "Residual-risk statement"],
  ["riskAcceptance.rationale", "Risk response rationale"],
];

function atPath(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => {
    if (!current || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, value);
}

function assessmentReadiness(
  content: AssessmentInput | null,
  reviews: { outcome: string }[],
) {
  const missing: string[] = [];
  if (!content) {
    missing.push("Impact assessment");
  } else {
    for (const [path, label] of requiredAssessmentPaths)
      if (
        typeof atPath(content, path) !== "string" ||
        !String(atPath(content, path)).trim()
      )
        missing.push(label);
    for (const [framework, label] of [
      ["nistAiRmf10", "NIST AI RMF applicability"],
      ["ombM2521", "OMB M-25-21 applicability"],
    ] as const) {
      const section = content.frameworks[framework];
      if (section.applicability === "undetermined" || !section.rationale.trim())
        missing.push(label);
    }
    if (
      content.feedbackAndRemedies.applicable
        ? !content.feedbackAndRemedies.feedbackPath.trim() ||
          !content.feedbackAndRemedies.remedyPath.trim()
        : !content.feedbackAndRemedies.notApplicableRationale.trim()
    )
      missing.push("Feedback and remedies");
    if (content.reassessmentTriggers.length === 0)
      missing.push("Reassessment triggers");
    if (content.testing.evidenceReferences.length === 0)
      missing.push("Testing evidence references");
  }
  const reviewed = reviews.some(
    (review) =>
      review.outcome === "concerns" || review.outcome === "no_concerns",
  );
  if (!reviewed) missing.push("Independent review");
  return {
    status: missing.length ? "incomplete" : "ready_for_human_decision",
    missing,
    reviewed,
  } as const;
}

function latestBy<T extends { version: number }>(rows: T[]): T | null {
  return rows.reduce<T | null>(
    (latest, row) => (!latest || row.version > latest.version ? row : latest),
    null,
  );
}

export class AiGovernanceService {
  readonly policy: Policy;

  constructor(
    private readonly db: Db,
    private readonly cfg: AgencyConfig,
    private readonly audit: Audit,
    private readonly modelMonitoring: ModelMonitoringService,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    resourceId?: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "ai_governance",
      resourceId,
      outcome: "deny",
      detail: { reason: "permission or human-actor requirement not met" },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission for this governance action.",
      403,
    );
  }

  private canRead(p: Principal): boolean {
    return (
      p.kind === "human" &&
      this.policy.hasAny(p, [
        "ai_governance:read",
        "ai_governance:manage",
        "ai_governance:review",
        "ai_governance:decide",
        "ai_governance:feedback",
      ])
    );
  }

  private async mustRead(p: Principal, action: string, id?: string) {
    if (!this.canRead(p)) return this.deny(p, action, id);
  }

  private async mustHave(
    p: Principal,
    permission: string,
    action: string,
    id?: string,
  ) {
    if (p.kind !== "human" || !this.policy.has(p, permission))
      return this.deny(p, action, id);
  }

  private async currentVersion(
    useCaseId: string,
    queryable: Queryable = this.db,
  ): Promise<CurrentVersion | null> {
    const rows = await q<CurrentVersion>(
      queryable,
      `SELECT v.id, v.use_case_id, v.version, v.name, v.purpose, v.owner,
              v.system_name, v.model_name, v.provider, v.provider_version,
              v.data_use_summary, v.affected_groups, v.intended_users,
              v.lifecycle_status, v.source_references, v.evidence_links,
              v.next_review_on, v.created_by, v.created_at
       FROM ai_governance_use_case_versions v
       WHERE v.agency_id=$1 AND v.use_case_id=$2
       ORDER BY v.version DESC LIMIT 1`,
      [this.cfg.agencyId, useCaseId],
    );
    return rows[0] ?? null;
  }

  private async hasUseCase(useCaseId: string): Promise<boolean> {
    return Boolean(
      await one(
        this.db,
        "SELECT 1 FROM ai_governance_use_cases WHERE agency_id=$1 AND id=$2",
        [this.cfg.agencyId, useCaseId],
      ),
    );
  }

  private async validateEvidenceLinks(links: EvidenceLink[]): Promise<void> {
    for (const link of links) {
      if (!link.recordId) continue;
      const tableByKind: Partial<Record<EvidenceLink["kind"], string>> = {
        model_source: "model_sources",
        second_look_evidence: "second_look_evidence",
        second_look_training: "second_look_training_runs",
        second_look_setting: "second_look_settings",
      };
      const table = tableByKind[link.kind];
      if (!table) continue;
      const row = await one(
        this.db,
        `SELECT 1 FROM ${table} WHERE agency_id=$1 AND id=$2`,
        [this.cfg.agencyId, link.recordId],
      );
      if (!row)
        throw new DomainError(
          "not_found",
          "The linked evidence record was not found in this agency.",
          404,
        );
    }
  }

  private async insertUseCaseVersion(
    tx: Queryable,
    p: Principal,
    useCaseId: string,
    version: number,
    b: UseCaseInput,
  ): Promise<string> {
    const id = randomUUID();
    await tx.query(
      `INSERT INTO ai_governance_use_case_versions
       (id, agency_id, use_case_id, version, name, purpose, owner, system_name,
        model_name, provider, provider_version, data_use_summary, affected_groups,
        intended_users, lifecycle_status, source_references, evidence_links,
        next_review_on, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14::jsonb,
               $15,$16::jsonb,$17::jsonb,$18,$19)`,
      [
        id,
        this.cfg.agencyId,
        useCaseId,
        version,
        b.name,
        b.purpose,
        b.owner,
        b.systemName,
        b.modelName,
        b.provider,
        b.providerVersion,
        b.dataUseSummary,
        JSON.stringify(b.affectedGroups),
        JSON.stringify(b.intendedUsers),
        b.lifecycleStatus,
        JSON.stringify(b.sourceReferences),
        JSON.stringify(b.evidenceLinks),
        b.nextReviewOn,
        p.id,
      ],
    );
    return id;
  }

  async list(p: Principal) {
    await this.mustRead(p, "ai_governance.list");
    const rows = await q<CurrentVersion>(
      this.db,
      `SELECT v.id, v.use_case_id, v.version, v.name, v.purpose, v.owner,
              v.system_name, v.model_name, v.provider, v.provider_version,
              v.data_use_summary, v.affected_groups, v.intended_users,
              v.lifecycle_status, v.source_references, v.evidence_links,
              v.next_review_on, v.created_by, v.created_at
       FROM ai_governance_use_case_versions v
       JOIN (
         SELECT agency_id, use_case_id, max(version) AS version
         FROM ai_governance_use_case_versions
         WHERE agency_id=$1 GROUP BY agency_id, use_case_id
       ) latest ON latest.agency_id=v.agency_id
              AND latest.use_case_id=v.use_case_id AND latest.version=v.version
       WHERE v.agency_id=$1
       ORDER BY v.name`,
      [this.cfg.agencyId],
    );
    const result = [];
    const today = todayYmd(this.cfg.accountManagement.workHours.timeZone);
    for (const current of rows) {
      const detail = await this.getStatus(
        current.use_case_id,
        current.lifecycle_status,
      );
      const nextReviewOn = current.next_review_on
        ? String(current.next_review_on).slice(0, 10)
        : null;
      result.push({
        ...this.presentUseCase(current),
        reviewDue: Boolean(
          current.lifecycle_status !== "retired" &&
          nextReviewOn &&
          nextReviewOn <= today,
        ),
        determination: detail.determination,
        readiness: detail.assessment?.readiness ?? {
          status: "incomplete",
          missing: ["Impact assessment"],
          reviewed: false,
        },
        nextMonitoringOn: detail.nextMonitoringOn,
        monitoringDue: Boolean(
          detail.nextMonitoringOn && detail.nextMonitoringOn <= today,
        ),
      });
    }
    return result;
  }

  async create(
    p: Principal,
    input: unknown,
  ): Promise<{ id: string; versionId: string }> {
    await this.mustHave(p, "ai_governance:manage", "ai_governance.create");
    const b = AiGovernanceUseCaseSchema.parse(input);
    await this.validateEvidenceLinks(b.evidenceLinks);
    const id = randomUUID();
    const versionId = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO ai_governance_use_cases (id, agency_id, created_by) VALUES ($1,$2,$3)",
        [id, this.cfg.agencyId, p.id],
      );
      return this.insertUseCaseVersion(tx, p, id, 1, b);
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ai_governance.create",
      resourceType: "ai_governance_use_case",
      resourceId: id,
      outcome: "success",
      detail: { version: 1, lifecycleStatus: b.lifecycleStatus },
    });
    return { id, versionId };
  }

  async update(p: Principal, useCaseId: string, input: unknown) {
    await this.mustHave(
      p,
      "ai_governance:manage",
      "ai_governance.update",
      useCaseId,
    );
    const b = AiGovernanceUseCaseUpdateSchema.parse(input);
    if (!b.expectedVersion)
      throw new DomainError(
        "invalid_input",
        "The current version is required to save changes.",
        400,
      );
    await this.validateEvidenceLinks(b.evidenceLinks);
    const created = await this.db.transaction(async (tx) => {
      const current = await this.currentVersion(useCaseId, tx);
      if (!current)
        throw new DomainError("not_found", "This use case was not found.", 404);
      if (current.lifecycle_status === "retired")
        throw new DomainError(
          "conflict",
          "A retired use case cannot be reopened. Create a new use case for a new system or purpose.",
          409,
        );
      if (current.version !== b.expectedVersion)
        throw new DomainError(
          "conflict",
          "This use case changed since it was opened. Reload it before saving.",
          409,
        );
      const id = await this.insertUseCaseVersion(
        tx,
        p,
        useCaseId,
        current.version + 1,
        b,
      );
      return { id, version: current.version + 1 };
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ai_governance.update",
      resourceType: "ai_governance_use_case",
      resourceId: useCaseId,
      outcome: "success",
      detail: { version: created.version, lifecycleStatus: b.lifecycleStatus },
    });
    return created;
  }

  async createAssessment(p: Principal, useCaseId: string, input: unknown) {
    await this.mustHave(
      p,
      "ai_governance:manage",
      "ai_governance.assessment.create",
      useCaseId,
    );
    if (!(await this.hasUseCase(useCaseId)))
      throw new DomainError("not_found", "This use case was not found.", 404);
    const content = AiGovernanceAssessmentSchema.parse(input);
    const created = await this.db.transaction(async (tx) => {
      const existing = await q<{ version: number }>(
        tx,
        "SELECT version FROM ai_governance_assessments WHERE agency_id=$1 AND use_case_id=$2 ORDER BY version DESC LIMIT 1",
        [this.cfg.agencyId, useCaseId],
      );
      const version = (existing[0]?.version ?? 0) + 1;
      const id = randomUUID();
      await tx.query(
        "INSERT INTO ai_governance_assessments (id,agency_id,use_case_id,version,content,created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6)",
        [
          id,
          this.cfg.agencyId,
          useCaseId,
          version,
          JSON.stringify(content),
          p.id,
        ],
      );
      return { id, version };
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ai_governance.assessment.create",
      resourceType: "ai_governance_assessment",
      resourceId: created.id,
      outcome: "success",
      detail: { useCaseId, version: created.version },
    });
    return created;
  }

  async recordDetermination(p: Principal, useCaseId: string, input: unknown) {
    await this.mustHave(
      p,
      "ai_governance:decide",
      "ai_governance.determination.record",
      useCaseId,
    );
    const b = AiGovernanceDeterminationSchema.parse(input);
    if (!(await this.hasUseCase(useCaseId)))
      throw new DomainError("not_found", "This use case was not found.", 404);
    if (b.assessmentId) {
      const assessment = await one<{ id: string }>(
        this.db,
        "SELECT id FROM ai_governance_assessments WHERE agency_id=$1 AND use_case_id=$2 AND id=$3",
        [this.cfg.agencyId, useCaseId, b.assessmentId],
      );
      if (!assessment)
        throw new DomainError(
          "not_found",
          "The selected assessment version was not found.",
          404,
        );
    }
    const id = randomUUID();
    await this.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO ai_governance_determinations
         (id,agency_id,use_case_id,assessment_id,status,nist_applicability,
          omb_m2521_applicability,rationale,decided_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          id,
          this.cfg.agencyId,
          useCaseId,
          b.assessmentId,
          b.status,
          b.nistApplicability,
          b.ombM2521Applicability,
          b.rationale,
          p.id,
        ],
      );
      if (b.status === "accepted") {
        await tx.query(
          `INSERT INTO ai_governance_risk_acceptances
           (id,agency_id,use_case_id,assessment_id,residual_risk,acceptance_rationale,accepted_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            randomUUID(),
            this.cfg.agencyId,
            useCaseId,
            b.assessmentId,
            b.residualRisk,
            b.acceptanceRationale,
            p.id,
          ],
        );
      }
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ai_governance.determination.record",
      resourceType: "ai_governance_determination",
      resourceId: id,
      outcome: "success",
      detail: {
        useCaseId,
        status: b.status,
        nistApplicability: b.nistApplicability,
        ombM2521Applicability: b.ombM2521Applicability,
        assessmentId: b.assessmentId,
      },
    });
    return { id };
  }

  async recordIndependentReview(
    p: Principal,
    useCaseId: string,
    input: unknown,
  ) {
    await this.mustHave(
      p,
      "ai_governance:review",
      "ai_governance.review.record",
      useCaseId,
    );
    const b = AiGovernanceIndependentReviewSchema.parse(input);
    const assessment = await one<{ created_by: string }>(
      this.db,
      `SELECT created_by FROM ai_governance_assessments
       WHERE agency_id=$1 AND use_case_id=$2 AND id=$3`,
      [this.cfg.agencyId, useCaseId, b.assessmentId],
    );
    if (!assessment)
      throw new DomainError(
        "not_found",
        "The selected assessment version was not found.",
        404,
      );
    if (assessment.created_by === p.id)
      throw new DomainError(
        "conflict",
        "The assessment author cannot independently review their own version.",
        409,
      );
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO ai_governance_independent_reviews
       (id,agency_id,use_case_id,assessment_id,outcome,scope,findings,reviewer_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        id,
        this.cfg.agencyId,
        useCaseId,
        b.assessmentId,
        b.outcome,
        b.scope,
        b.findings,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ai_governance.review.record",
      resourceType: "ai_governance_independent_review",
      resourceId: id,
      outcome: "success",
      detail: {
        useCaseId,
        assessmentId: b.assessmentId,
        reviewOutcome: b.outcome,
      },
    });
    return { id };
  }

  async createSchedule(p: Principal, useCaseId: string, input: unknown) {
    await this.mustHave(
      p,
      "ai_governance:manage",
      "ai_governance.schedule.create",
      useCaseId,
    );
    if (!(await this.hasUseCase(useCaseId)))
      throw new DomainError("not_found", "This use case was not found.", 404);
    const b = AiGovernanceScheduleSchema.parse(input);
    const rows = await q<{ version: number }>(
      this.db,
      "SELECT version FROM ai_governance_monitoring_schedules WHERE agency_id=$1 AND use_case_id=$2 ORDER BY version DESC LIMIT 1",
      [this.cfg.agencyId, useCaseId],
    );
    const id = randomUUID();
    const version = (rows[0]?.version ?? 0) + 1;
    await this.db.query(
      `INSERT INTO ai_governance_monitoring_schedules
       (id,agency_id,use_case_id,version,status,cadence_days,next_review_on,owner,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        id,
        this.cfg.agencyId,
        useCaseId,
        version,
        b.status,
        b.cadenceDays,
        b.nextReviewOn,
        b.owner,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ai_governance.schedule.create",
      resourceType: "ai_governance_monitoring_schedule",
      resourceId: id,
      outcome: "success",
      detail: {
        useCaseId,
        version,
        status: b.status,
        cadenceDays: b.cadenceDays,
      },
    });
    return { id, version };
  }

  async recordEvent(p: Principal, useCaseId: string, input: unknown) {
    const b = AiGovernanceEventSchema.parse(input);
    if (b.eventType === "staff_feedback")
      await this.mustHave(
        p,
        "ai_governance:feedback",
        "ai_governance.feedback.record",
        useCaseId,
      );
    else
      await this.mustHave(
        p,
        "ai_governance:manage",
        "ai_governance.event.record",
        useCaseId,
      );
    if (!(await this.hasUseCase(useCaseId)))
      throw new DomainError("not_found", "This use case was not found.", 404);
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO ai_governance_events
       (id,agency_id,use_case_id,event_type,category,urgency,summary,observed_on,recorded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        id,
        this.cfg.agencyId,
        useCaseId,
        b.eventType,
        b.category,
        b.urgency,
        b.summary,
        b.observedOn,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: `ai_governance.${b.eventType}.record`,
      resourceType: "ai_governance_event",
      resourceId: id,
      outcome: "success",
      detail: {
        useCaseId,
        eventType: b.eventType,
        category: b.category,
        urgency: b.urgency,
      },
    });
    return { id };
  }

  async updateEvent(
    p: Principal,
    useCaseId: string,
    eventId: string,
    input: unknown,
  ) {
    await this.mustHave(
      p,
      "ai_governance:review",
      "ai_governance.event.update",
      eventId,
    );
    const b = AiGovernanceEventUpdateSchema.parse(input);
    const event = await one<{ id: string }>(
      this.db,
      "SELECT id FROM ai_governance_events WHERE agency_id=$1 AND use_case_id=$2 AND id=$3",
      [this.cfg.agencyId, useCaseId, eventId],
    );
    if (!event)
      throw new DomainError(
        "not_found",
        "This governance event was not found.",
        404,
      );
    if (b.assignedTo) {
      const user = await one(
        this.db,
        "SELECT id FROM users WHERE agency_id=$1 AND id=$2 AND status='active'",
        [this.cfg.agencyId, b.assignedTo],
      );
      if (!user)
        throw new DomainError(
          "not_found",
          "The assigned user was not found in this agency.",
          404,
        );
    }
    const id = randomUUID();
    await this.db.query(
      `INSERT INTO ai_governance_event_updates
       (id,agency_id,event_id,status,note,assigned_to,updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [id, this.cfg.agencyId, eventId, b.status, b.note, b.assignedTo, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ai_governance.event.update",
      resourceType: "ai_governance_event_update",
      resourceId: id,
      outcome: "success",
      detail: {
        useCaseId,
        eventId,
        status: b.status,
        assigned: Boolean(b.assignedTo),
      },
    });
    return { id };
  }

  async detail(p: Principal, useCaseId: string) {
    await this.mustRead(p, "ai_governance.detail", useCaseId);
    if (!(await this.hasUseCase(useCaseId)))
      throw new DomainError("not_found", "This use case was not found.", 404);
    const versions = await q<CurrentVersion>(
      this.db,
      `SELECT id, use_case_id, version, name, purpose, owner, system_name,
              model_name, provider, provider_version, data_use_summary,
              affected_groups, intended_users, lifecycle_status,
              source_references, evidence_links, next_review_on, created_by, created_at
       FROM ai_governance_use_case_versions
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY version DESC`,
      [this.cfg.agencyId, useCaseId],
    );
    const assessments = await q<{
      id: string;
      version: number;
      content: AssessmentInput;
      created_by: string;
      created_at: Date | string;
    }>(
      this.db,
      `SELECT id,version,content,created_by,created_at
       FROM ai_governance_assessments
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY version DESC`,
      [this.cfg.agencyId, useCaseId],
    );
    const reviews = await q<{
      id: string;
      assessment_id: string;
      outcome: string;
      scope: string;
      findings: string;
      reviewer_id: string;
      reviewed_at: Date | string;
    }>(
      this.db,
      `SELECT id,assessment_id,outcome,scope,findings,reviewer_id,reviewed_at
       FROM ai_governance_independent_reviews
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY reviewed_at DESC`,
      [this.cfg.agencyId, useCaseId],
    );
    const determinations = await q<{
      id: string;
      assessment_id: string | null;
      status: string;
      nist_applicability: string;
      omb_m2521_applicability: string;
      rationale: string;
      decided_by: string;
      decided_at: Date | string;
    }>(
      this.db,
      `SELECT id,assessment_id,status,nist_applicability,omb_m2521_applicability,
              rationale,decided_by,decided_at
       FROM ai_governance_determinations
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY decided_at DESC`,
      [this.cfg.agencyId, useCaseId],
    );
    const riskAcceptances = await q<{
      id: string;
      assessment_id: string | null;
      residual_risk: string;
      acceptance_rationale: string;
      accepted_by: string;
      accepted_at: Date | string;
    }>(
      this.db,
      `SELECT id,assessment_id,residual_risk,acceptance_rationale,accepted_by,accepted_at
       FROM ai_governance_risk_acceptances
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY accepted_at DESC`,
      [this.cfg.agencyId, useCaseId],
    );
    const schedules = await q<{
      id: string;
      version: number;
      status: string;
      cadence_days: number;
      next_review_on: string;
      owner: string;
      created_by: string;
      created_at: Date | string;
    }>(
      this.db,
      `SELECT id,version,status,cadence_days,next_review_on,owner,created_by,created_at
       FROM ai_governance_monitoring_schedules
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY version DESC`,
      [this.cfg.agencyId, useCaseId],
    );
    const events = await q<{
      id: string;
      event_type: string;
      category: string;
      urgency: string;
      summary: string;
      observed_on: string | null;
      due_on: string | null;
      recorded_by: string | null;
      created_at: Date | string;
      triage_status: string | null;
      triage_note: string | null;
      assigned_to: string | null;
      updated_by: string | null;
      triaged_at: Date | string | null;
    }>(
      this.db,
      `SELECT e.id,e.schedule_id,e.event_type,e.category,e.urgency,e.summary,
              e.observed_on,e.due_on,e.recorded_by,e.created_at,
              u.status AS triage_status,u.note AS triage_note,u.assigned_to,
              u.updated_by,u.created_at AS triaged_at
       FROM ai_governance_events e
       LEFT JOIN LATERAL (
         SELECT status,note,assigned_to,updated_by,created_at
         FROM ai_governance_event_updates
         WHERE agency_id=e.agency_id AND event_id=e.id
         ORDER BY created_at DESC LIMIT 1
       ) u ON true
       WHERE e.agency_id=$1 AND e.use_case_id=$2
       ORDER BY e.created_at DESC`,
      [this.cfg.agencyId, useCaseId],
    );
    const currentAssessment = assessments[0] ?? null;
    const assessmentReviews = currentAssessment
      ? reviews.filter((r) => r.assessment_id === currentAssessment.id)
      : [];
    const evidence = await this.evidence(p, versions[0]?.evidence_links ?? []);
    const currentStatus = await this.getStatus(
      useCaseId,
      versions[0]?.lifecycle_status,
    );
    return {
      useCase: versions[0]
        ? {
            ...this.presentUseCase(versions[0]),
            reviewDue: Boolean(
              versions[0].lifecycle_status !== "retired" &&
              versions[0].next_review_on &&
              String(versions[0].next_review_on).slice(0, 10) <=
                todayYmd(this.cfg.accountManagement.workHours.timeZone),
            ),
            determination: currentStatus.determination,
            readiness: currentStatus.assessment?.readiness ?? {
              status: "incomplete",
              missing: ["Impact assessment"],
              reviewed: false,
            },
            nextMonitoringOn: currentStatus.nextMonitoringOn,
            monitoringDue: currentStatus.monitoringDue,
          }
        : null,
      useCaseVersions: versions.map((v) => this.presentUseCase(v)),
      assessment: currentAssessment
        ? {
            id: currentAssessment.id,
            version: currentAssessment.version,
            content: currentAssessment.content,
            createdBy: currentAssessment.created_by,
            createdAt: currentAssessment.created_at,
          }
        : null,
      assessmentVersions: assessments.map((a) => ({
        id: a.id,
        version: a.version,
        createdBy: a.created_by,
        createdAt: a.created_at,
      })),
      readiness: assessmentReadiness(
        currentAssessment?.content ?? null,
        assessmentReviews,
      ),
      reviews: reviews.map((review) => ({
        id: review.id,
        assessmentId: review.assessment_id,
        outcome: review.outcome,
        scope: review.scope,
        findings: review.findings,
        reviewerId: review.reviewer_id,
        reviewedAt: review.reviewed_at,
      })),
      determinations: determinations.map((row) => ({
        id: row.id,
        assessmentId: row.assessment_id,
        status: row.status,
        nistApplicability: row.nist_applicability,
        ombM2521Applicability: row.omb_m2521_applicability,
        rationale: row.rationale,
        decidedBy: row.decided_by,
        decidedAt: row.decided_at,
      })),
      riskAcceptances: riskAcceptances.map((row) => ({
        id: row.id,
        assessmentId: row.assessment_id,
        residualRisk: row.residual_risk,
        acceptanceRationale: row.acceptance_rationale,
        acceptedBy: row.accepted_by,
        acceptedAt: row.accepted_at,
      })),
      schedules: schedules.map((row) => ({
        id: row.id,
        version: row.version,
        status: row.status,
        cadenceDays: row.cadence_days,
        nextReviewOn: row.next_review_on,
        owner: row.owner,
        createdBy: row.created_by,
        createdAt: row.created_at,
      })),
      events: events.map((row) => ({
        id: row.id,
        eventType: row.event_type,
        category: row.category,
        urgency: row.urgency,
        summary: row.summary,
        observedOn: row.observed_on,
        dueOn: row.due_on,
        recordedBy: row.recorded_by,
        createdAt: row.created_at,
        status: row.triage_status ?? "open",
        triageNote: row.triage_note,
        assignedTo: row.assigned_to,
        updatedBy: row.updated_by,
        triagedAt: row.triaged_at,
      })),
      evidence,
      status: currentStatus.determination.status,
    };
  }

  async actionQueue(p: Principal) {
    await this.mustRead(p, "ai_governance.action_queue");
    return q<{
      id: string;
      use_case_id: string;
      use_case_name: string;
      event_type: string;
      category: string;
      urgency: string;
      summary: string;
      due_on: string | null;
      observed_on: string | null;
      created_at: Date | string;
      status: string;
      assigned_to: string | null;
    }>(
      this.db,
      `SELECT e.id,e.use_case_id,v.name AS use_case_name,e.event_type,e.category,
              e.urgency,e.summary,e.due_on,e.observed_on,e.created_at,
              COALESCE(u.status,'open') AS status,u.assigned_to
       FROM ai_governance_events e
       JOIN LATERAL (
         SELECT name FROM ai_governance_use_case_versions
         WHERE agency_id=e.agency_id AND use_case_id=e.use_case_id
         ORDER BY version DESC LIMIT 1
       ) v ON true
       LEFT JOIN LATERAL (
         SELECT status,assigned_to FROM ai_governance_event_updates
         WHERE agency_id=e.agency_id AND event_id=e.id
         ORDER BY created_at DESC LIMIT 1
       ) u ON true
       WHERE e.agency_id=$1 AND COALESCE(u.status,'open') <> 'resolved'
       ORDER BY CASE e.urgency WHEN 'immediate' THEN 0 WHEN 'prompt' THEN 1 ELSE 2 END,
                e.due_on ASC NULLS LAST,e.created_at DESC
       LIMIT 100`,
      [this.cfg.agencyId],
    ).then((rows) =>
      rows.map((row) => ({
        id: row.id,
        useCaseId: row.use_case_id,
        useCaseName: row.use_case_name,
        eventType: row.event_type,
        category: row.category,
        urgency: row.urgency,
        summary: row.summary,
        dueOn: row.due_on,
        observedOn: row.observed_on,
        createdAt: row.created_at,
        status: row.status,
        assignedTo: row.assigned_to,
      })),
    );
  }

  private async evidence(p: Principal, links: EvidenceLink[]) {
    const sources = await q<{
      id: string;
      name: string;
      basis: string;
      license_id: string | null;
      terms_url: string | null;
      evidence_sha256: string | null;
      recorded_at: Date | string;
    }>(
      this.db,
      `SELECT id,name,basis,license_id,terms_url,evidence_sha256,recorded_at
       FROM model_sources WHERE agency_id=$1 ORDER BY recorded_at DESC`,
      [this.cfg.agencyId],
    );
    const secondLookEvidence = await q<{
      id: string;
      list_file: string;
      roles: string[];
      rules_sha256: string;
      prepared_at: Date | string;
    }>(
      this.db,
      `SELECT id,list_file,roles,rules_sha256,prepared_at
       FROM second_look_evidence WHERE agency_id=$1 ORDER BY prepared_at DESC`,
      [this.cfg.agencyId],
    );
    const secondLookTraining = await q<{
      id: string;
      status: string;
      candidate_file: string | null;
      created_at: Date | string;
    }>(
      this.db,
      `SELECT id,status,candidate_file,created_at
       FROM second_look_training_runs WHERE agency_id=$1 ORDER BY created_at DESC`,
      [this.cfg.agencyId],
    );
    const secondLookSettings = await q<{
      id: string;
      version: number;
      element_code: string;
      list_file: string;
      status: string;
      proposed_at: Date | string;
    }>(
      this.db,
      `SELECT id,version,element_code,list_file,status,proposed_at
       FROM second_look_settings WHERE agency_id=$1 ORDER BY proposed_at DESC`,
      [this.cfg.agencyId],
    );
    const [llmSwitch, chatTotals, feedbackTotals, monitoring] =
      await Promise.all([
        one<
          { enabled: boolean; changed_at: Date | string } & Record<
            string,
            unknown
          >
        >(
          this.db,
          "SELECT enabled,changed_at FROM feature_switches WHERE agency_id=$1 AND key=$2",
          [this.cfg.agencyId, "llm_assistance"],
        ),
        one<{ total: number; modelRejected: number }>(
          this.db,
          `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE model_rejected_reason IS NOT NULL)::int AS "modelRejected"
         FROM policy_chat_exchanges WHERE agency_id=$1`,
          [this.cfg.agencyId],
        ),
        q<{ decision: string; count: number }>(
          this.db,
          `SELECT decision,count(*)::int AS count
         FROM policy_chat_feedback WHERE agency_id=$1 GROUP BY decision ORDER BY decision`,
          [this.cfg.agencyId],
        ),
        this.modelMonitoring.viewForGovernance(p),
      ]);
    const linkedSet = new Set(
      links.map((link) => `${link.kind}:${link.recordId ?? ""}`),
    );
    return {
      links: [...links],
      linked: {
        modelSources: sources.filter((row) =>
          linkedSet.has(`model_source:${row.id}`),
        ),
        secondLookEvidence: secondLookEvidence.filter((row) =>
          linkedSet.has(`second_look_evidence:${row.id}`),
        ),
        secondLookTraining: secondLookTraining.filter((row) =>
          linkedSet.has(`second_look_training:${row.id}`),
        ),
        secondLookSettings: secondLookSettings.filter((row) =>
          linkedSet.has(`second_look_setting:${row.id}`),
        ),
      },
      available: {
        modelSources: sources,
        secondLookEvidence,
        secondLookTraining,
        secondLookSettings,
      },
      modelMonitoring: {
        linked: linkedSet.has("second_look_monitoring:"),
        report: monitoring,
      },
      predictiveAnalytics: {
        linked: {
          pilotImpactStudy: linkedSet.has("pilot_impact_study:"),
          errorRateForecast: linkedSet.has("error_rate_forecast:"),
          reviewIntakeForecast: linkedSet.has("review_intake_forecast:"),
          qcCalibrationDigest: linkedSet.has("qc_calibration_digest:"),
        },
        endpoints: {
          errorRateForecast: "/api/reports/error-rate-forecast",
          reviewIntakeForecast: "/api/reports/review-intake-forecast",
          qcCalibrationDigest: "/api/reports/qc-calibration-digest",
        },
        note: "Operational forecasts, impact studies, and signed FNS-380-1 calibration digests are linked here as aggregate governance evidence.",
      },
      policyChat: {
        linked: {
          settings: linkedSet.has("policy_chat_settings:"),
          outputChecks: linkedSet.has("policy_chat_output_checks:"),
          audit: linkedSet.has("policy_chat_audit:"),
          feedback: linkedSet.has("policy_chat_feedback:"),
        },
        configuration: {
          enabled: Boolean(this.cfg.policyChat?.enabled),
          provider: this.cfg.policyChat?.provider ?? null,
          model: this.cfg.policyChat?.model ?? null,
          llmAssistanceEnabled: llmSwitch?.enabled ?? true,
          llmSwitchChangedAt: llmSwitch?.changed_at ?? null,
        },
        outputChecks: {
          auditedExchanges: chatTotals?.total ?? 0,
          rejectedModelOutputs: chatTotals?.modelRejected ?? 0,
          note: "Only aggregate counts are shown; exchange text is not copied into governance records.",
        },
        feedback: feedbackTotals,
      },
    };
  }

  private presentUseCase(v: CurrentVersion) {
    return {
      id: v.use_case_id,
      versionId: v.id,
      version: v.version,
      name: v.name,
      purpose: v.purpose,
      owner: v.owner,
      systemName: v.system_name,
      modelName: v.model_name,
      provider: v.provider,
      providerVersion: v.provider_version,
      dataUseSummary: v.data_use_summary,
      affectedGroups: v.affected_groups,
      intendedUsers: v.intended_users,
      lifecycleStatus: v.lifecycle_status,
      sourceReferences: v.source_references,
      evidenceLinks: v.evidence_links,
      nextReviewOn: v.next_review_on,
      createdBy: v.created_by,
      createdAt: v.created_at,
    };
  }

  private async getStatus(useCaseId: string, lifecycleStatus?: string) {
    const decisions = await q<{
      id: string;
      assessment_id: string | null;
      status: string;
      nist_applicability: string;
      omb_m2521_applicability: string;
      rationale: string;
      decided_by: string;
      decided_at: Date | string;
    }>(
      this.db,
      `SELECT id,assessment_id,status,nist_applicability,omb_m2521_applicability,
              rationale,decided_by,decided_at
       FROM ai_governance_determinations
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY decided_at DESC LIMIT 1`,
      [this.cfg.agencyId, useCaseId],
    );
    const assessment = await q<{
      id: string;
      version: number;
      content: AssessmentInput;
    }>(
      this.db,
      `SELECT id,version,content FROM ai_governance_assessments
       WHERE agency_id=$1 AND use_case_id=$2 ORDER BY version DESC LIMIT 1`,
      [this.cfg.agencyId, useCaseId],
    );
    const reviews = assessment[0]
      ? await q<{ outcome: string }>(
          this.db,
          "SELECT outcome FROM ai_governance_independent_reviews WHERE agency_id=$1 AND assessment_id=$2",
          [this.cfg.agencyId, assessment[0].id],
        )
      : [];
    const schedules = await q<{
      version: number;
      status: string;
      next_review_on: string;
    }>(
      this.db,
      "SELECT version,status,next_review_on FROM ai_governance_monitoring_schedules WHERE agency_id=$1 AND use_case_id=$2 ORDER BY version DESC",
      [this.cfg.agencyId, useCaseId],
    );
    const currentSchedule = latestBy(schedules);
    const determination = decisions[0]
      ? {
          id: decisions[0].id,
          assessmentId: decisions[0].assessment_id,
          status: decisions[0].status,
          nistApplicability: decisions[0].nist_applicability,
          ombM2521Applicability: decisions[0].omb_m2521_applicability,
          rationale: decisions[0].rationale,
          decidedBy: decisions[0].decided_by,
          decidedAt: decisions[0].decided_at,
        }
      : {
          status: "unresolved",
          nistApplicability: "undetermined",
          ombM2521Applicability: "undetermined",
          rationale: null,
          decidedBy: null,
          decidedAt: null,
        };
    const activeSchedule =
      lifecycleStatus === "retired" ? null : currentSchedule;
    return {
      determination,
      assessment: assessment[0]
        ? {
            id: assessment[0].id,
            version: assessment[0].version,
            readiness: assessmentReadiness(assessment[0].content, reviews),
          }
        : null,
      nextMonitoringOn:
        activeSchedule?.status === "active"
          ? activeSchedule.next_review_on
          : null,
      monitoringDue: Boolean(
        activeSchedule?.status === "active" &&
        activeSchedule.next_review_on <=
          todayYmd(this.cfg.accountManagement.workHours.timeZone),
      ),
    };
  }

  /** Called by the existing scheduler. Due reminders enter the human action queue and audit chain; they do not masquerade as model-accuracy alerts. */
  async sweepDue(today: string): Promise<number> {
    const date = ymd.parse(today);
    let created = 0;
    const reviewDue = await q<{
      use_case_id: string;
      version_id: string;
      name: string;
      due_on: string;
    }>(
      this.db,
      `SELECT v.use_case_id,v.id AS version_id,v.name,v.next_review_on AS due_on
       FROM ai_governance_use_case_versions v
       JOIN (
         SELECT agency_id,use_case_id,max(version) AS version
         FROM ai_governance_use_case_versions WHERE agency_id=$1
         GROUP BY agency_id,use_case_id
       ) latest ON latest.agency_id=v.agency_id AND latest.use_case_id=v.use_case_id
              AND latest.version=v.version
       WHERE v.agency_id=$1 AND v.lifecycle_status <> 'retired'
         AND v.next_review_on IS NOT NULL AND v.next_review_on <= $2::date`,
      [this.cfg.agencyId, date],
    );
    for (const row of reviewDue) {
      const id = randomUUID();
      const notify = await this.db.transaction(async (tx) => {
        const inserted = await q<{ id: string }>(
          tx,
          `INSERT INTO ai_governance_events
           (id,agency_id,use_case_id,use_case_version_id,event_type,category,urgency,
            summary,due_on,recorded_by)
           VALUES ($1,$2,$3,$4,'review_due','scheduled_review','prompt',$5,$6,NULL)
           ON CONFLICT DO NOTHING RETURNING id`,
          [
            id,
            this.cfg.agencyId,
            row.use_case_id,
            row.version_id,
            `Scheduled governance review is due for ${row.name}.`,
            row.due_on,
          ],
        );
        if (!inserted.length) return null;
        return this.audit.appendIn(tx, {
          actorId: null,
          actorRoles: [],
          action: "ai_governance.reminder.create",
          resourceType: "ai_governance_event",
          resourceId: id,
          outcome: "success",
          detail: {
            useCaseId: row.use_case_id,
            eventType: "review_due",
            dueOn: row.due_on,
          },
        });
      });
      if (notify) {
        created += 1;
        notify();
      }
    }
    const schedules = await q<{
      id: string;
      use_case_id: string;
      name: string;
      due_on: string;
    }>(
      this.db,
      `SELECT s.id,s.use_case_id,v.name,s.next_review_on AS due_on
       FROM ai_governance_monitoring_schedules s
       JOIN (
         SELECT agency_id,use_case_id,max(version) AS version
         FROM ai_governance_monitoring_schedules WHERE agency_id=$1
         GROUP BY agency_id,use_case_id
       ) latest ON latest.agency_id=s.agency_id AND latest.use_case_id=s.use_case_id
              AND latest.version=s.version
       JOIN (
         SELECT agency_id,use_case_id,max(version) AS version
         FROM ai_governance_use_case_versions WHERE agency_id=$1
         GROUP BY agency_id,use_case_id
       ) use_latest ON use_latest.agency_id=s.agency_id
                   AND use_latest.use_case_id=s.use_case_id
       JOIN ai_governance_use_case_versions v
         ON v.agency_id=use_latest.agency_id
        AND v.use_case_id=use_latest.use_case_id
        AND v.version=use_latest.version
       WHERE s.agency_id=$1 AND s.status='active' AND s.next_review_on <= $2::date
         AND v.lifecycle_status <> 'retired'`,
      [this.cfg.agencyId, date],
    );
    for (const row of schedules) {
      const id = randomUUID();
      const notify = await this.db.transaction(async (tx) => {
        const inserted = await q<{ id: string }>(
          tx,
          `INSERT INTO ai_governance_events
           (id,agency_id,use_case_id,schedule_id,event_type,category,urgency,
            summary,due_on,recorded_by)
           VALUES ($1,$2,$3,$4,'monitoring_due','scheduled_monitoring','prompt',$5,$6,NULL)
           ON CONFLICT DO NOTHING RETURNING id`,
          [
            id,
            this.cfg.agencyId,
            row.use_case_id,
            row.id,
            `Scheduled AI use-case monitoring is due for ${row.name}.`,
            row.due_on,
          ],
        );
        if (!inserted.length) return null;
        return this.audit.appendIn(tx, {
          actorId: null,
          actorRoles: [],
          action: "ai_governance.reminder.create",
          resourceType: "ai_governance_event",
          resourceId: id,
          outcome: "success",
          detail: {
            useCaseId: row.use_case_id,
            eventType: "monitoring_due",
            dueOn: row.due_on,
          },
        });
      });
      if (notify) {
        created += 1;
        notify();
      }
    }
    return created;
  }
}
