// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Governed changes to rule records: anyone with permission may propose, a director with a fresh second factor approves (never their own proposal), and approval re-checks the rule and writes it in one statement, then has the desk aids that print the rule regenerated.
 * @module domain/rule_changes
 * @see HG-7; SOD-4; X-19.13
 * @remarks
 * Data handled: rule records and reasons only (policy data, not personal data); proposers and deciders are recorded by user id; every step is audited.
 * Access: `param:propose` to propose; `config:read` or `param:propose` to view; the proposer to withdraw; HG-7 gate (director, step-up, separation of duties) to approve or reject. Only the software owner proposes or approves a change to a federal rule; others stay within the agency's jurisdiction.
 */
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { QcRules } from "./qc_rules.js";
import {
  RuleSet,
  lintRule,
  overlaps,
  loadRuleRecords,
  ruleKey,
  hashSnippet,
  governingProblems,
  GOVERNING_ROLES,
  AUTHORITIES,
  currentJurisdictions,
  evaluate,
  RuleError,
  type Facts,
  type RuleRecord,
} from "../rules/index.js";
import { todayYmd } from "./deadlines.js";
import {
  jawnarchAllZ3Axiom,
  jawnarchAllZ3Axioms,
} from "../rules/jawnarch_all_z3.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";
import { isRuleJurisdictionInAgencyScope } from "../rules/jurisdictions.js";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d,
    "Not a real date",
  );
const text = (max: number) => z.string().trim().max(max);
const capturedSourceJson = z
  .string()
  .max(64_000)
  .refine((value) => {
    try {
      const parsed: unknown = JSON.parse(value);
      return (
        typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      );
    } catch {
      return false;
    }
  }, "Captured source record must be a JSON object.");
const KINDS = [
  "parameter",
  "computation",
  "test",
  "validation",
  "deadline",
  "gate",
  "transition",
  "permission",
] as const;
const UNITS = [
  "cents",
  "percent",
  "count",
  "days",
  "months",
  "bool",
  "code",
  "text",
  "date",
  "json",
] as const;

/** The shape of a proposed rule record. Evidence and fields the server owns (hash, who changed it) are set by the server, not trusted from the caller. */
export const ProposedRuleSchema = z
  .object({
    id: z
      .string()
      .regex(
        /^[a-z][a-z0-9_.]{2,100}$/,
        "Rule ids are lower-case words joined by dots, such as snap.param.tolerance",
      ),
    jurisdiction: z
      .string()
      .regex(
        /^[A-Za-z0-9_-]{2,40}$/,
        "Use a jurisdiction id from the jurisdiction list, such as US or MD",
      ),
    program: text(80).min(1),
    kind: z.enum(KINDS),
    title: text(200).min(3),
    description: text(2000).optional(),
    effective: z.object({ from: isoDate, to: isoDate.optional() }),
    unit: z.enum(UNITS),
    value: z.unknown().optional(),
    expr: z.unknown().optional(),
    inputs: z.array(text(160)).max(100).optional(),
    origin: z
      .object({
        repository: text(200).min(1),
        sourceId: text(200).min(1),
        locator: text(1000).min(1),
        versionSha256: z.string().regex(/^[a-f0-9]{64}$/),
        sourceTaxYear: z.number().int().min(1900).max(2100).optional(),
        effectiveDateBasis: z
          .enum(["source_date", "source_tax_year"])
          .optional(),
        sourcePayloadSha256: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
        captureSourceRecordSha256: z
          .string()
          .regex(/^[a-f0-9]{64}$/)
          .optional(),
        sourceRecordJson: capturedSourceJson.optional(),
        sourceRecordCopies: z
          .array(
            z
              .object({
                family: z.enum(["registry_z3", "workbook_z3"]),
                sourceKey: text(300).min(1),
                sourceId: text(300).min(1),
                sourcePath: text(1000).min(1),
                sourcePointer: z
                  .union([
                    text(1000).min(1),
                    z
                      .object({
                        sheet: text(200).min(1),
                        row: z.number().int().positive(),
                      })
                      .strict(),
                  ])
                  .optional(),
                sourcePayloadSha256: z.string().regex(/^[a-f0-9]{64}$/),
                captureRecordSha256: text(200),
                payloadJson: capturedSourceJson,
              })
              .strict(),
          )
          .max(100)
          .optional(),
        sourceOccurrences: z
          .array(
            z
              .object({
                sourceKey: text(300).min(1).optional(),
                sourceId: text(300).min(1),
                sourcePath: text(1000).min(1),
                exportName: text(200).min(1).optional(),
                sourcePointer: z
                  .union([
                    text(1000).min(1),
                    z
                      .object({
                        sheet: text(200).min(1),
                        row: z.number().int().positive(),
                      })
                      .strict(),
                  ])
                  .optional(),
                revision: z
                  .string()
                  .regex(/^[a-f0-9]{40,64}$/)
                  .optional(),
                revisions: z
                  .array(z.string().regex(/^[a-f0-9]{40,64}$/))
                  .max(100)
                  .optional(),
                branches: z.array(text(200).min(1)).max(100),
                sourceBodySha256: z.string().regex(/^[a-f0-9]{64}$/),
                sourceRegistryBodySha256: z
                  .string()
                  .regex(/^[a-f0-9]{64}$/)
                  .optional(),
                recordSha256: z.string().regex(/^[a-f0-9]{64}$/),
              })
              .strict(),
          )
          .max(100)
          .optional(),
      })
      .strict()
      .optional(),
    source: z.object({
      citation: text(500).min(3),
      snippet: text(4000).optional(),
      url: text(500).optional(),
      tier: z.number().int().min(0).max(3),
      verifiedBy: text(200).optional(),
      verifiedAt: isoDate.optional(),
      governing: z
        .array(
          z
            .object({
              identity: text(80),
              citation: text(500),
              documentType: text(40),
              url: text(500),
              sha256: text(80).optional(),
              readOnline: z.boolean().optional(),
              retrievedAt: isoDate,
              reviewedBy: text(200),
              role: z.enum(GOVERNING_ROLES),
              roleExplanation: text(1000),
            })
            .strict(),
        )
        .max(30)
        .optional(),
    }),
    status: z.enum(["active", "draft", "retired"]),
    notes: text(2000).optional(),
    courtCase: z
      .object({
        name: text(300).min(3),
        status: text(1000).min(3),
        checkedOn: isoDate,
        url: z.url({ protocol: /^https$/ }).max(500),
      })
      .strict()
      .optional(),
    authority: z.enum(AUTHORITIES).optional(),
    floorId: z
      .string()
      .regex(/^[a-z][a-z0-9_.]{2,100}$/)
      .optional(),
    limit: z.enum(["min", "max"]).optional(),
    /** Set by the server on approval. Accepted so a record copied from the rules screen can be sent back, then ignored. */
    changedBy: z.unknown().optional(),
    changedAt: z.unknown().optional(),
    reason: z.unknown().optional(),
  })
  .strict();

const canon = (v: unknown): string =>
  v === null || typeof v !== "object"
    ? JSON.stringify(v ?? null)
    : Array.isArray(v)
      ? "[" + v.map(canon).join(",") + "]"
      : "{" +
        Object.keys(v)
          .sort(comparePaths)
          .map(
            (k) =>
              JSON.stringify(k) +
              ":" +
              canon((v as Record<string, unknown>)[k]),
          )
          .join(",") +
        "}";

/** Digest of a proposed record, taken when it is proposed and checked again at approval, so the record a director approves is the record that was proposed. */
export const proposalDigest = (rec: unknown): string =>
  createHash("sha256").update(canon(rec)).digest("hex");

export interface FieldChange {
  field: string;
  from: unknown;
  to: unknown;
}
const FIELDS: [string, (r: RuleRecord) => unknown][] = [
  ["title", (r) => r.title],
  ["description", (r) => r.description],
  ["program", (r) => r.program],
  ["kind", (r) => r.kind],
  ["unit", (r) => r.unit],
  ["status", (r) => r.status],
  ["effective.to", (r) => r.effective.to],
  ["value", (r) => r.value],
  ["expr", (r) => r.expr],
  ["inputs", (r) => r.inputs],
  ["source.citation", (r) => r.source.citation],
  ["source.snippet", (r) => r.source.snippet],
  ["source.url", (r) => r.source.url],
  ["source.tier", (r) => r.source.tier],
  ["source.governing", (r) => r.source.governing],
  ["source.verifiedBy", (r) => r.source.verifiedBy],
  ["source.verifiedAt", (r) => r.source.verifiedAt],
  [
    "origin",
    (r) =>
      r.origin
        ? {
            repository: r.origin.repository,
            sourceId: r.origin.sourceId,
            locator: r.origin.locator,
            versionSha256: r.origin.versionSha256,
            sourcePayloadSha256: r.origin.sourcePayloadSha256,
            captureSourceRecordSha256: r.origin.captureSourceRecordSha256,
            sourceRecordCopies: r.origin.sourceRecordCopies?.map(
              ({ family, sourceKey, sourceId, sourcePath, sourcePointer }) => ({
                family,
                sourceKey,
                sourceId,
                sourcePath,
                sourcePointer,
              }),
            ),
            sourceOccurrences: r.origin.sourceOccurrences?.map(
              ({
                revision,
                revisions,
                branches,
                sourcePath,
                sourceBodySha256,
              }) => ({
                revision,
                revisions,
                branches,
                sourcePath,
                sourceBodySha256,
              }),
            ),
          }
        : undefined,
  ],
  ["notes", (r) => r.notes],
  ["courtCase", (r) => r.courtCase],
  ["authority", (r) => r.authority],
];
export function diffRules(from: RuleRecord, to: RuleRecord): FieldChange[] {
  return FIELDS.filter(([, get]) => canon(get(from)) !== canon(get(to))).map(
    ([field, get]) => ({ field, from: get(from) ?? null, to: get(to) ?? null }),
  );
}

const reason = (v: unknown, what: string, min = 5) => {
  const t = String(v ?? "").trim();
  if (t.length < min) throw new DomainError("text_required", what, 400);
  return t.slice(0, 2000);
};

export class RuleChangeService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private qc: QcRules,
    private today: () => string = () =>
      todayYmd(cfg.accountManagement.workHours.timeZone),
    /** X-19.13: told the id of each rule an approval changes, so desk aids that print it get a new edition and flag their training module. */
    private onRuleChanged?: (
      ruleId: string,
      actorId: string,
    ) => Promise<unknown>,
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
      resourceType: "rule_change",
      resourceId: id,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError(
      step ? "step_up_required" : "forbidden",
      why,
      step ? 401 : 403,
    );
  }
  private async row(id: string) {
    const r = await one<{
      id: string;
      agency_id: string;
      rule_key: string;
      kind: "new" | "revise";
      proposed: RuleRecord;
      base: RuleRecord | null;
      changes: FieldChange[];
      reason: string;
      status: "proposed" | "approved" | "rejected" | "withdrawn";
      proposed_by: string;
      proposed_at: Date;
      decided_by: string | null;
      decided_at: Date | null;
      decision_note: string | null;
      proposed_digest: string | null;
    }>(this.db, "SELECT * FROM rule_changes WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!r) throw new DomainError("not_found", "Change not found", 404);
    return r;
  }
  private readable(p: Principal) {
    return (
      p.kind === "human" &&
      (this.policy.has(p, "config:read") || this.policy.has(p, "param:propose"))
    );
  }

  /** Everyone but the software owner may change rules only for the agency's jurisdiction and those under it. Top (federal) rules are the software owner's alone. */
  private requireRuleScope(p: Principal, jurisdictionId: string) {
    if (this.policy.isSoftwareOwner(p)) return;
    const tree = currentJurisdictions();
    if (!tree.get(jurisdictionId).parents.length)
      throw new DomainError(
        "bad_scope",
        "Only the software owner can change federal rules. Ask the software owner to make this change.",
        403,
      );
    const own = this.cfg.brand.jurisdictionId;
    if (!own)
      throw new DomainError(
        "no_state_configured",
        "This installation has no jurisdiction set, so rules below the top cannot be changed here",
        409,
      );
    if (!isRuleJurisdictionInAgencyScope(tree, jurisdictionId, own))
      throw new DomainError(
        "bad_scope",
        `Rules here can only be changed for ${own} and the jurisdictions under it`,
        403,
      );
  }

  /** Problems that would stop this record from being approved, checked against a rule set with the record applied. */
  private problemsWith(rec: RuleRecord, others: RuleRecord[]): string[] {
    const key = ruleKey(rec);
    const set = new RuleSet([...others.filter((r) => ruleKey(r) !== key), rec]);
    return [
      ...lintRule(rec, set),
      ...overlaps(set)
        .filter((o) => o.id === rec.id)
        .map(
          (o) =>
            `Versions starting ${o.a} and ${o.b} overlap; end the earlier one the day before the later one starts`,
        ),
    ];
  }

  /**
   * Installs one exact captured version through the normal proposal and decision
   * path. Repeat requests resume the same pending proposal or report an unchanged
   * active record; they never overwrite agency edits or reactivate retired rules.
   */
  async activateCaptured(
    p: Principal,
    captureId: string,
    explanation: string,
  ): Promise<{ status: "activated" | "already_active"; changeId?: string }> {
    if (!this.policy.soloOwner(p))
      return this.deny(
        p,
        "rule.capture.activate",
        captureId,
        "Captured-rule activation requires the configured solo software owner",
      );
    const gate = this.policy.canDecide(p, "HG-7", { proposedBy: p.id });
    if (!gate.allow)
      return this.deny(
        p,
        "rule.capture.activate",
        captureId,
        gate.reason,
        !!gate.needsStepUp,
      );
    const why = reason(
      explanation,
      "Say why the captured rules should be activated",
    );
    const captured = jawnarchAllZ3Axiom(captureId);
    if (!captured)
      throw new DomainError(
        "not_found",
        "The captured rule version was not found.",
        404,
      );
    if (!captured.proposal.available)
      throw new DomainError("source_incomplete", captured.proposal.reason, 422);
    const rec = ProposedRuleSchema.parse(
      captured.proposal.record,
    ) as RuleRecord;
    const comparableRecord = (record: RuleRecord) => {
      const {
        changedBy: _by,
        changedAt: _at,
        reason: _why,
        ...body
      } = ProposedRuleSchema.parse(record) as RuleRecord;
      if (!body.origin) return body;
      const {
        sourceOccurrences: _occurrences,
        sourceRecordCopies: _copies,
        ...origin
      } = body.origin;
      return { ...body, origin };
    };
    const sameRecord = (record: RuleRecord) => {
      return (
        proposalDigest(comparableRecord(record)) ===
        proposalDigest(comparableRecord(rec))
      );
    };
    const key = ruleKey(rec);
    const installed = (await loadRuleRecords(this.db)).find(
      (r) => ruleKey(r) === key,
    );
    if (installed) {
      if (installed.status === "active" && sameRecord(installed))
        return { status: "already_active" };
      throw new DomainError(
        "installed_version_differs",
        "This source version already has a differing installed record. Review its changes individually; whole-capture activation will not overwrite it.",
        409,
      );
    }
    const competing = jawnarchAllZ3Axioms().rules.some((other) => {
      if (!other.proposal.available || other.captureId === captureId)
        return false;
      const candidate = other.proposal.record;
      return (
        ruleKey(candidate) !== ruleKey(rec) &&
        candidate.id === rec.id &&
        candidate.program === rec.program &&
        candidate.jurisdiction === rec.jurisdiction &&
        (!candidate.effective.to ||
          candidate.effective.to >= rec.effective.from) &&
        (!rec.effective.to || rec.effective.to >= candidate.effective.from)
      );
    });
    if (competing)
      throw new DomainError(
        "source_versions_conflict",
        "Captured versions overlap for this rule and period. They can be installed as drafts, but whole-capture activation will not choose between them.",
        422,
      );
    const pending = await one<{ id: string; proposed: RuleRecord }>(
      this.db,
      "SELECT id, proposed FROM rule_changes WHERE agency_id=$1 AND rule_key=$2 AND status='proposed'",
      [this.cfg.agencyId, key],
    );
    if (pending && !sameRecord(pending.proposed))
      throw new DomainError(
        "open_proposal",
        "A differing proposal already exists for this version. Review it individually.",
        409,
      );
    const change =
      pending ?? (await this.propose(p, { record: rec, reason: why }));
    await this.decide(p, change.id, { approve: true, note: why });
    return { status: "activated", changeId: change.id };
  }

  async propose(
    p: Principal,
    input: { record: unknown; reason: string },
  ): Promise<{ id: string; kind: "new" | "revise"; changes: FieldChange[] }> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "rule.propose",
        undefined,
        "no permission to propose rule changes",
      );
    const {
      changedBy: _a,
      changedAt: _b,
      reason: _c,
      ...parsed
    } = ProposedRuleSchema.parse(input.record);
    const why = reason(
      input.reason,
      "Say why the rule is changing and what source supports it",
    );
    const tree = currentJurisdictions();
    if (!tree.has(parsed.jurisdiction))
      throw new DomainError(
        "bad_scope",
        `Jurisdiction ${parsed.jurisdiction} is not in the jurisdiction list`,
        400,
      );
    const portfolioOwner = this.policy.isSoftwareOwner(p);
    this.requireRuleScope(p, parsed.jurisdiction);
    const s = parsed.source;
    if (s.tier <= 1) {
      const missing = [
        !s.snippet && "the quoted passage",
        !s.verifiedBy && "who checked it",
        !s.verifiedAt && "the date it was checked",
      ].filter(Boolean);
      if (missing.length)
        throw new DomainError(
          "evidence_required",
          `A tier ${s.tier} rule must record ${missing.join(", ")}`,
          400,
        );
      if (s.verifiedAt! > this.today())
        throw new DomainError(
          "evidence_required",
          "The check date cannot be in the future",
          400,
        );
      const gp = governingProblems(s.governing);
      if (gp.length)
        throw new DomainError(
          "governing_sources_required",
          `The governing sources for this rule are missing or incomplete. A tier ${s.tier} rule must list each document that sets or explains it. Fix the problems listed, or choose a lower tier, such as "Not checked".`,
          400,
          { problems: gp },
        );
    }
    const rec: RuleRecord = {
      ...parsed,
      effective: parsed.effective,
      status: parsed.status,
      kind: parsed.kind,
      unit: parsed.unit,
      source: {
        ...s,
        tier: s.tier as 0 | 1 | 2 | 3,
        ...(s.snippet ? { snippetHash: hashSnippet(s.snippet) } : {}),
      },
    } as RuleRecord;
    const all = await loadRuleRecords(this.db);
    const key = ruleKey(rec);
    const base = all.find((r) => ruleKey(r) === key);
    const changes = base ? diffRules(base, rec) : [];
    if (base && !changes.length)
      throw new DomainError(
        "no_change",
        "Nothing differs from the rule as it is now",
        400,
      );
    if (
      base &&
      base.source.tier <= 1 &&
      changes.some((c) => c.field === "value" || c.field === "expr") &&
      rec.source.verifiedAt === base.source.verifiedAt
    )
      throw new DomainError(
        "evidence_required",
        "A checked rule whose value changes needs a new check date",
        400,
      );
    const problems = this.problemsWith(rec, all);
    if (problems.length)
      throw new DomainError(
        "lint_failed",
        "The rule has problems that must be fixed first",
        422,
        { problems },
      );
    if (
      await one(
        this.db,
        "SELECT 1 FROM rule_changes WHERE agency_id=$1 AND rule_key=$2 AND status='proposed'",
        [this.cfg.agencyId, key],
      )
    )
      throw new DomainError(
        "open_proposal",
        "This rule version already has a change waiting for a decision",
        409,
      );

    const id = randomUUID();
    const kind = base ? "revise" : "new";
    await this.db.query(
      "INSERT INTO rule_changes (id,agency_id,rule_key,kind,proposed,base,changes,reason,proposed_by,proposed_digest) VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10)",
      [
        id,
        this.cfg.agencyId,
        key,
        kind,
        JSON.stringify(rec),
        base ? JSON.stringify(base) : null,
        JSON.stringify(changes),
        why,
        p.id,
        proposalDigest(rec),
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "rule.propose",
      resourceType: "rule_change",
      resourceId: id,
      outcome: "success",
      detail: {
        rule: rec.id,
        key,
        kind,
        fields: changes.map((c) => c.field),
        portfolioOwnerScope: portfolioOwner,
      },
    });
    return { id, kind, changes };
  }

  async list(p: Principal, status?: string) {
    if (!this.readable(p))
      return this.deny(
        p,
        "rule.change.list",
        undefined,
        "no permission to view rule changes",
      );
    return q(
      this.db,
      `SELECT rc.id, rc.rule_key AS "ruleKey", rc.kind, rc.status, rc.reason, rc.changes, rc.proposed->>'id' AS "ruleId", rc.proposed->>'title' AS title,
        rc.proposed_by AS "proposedById", pu.display_name AS "proposedBy", rc.proposed_at AS "proposedAt", du.display_name AS "decidedBy", rc.decided_at AS "decidedAt", rc.decision_note AS "decisionNote"
      FROM rule_changes rc LEFT JOIN users pu ON pu.id = rc.proposed_by LEFT JOIN users du ON du.id = rc.decided_by
      WHERE rc.agency_id=$1 AND ($2::text IS NULL OR rc.status=$2) ORDER BY rc.proposed_at DESC LIMIT 200`,
      [this.cfg.agencyId, status ?? null],
    );
  }

  async get(p: Principal, id: string) {
    if (!this.readable(p))
      return this.deny(
        p,
        "rule.change.read",
        id,
        "no permission to view rule changes",
      );
    const r = await this.row(id);
    const names = await q<{ id: string; display_name: string }>(
      this.db,
      "SELECT id, display_name FROM users WHERE id = ANY($1::text[])",
      [[r.proposed_by, r.decided_by].filter(Boolean)],
    );
    const nm = (x?: string | null) =>
      names.find((n) => n.id === x)?.display_name ?? null;
    const all = r.status === "proposed" ? await loadRuleRecords(this.db) : [];
    const live =
      r.status === "proposed" ? this.problemsWith(r.proposed, all) : [];
    const stale = r.status === "proposed" && this.isStaleAgainst(r, all);
    const gate = this.policy.canDecide(p, "HG-7", {
      proposedBy: r.proposed_by,
    });
    return {
      id: r.id,
      ruleKey: r.rule_key,
      kind: r.kind,
      status: r.status,
      reason: r.reason,
      changes: r.changes,
      proposed: r.proposed,
      base: r.base,
      proposedById: r.proposed_by,
      proposedBy: nm(r.proposed_by),
      proposedAt: r.proposed_at,
      decidedBy: nm(r.decided_by),
      decidedAt: r.decided_at,
      decisionNote: r.decision_note,
      problems: live,
      stale,
      canDecide: gate.allow || !!gate.needsStepUp,
      decideBlockedBy: gate.allow ? null : gate.reason,
    };
  }

  /** Evaluates only the pending proposal version, with currently installed dependencies. Nothing is written. */
  async testProposal(
    p: Principal,
    id: string,
    input: { rulesInForceOn: string; facts: Facts },
  ) {
    if (!this.readable(p))
      return this.deny(
        p,
        "rule.change.test",
        id,
        "no permission to view rule changes",
      );
    const r = await this.row(id);
    if (r.status !== "proposed" || r.proposed.status !== "active")
      throw new DomainError(
        "wrong_state",
        "Only a pending change that would put a rule in force can be tested here.",
        409,
      );
    const all = await loadRuleRecords(this.db);
    if (
      r.proposed_digest !== proposalDigest(r.proposed) ||
      this.isStaleAgainst(r, all)
    )
      throw new DomainError(
        "stale",
        "This proposal no longer matches the rule it would change. Refresh or propose a new change before testing it.",
        409,
      );
    const problems = this.problemsWith(r.proposed, all);
    if (problems.length)
      throw new DomainError(
        "lint_failed",
        "Fix the problems with this rule before testing it.",
        422,
      );
    const scope = {
      rulesInForceOn: input.rulesInForceOn,
      jurisdiction: r.proposed.jurisdiction,
    };
    const set = new RuleSet([
      ...all.filter((rule) => ruleKey(rule) !== r.rule_key),
      r.proposed,
    ]);
    try {
      if (
        r.proposed.effective.from > scope.rulesInForceOn ||
        (r.proposed.effective.to &&
          r.proposed.effective.to < scope.rulesInForceOn) ||
        set.resolve(r.proposed.id, scope).rule !== r.proposed
      )
        throw new DomainError(
          "not_in_force",
          "Choose a date when this proposed version would be in force.",
          422,
        );
      return evaluate(set, input.facts, scope, [r.proposed.id]);
    } catch (error) {
      if (!(error instanceof RuleError)) throw error;
      throw new DomainError(
        error.code,
        error.code === "missing_fact" || error.code === "no_rule"
          ? error.message
          : "The rule could not be evaluated with these facts.",
        422,
      );
    }
  }

  private isStaleAgainst(
    r: {
      rule_key: string;
      kind: "new" | "revise";
      base: RuleRecord | null;
    },
    rules: RuleRecord[],
  ): boolean {
    const cur = rules.find((x) => ruleKey(x) === r.rule_key);
    return r.kind === "revise" ? !cur || canon(cur) !== canon(r.base) : !!cur;
  }

  async withdraw(p: Principal, id: string): Promise<void> {
    const r = await this.row(id);
    if (r.proposed_by !== p.id)
      return this.deny(
        p,
        "rule.change.withdraw",
        id,
        "only the person who proposed a change can withdraw it",
      );
    if (r.status !== "proposed")
      throw new DomainError(
        "wrong_state",
        "This change has already been decided",
        409,
      );
    const u = await this.db.query(
      "UPDATE rule_changes SET status='withdrawn', decided_by=$2, decided_at=now() WHERE id=$1 AND status='proposed'",
      [id, p.id],
    );
    if (!u.affectedRows)
      throw new DomainError(
        "wrong_state",
        "This change has already been decided",
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "rule.change.withdraw",
      resourceType: "rule_change",
      resourceId: id,
      outcome: "success",
    });
  }

  async decide(
    p: Principal,
    id: string,
    b: { approve: boolean; note?: string },
  ): Promise<{ status: "approved" | "rejected" }> {
    const r = await this.row(id);
    const dec = this.policy.canDecide(p, "HG-7", { proposedBy: r.proposed_by });
    if (!dec.allow)
      return this.deny(
        p,
        b.approve ? "rule.change.approve" : "rule.change.reject",
        id,
        dec.reason,
        !!dec.needsStepUp,
      );
    if (r.status !== "proposed")
      throw new DomainError(
        "wrong_state",
        "This change has already been decided",
        409,
      );
    const note = b.approve
      ? String(b.note ?? "")
          .trim()
          .slice(0, 2000)
      : reason(b.note, "Say why the change is rejected");

    if (!b.approve) {
      const u = await this.db.query(
        "UPDATE rule_changes SET status='rejected', decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$1 AND status='proposed'",
        [id, p.id, note],
      );
      if (!u.affectedRows)
        throw new DomainError(
          "wrong_state",
          "This change has already been decided",
          409,
        );
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "rule.change.reject",
        resourceType: "rule_change",
        resourceId: id,
        outcome: "success",
        detail: { rule: r.proposed.id },
      });
      return { status: "rejected" };
    }

    // Checked again here: a stored proposal may predate the scope check, or the decider may have less scope than the proposer.
    this.requireRuleScope(p, r.proposed.jurisdiction);
    if (r.proposed_digest && proposalDigest(r.proposed) !== r.proposed_digest)
      throw new DomainError(
        "proposal_altered",
        "The proposed rule no longer matches what was submitted for review. Reject it and propose again",
        409,
      );
    const all = await loadRuleRecords(this.db);
    if (this.isStaleAgainst(r, all))
      throw new DomainError(
        "stale",
        "The rule has changed since this was proposed. Withdraw it and propose again from the current version",
        409,
      );
    const rec: RuleRecord = {
      ...r.proposed,
      changedBy: r.proposed_by,
      changedAt: this.today(),
      reason: r.reason,
    };
    const problems = [
      ...this.problemsWith(rec, all),
      ...(rec.source.tier <= 1 ? governingProblems(rec.source.governing) : []),
    ];
    if (problems.length)
      throw new DomainError(
        "lint_failed",
        "The rule no longer passes its checks",
        422,
        { problems },
      );

    // One statement: the change is marked approved and the rule record written together, or neither happens.
    const u = await this.db.query(
      `WITH d AS (UPDATE rule_changes SET status='approved', decided_by=$2, decided_at=now(), decision_note=$3, proposed=$4::jsonb WHERE id=$1 AND status='proposed' RETURNING id)
       INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record)
       SELECT $5::text,$6::text,$7::text,$8::text,$9::text,$10::text,$11::int,$12::date,$13::date,$4::jsonb FROM d
       ON CONFLICT (rule_key) DO UPDATE SET program=EXCLUDED.program, kind=EXCLUDED.kind, status=EXCLUDED.status, tier=EXCLUDED.tier, effective_to=EXCLUDED.effective_to, record=EXCLUDED.record, updated_at=now()`,
      [
        id,
        p.id,
        note,
        JSON.stringify(rec),
        r.rule_key,
        rec.id,
        rec.jurisdiction,
        rec.program,
        rec.kind,
        rec.status,
        rec.source.tier,
        rec.effective.from,
        rec.effective.to ?? null,
      ],
    );
    if (!u.affectedRows)
      throw new DomainError(
        "wrong_state",
        "This change has already been decided",
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "rule.change.approve",
      resourceType: "rule_change",
      resourceId: id,
      outcome: "success",
      detail: {
        rule: rec.id,
        key: r.rule_key,
        kind: r.kind,
        proposedBy: r.proposed_by,
        fields: r.changes.map((c) => c.field),
        tier: rec.source.tier,
      },
    });
    await this.qc.reload(this.db);
    await this.onRuleChanged?.(rec.id, p.id);
    return { status: "approved" };
  }
}
