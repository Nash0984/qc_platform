// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Alert rules and delivery: defines time-based, event, corrective-action-plan and office error-rate fair-hearing, arbitration deadline and Regional Office records request rules, raises alerts to reviewers, supervisors and managers, and handles acknowledge, snooze, escalate, email and the daily summary email. Emails go through the deployment's one message sender with staff subject lines; household rules (consent, quiet hours, STOP) never apply to them. All actions are logged.
 * @module domain/alerts
 * @see DE-3; DE-3.2; DE-3.3; DE-3.4; X-18.2; X-18.3; X-19.2
 * @remarks
 * Data handled: alert text carries the case reference and reason only (no client name, number or benefit amount); staff email addresses are used to send; preferences and actions are stored and audited.
 * Access: `roleFunctions.qaLead` identifies who receives QA-lead alerts; `sample:manage` still controls QA actions. `alert:admin` defines rules; `alert:own` controls personal alerts; `alert:manager` marks escalation recipients; `ca:write` marks office error-rate recipients; `ai_governance:review` and `ai_governance:decide` identify AI-governance recipients; the HG-7 gate role receives policy manual alerts. evaluate/raise/raiseManual/sendDigests are called by the system.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { diffDays, toYmd, todayYmd } from "./deadlines.js";
import { resolveProvider } from "./notify/providers.js";
import { localMinutes, toMin } from "./notify/quiet.js";

/** How a person gets alert email: each alert as it happens, or "One summary a day". The database checks the same two values. */
export const ALERT_EMAIL_MODES = ["individual", "summary"] as const;
export type AlertEmailMode = (typeof ALERT_EMAIL_MODES)[number];

const Trigger = z.enum([
  "days_to_deadline",
  "days_in_stage",
  "item_missing",
  "federal_return",
  "returned_mail",
  "plan_due_soon",
  "plan_overdue",
  "office_case_error_rate",
  "office_dollar_error_rate",
  "manual_changed",
  "hearing_decision_due",
  "hearing_compliance_due",
  "qa_correction_due",
  "qa_flag_list",
  "training_refresher",
  "model_accuracy",
  "ai_governance_action",
  "dispute_arbitration_due",
  "regional_records_due",
]);
/** Who an alert goes to. `decider` is anyone who can decide a rule change (the directors); it is used for policy manual changes. For a corrective action plan, `owner` is the plan's owner and `supervisor` is the owner's supervisor; for an office, `supervisor` means the office's plan writers. */
const Recipient = z.enum([
  "reviewer",
  "owner",
  "supervisor",
  "manager",
  "decider",
  "qa_lead",
  "ai_governance_reviewer",
  "ai_governance_decider",
]);
const AI_GOVERNANCE_RECIPIENTS = new Set([
  "ai_governance_reviewer",
  "ai_governance_decider",
]);
/** Triggers that need a number from the State: days for a deadline or a due date, tenths of a percent for an error rate (60 means 6.0%). */
const NEEDS_THRESHOLD: readonly string[] = [
  "days_to_deadline",
  "days_in_stage",
  "plan_due_soon",
  "office_case_error_rate",
  "office_dollar_error_rate",
  "hearing_decision_due",
  "hearing_compliance_due",
  "qa_correction_due",
  "dispute_arbitration_due",
  "regional_records_due",
];
const isOfficeTrigger = (t: string) =>
  t === "office_case_error_rate" || t === "office_dollar_error_rate";
/** The parts of an alert rule that raising and mailing an alert read. */
interface RuleToRaise {
  id: string;
  name: string;
  recipients: string[];
  channels: string[];
}
interface Subject {
  id: string;
  ref: string;
  kind:
    | "case"
    | "plan"
    | "office"
    | "manual"
    | "hearing"
    | "qa_error"
    | "qa_list"
    | "training"
    | "model"
    | "ai_governance"
    | "dispute";
}
/** The office rates the system reads for the rate alerts. */
export interface OfficeRate {
  office: string;
  cases: number;
  errors: number;
  caseRate: number | null;
  dollarRate: number | null;
}
const Channel = z.enum(["in_app", "email"]);
export const RuleSchema = z
  .object({
    name: z.string().trim().min(3).max(100),
    trigger: Trigger,
    threshold: z.number().int().min(0).max(400).nullable(),
    recipients: z.array(Recipient).min(1),
    channels: z.array(Channel).min(1),
    cooldownHours: z.number().int().min(1).max(720).default(24),
    draftsPlan: z.boolean().default(false),
    escalateAfterHours: z
      .number()
      .int()
      .min(1)
      .max(720)
      .nullable()
      .default(null),
  })
  .strict()
  .refine(
    (r) => !NEEDS_THRESHOLD.includes(r.trigger) || r.threshold !== null,
    "This trigger needs a threshold",
  )
  .superRefine((rule, ctx) => {
    const governanceRecipients = rule.recipients.filter((recipient) =>
      AI_GOVERNANCE_RECIPIENTS.has(recipient),
    );
    if (
      rule.trigger === "ai_governance_action" &&
      governanceRecipients.length === 0
    )
      ctx.addIssue({
        code: "custom",
        path: ["recipients"],
        message:
          "AI governance alerts must go to an authorized reviewer or decision-maker",
      });
    if (
      rule.trigger !== "ai_governance_action" &&
      governanceRecipients.length > 0
    )
      ctx.addIssue({
        code: "custom",
        path: ["recipients"],
        message: "AI governance recipients require the AI governance trigger",
      });
  });

const SNOOZE_MAX_HOURS = 72;

export class AlertService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private officeRates: () => Promise<OfficeRate[]> = async () => [],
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
      resourceType: "alert",
      resourceId: undefined,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private log(
    p: { id: string; roles: string[] },
    action: string,
    id: string | undefined,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "alert",
      resourceId: id,
      outcome: "success",
      detail,
    });
  }
  private admin(p: Principal) {
    return p.kind === "human" && this.policy.has(p, "alert:admin");
  }

  async createRule(p: Principal, input: unknown): Promise<{ id: string }> {
    if (!this.admin(p))
      return this.deny(
        p,
        "alert.rule.create",
        "no permission to define alert rules",
      );
    const b = RuleSchema.parse(input);
    const id = randomUUID();
    try {
      await this.db.query(
        "INSERT INTO alert_rules (id,agency_id,name,trigger,threshold,recipients,channels,cooldown_hours,escalate_after_hours,drafts_plan,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
        [
          id,
          this.cfg.agencyId,
          b.name,
          b.trigger,
          b.threshold,
          b.recipients,
          b.channels,
          b.cooldownHours,
          b.escalateAfterHours,
          b.draftsPlan && isOfficeTrigger(b.trigger),
          p.id,
        ],
      );
    } catch {
      throw new DomainError(
        "duplicate",
        "A rule with this name already exists",
        409,
      );
    }
    await this.log(p, "alert.rule.create", id, {
      name: b.name,
      trigger: b.trigger,
      threshold: b.threshold,
    });
    return { id };
  }

  async setRule(
    p: Principal,
    id: string,
    b: {
      enabled?: boolean;
      threshold?: number | null;
      escalateAfterHours?: number | null;
      draftsPlan?: boolean;
    },
  ): Promise<void> {
    if (!this.admin(p))
      return this.deny(
        p,
        "alert.rule.update",
        "no permission to define alert rules",
      );
    const r = await one<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "ai_governance_action"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number | null;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(this.db, "SELECT * FROM alert_rules WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!r) throw new DomainError("not_found", "Rule not found", 404);
    const threshold = b.threshold === undefined ? r.threshold : b.threshold;
    const enabled = b.enabled ?? r.enabled;
    if (enabled && threshold === null && NEEDS_THRESHOLD.includes(r.trigger))
      throw new DomainError(
        "threshold_required",
        "Set a threshold with the state before switching this rule on",
        409,
      );
    await this.db.query(
      "UPDATE alert_rules SET enabled=$2, threshold=$3, escalate_after_hours=$4, drafts_plan=$5 WHERE id=$1",
      [
        id,
        enabled,
        threshold,
        b.escalateAfterHours === undefined
          ? r.escalate_after_hours
          : b.escalateAfterHours,
        (b.draftsPlan ?? r.drafts_plan) && isOfficeTrigger(r.trigger),
      ],
    );
    await this.log(p, "alert.rule.update", id, {
      enabled,
      threshold,
      draftsPlan: b.draftsPlan,
    });
  }

  listRules(p: Principal) {
    if (!this.admin(p) && !this.policy.has(p, "alert:own"))
      return this.deny(
        p,
        "alert.rule.list",
        "no permission to view alert rules",
      );
    return q(
      this.db,
      'SELECT id,name,trigger,threshold,recipients,channels,cooldown_hours AS "cooldownHours",escalate_after_hours AS "escalateAfterHours",drafts_plan AS "draftsPlan",enabled,is_default AS "isDefault" FROM alert_rules WHERE agency_id=$1 ORDER BY trigger, threshold NULLS LAST, name',
      [this.cfg.agencyId],
    );
  }

  /** Who receives this alert. A role with no person behind it is skipped, never guessed. */
  private async recipientIds(
    role: string,
    c: { reviewer_id: string | null; office?: string | null },
  ): Promise<string[]> {
    if (role === "reviewer" || role === "owner")
      return c.reviewer_id ? [c.reviewer_id] : [];
    if (role === "supervisor" && c.office !== undefined)
      return this.officeIdsWith("ca:write", c.office);
    if (role === "supervisor") {
      if (!c.reviewer_id) return [];
      const u = await one<{ supervisor_id: string | null }>(
        this.db,
        "SELECT supervisor_id FROM users WHERE id=$1 AND agency_id=$2",
        [c.reviewer_id, this.cfg.agencyId],
      );
      return u?.supervisor_id ? [u.supervisor_id] : [];
    }
    if (role === "qa_lead")
      return this.idsInRoles(this.cfg.roleFunctions.qaLead);
    if (role === "ai_governance_reviewer")
      return this.governanceIdsWith("ai_governance:review");
    if (role === "ai_governance_decider")
      return this.governanceIdsWith("ai_governance:decide");
    if (role === "decider")
      return this.idsInRole(this.policy.gate("HG-7").requiredRole);
    return this.idsWith("alert:manager");
  }
  /** Only active human users in agency-configured governance roles with alert inbox access can receive these alerts. */
  private async governanceIdsWith(permission: string): Promise<string[]> {
    const roleIds = Object.entries(this.cfg.roles)
      .filter(
        ([, role]) =>
          role.kind === "human" &&
          role.permissions.includes(permission) &&
          role.permissions.includes("alert:own"),
      )
      .map(([id]) => id);
    if (!roleIds.length) return [];
    const rows = await q<{ id: string }>(
      this.db,
      "SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.agency_id=$1 AND u.kind='human' AND u.status='active' AND ur.role_id = ANY($2)",
      [this.cfg.agencyId, roleIds],
    );
    return rows.map((row) => row.id);
  }
  private async governanceRecipientIds(): Promise<string[]> {
    return [
      ...new Set([
        ...(await this.governanceIdsWith("ai_governance:review")),
        ...(await this.governanceIdsWith("ai_governance:decide")),
      ]),
    ];
  }
  private async idsWith(permission: string): Promise<string[]> {
    const roleIds = Object.entries(this.cfg.roles)
      .filter(([, r]) => r.permissions.includes(permission))
      .map(([id]) => id);
    if (!roleIds.length) return [];
    const rows = await q<{ id: string }>(
      this.db,
      "SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.agency_id=$1 AND u.status='active' AND ur.role_id = ANY($2)",
      [this.cfg.agencyId, roleIds],
    );
    return rows.map((r) => r.id);
  }
  /** Active staff who hold one role. */
  private async idsInRole(role: string): Promise<string[]> {
    return this.idsInRoles([role]);
  }
  /** Active staff who hold any of the agency's roles for one job. */
  private async idsInRoles(roles: readonly string[]): Promise<string[]> {
    if (!roles.length) return [];
    const rows = await q<{ id: string }>(
      this.db,
      "SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.agency_id=$1 AND u.status='active' AND ur.role_id = ANY($2)",
      [this.cfg.agencyId, roles],
    );
    return rows.map((r) => r.id);
  }
  /** Active staff in one office whose role carries the permission. With no office on record, nobody is picked. */
  private async officeIdsWith(
    permission: string,
    office: string | null,
  ): Promise<string[]> {
    if (!office) return [];
    const ids = await this.idsWith(permission);
    if (!ids.length) return [];
    const rows = await q<{ id: string }>(
      this.db,
      "SELECT id FROM users WHERE agency_id=$1 AND id = ANY($2) AND office=$3",
      [this.cfg.agencyId, ids, office],
    );
    return rows.map((r) => r.id);
  }

  private async open(
    rule: RuleToRaise,
    c: {
      id: string;
      review_no: string;
      reviewer_id: string | null;
      office?: string | null;
    },
    text: string,
  ): Promise<number> {
    return this.openFor(
      rule,
      { id: c.id, ref: c.review_no, kind: "case" },
      c,
      text,
    );
  }
  /** Raises one alert per person the rule names, for a case, a plan or an office. The unique live-alert index stops repeats. */
  private async openFor(
    rule: RuleToRaise,
    subject: Subject,
    who: { reviewer_id: string | null; office?: string | null },
    text: string,
  ): Promise<number> {
    let created = 0;
    const allRecipients = new Set<string>();
    const recipients =
      subject.kind === "ai_governance"
        ? rule.recipients.filter((recipient) =>
            AI_GOVERNANCE_RECIPIENTS.has(recipient),
          )
        : rule.recipients;
    for (const role of recipients) {
      for (const uid of await this.recipientIds(role, who)) {
        allRecipients.add(uid);
      }
    }

    if (allRecipients.size === 0) return 0;

    const uids = Array.from(allRecipients);
    const r = await this.db.query<{ recipient_id: string }>(
      "INSERT INTO alerts (id,agency_id,rule_id,case_id,case_ref,subject_kind,recipient_id,message,status) SELECT gen_random_uuid(), $1, $2, $3, $4, $5, u, $6, 'open' FROM unnest($7::text[]) AS u ON CONFLICT DO NOTHING RETURNING recipient_id",
      [
        this.cfg.agencyId,
        rule.id,
        subject.id,
        subject.ref,
        subject.kind,
        text,
        uids,
      ],
    );

    created += r.rows.length;
    if (rule.channels.includes("email")) {
      for (const row of r.rows) {
        await this.emailIndividual(row.recipient_id, text, rule);
      }
    }
    return created;
  }

  /** Emails carry the case reference and the reason only: no client name, number or benefit amount (DE-3.3). */
  private async emailIndividual(
    userId: string,
    text: string,
    rule: { name: string },
  ): Promise<void> {
    const pref = await one<{
      agency_id: string;
      user_id: string;
      mode: AlertEmailMode;
      email_enabled: boolean;
    }>(
      this.db,
      "SELECT * FROM alert_preferences WHERE agency_id=$1 AND user_id=$2",
      [this.cfg.agencyId, userId],
    );
    if (pref && (pref.mode === "summary" || !pref.email_enabled)) return;
    await this.sendEmail(
      userId,
      "individual",
      `New alert: ${rule.name}`,
      `[${rule.name}] ${text}`,
    );
  }
  private async sendEmail(
    userId: string,
    kind: AlertEmailMode,
    subject: string,
    body: string,
  ): Promise<"sent" | "failed" | "skipped"> {
    const u = await one<{ email: string }>(
      this.db,
      "SELECT email FROM users WHERE id=$1 AND agency_id=$2 AND status='active'",
      [userId, this.cfg.agencyId],
    );
    if (!u) return "skipped";
    let status: "sent" | "failed" = "sent";
    try {
      await resolveProvider(this.cfg.messageProvider).send({
        to: u.email,
        subject,
        body,
        language: "en",
        channel: "email",
      });
    } catch {
      status = "failed";
    }
    await this.db.query(
      "INSERT INTO alert_emails (id,agency_id,user_id,kind,body,status) VALUES ($1,$2,$3,$4,$5,$6)",
      [randomUUID(), this.cfg.agencyId, userId, kind, body, status],
    );
    return status;
  }

  /** Run all time-based rules. Safe to run often: the unique live-alert index stops repeats. */
  async evaluate(
    now = new Date(),
  ): Promise<{ created: number; resolved: number; woken: number }> {
    const today = todayYmd(this.cfg.accountManagement.workHours.timeZone, now);
    let created = 0;
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger IN ('days_to_deadline','days_in_stage') AND threshold IS NOT NULL",
      [this.cfg.agencyId],
    );
    const cases = await q<{
      id: string;
      review_no: string;
      due_date: Date;
      stage: number;
      reviewer_id: string | null;
      stage_entered_at: Date;
    }>(
      this.db,
      "SELECT id,review_no,due_date,stage,reviewer_id,stage_entered_at FROM cases WHERE agency_id=$1 AND transmitted_at IS NULL",
      [this.cfg.agencyId],
    );
    for (const rule of rules)
      for (const c of cases) {
        if (rule.trigger === "days_to_deadline") {
          const left = diffDays(toYmd(new Date(c.due_date)), today);
          if (left <= rule.threshold)
            created += await this.open(
              rule,
              c,
              left < 0
                ? `Case ${c.review_no} is ${-left} day(s) past its deadline.`
                : `Case ${c.review_no} is due in ${left} day(s).`,
            );
        } else {
          const inStage = diffDays(
            today,
            todayYmd(
              this.cfg.accountManagement.workHours.timeZone,
              new Date(c.stage_entered_at),
            ),
          );
          if (inStage >= rule.threshold)
            created += await this.open(
              rule,
              c,
              `Case ${c.review_no} has been in its current stage for ${inStage} day(s).`,
            );
        }
      }
    created += await this.evaluatePlans(today);
    created += await this.evaluateHearings(today);
    created += await this.evaluateDisputes(today);
    created += await this.evaluateRegionalRecords(today);
    created += await this.evaluateQaCorrections(today);
    created += await this.evaluateOffices();
    created += await this.evaluateAiGovernance();
    // Close alerts for cases that have been transmitted: the reason no longer applies.
    const done = await this.db.query(
      "UPDATE alerts a SET status='resolved', resolved_at=now() FROM cases c WHERE a.case_id=c.id AND a.agency_id=$1 AND a.resolved_at IS NULL AND c.transmitted_at IS NOT NULL RETURNING a.id",
      [this.cfg.agencyId],
    );
    const woke = await this.db.query(
      "UPDATE alerts SET status='open', snoozed_until=NULL WHERE agency_id=$1 AND status='snoozed' AND snoozed_until <= $2 RETURNING id",
      [this.cfg.agencyId, now.toISOString()],
    );
    created += await this.escalateOverdue(now);
    return { created, resolved: done.rows.length, woken: woke.rows.length };
  }

  /** Notify authorized governance reviewers about open feedback, incidents, and due-date reminders. */
  async evaluateAiGovernance(): Promise<number> {
    const rules = await q<RuleToRaise>(
      this.db,
      "SELECT id,name,recipients,channels FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger='ai_governance_action'",
      [this.cfg.agencyId],
    );
    const events = await q<{
      id: string;
      name: string;
      event_type: string;
    }>(
      this.db,
      `SELECT e.id,v.name,e.event_type
       FROM ai_governance_events e
       JOIN LATERAL (
         SELECT name FROM ai_governance_use_case_versions
         WHERE agency_id=e.agency_id AND use_case_id=e.use_case_id
         ORDER BY version DESC LIMIT 1
       ) v ON true
       LEFT JOIN LATERAL (
         SELECT status FROM ai_governance_event_updates
         WHERE agency_id=e.agency_id AND event_id=e.id
         ORDER BY created_at DESC LIMIT 1
       ) latest_update ON true
       WHERE e.agency_id=$1
         AND COALESCE(latest_update.status,'open') <> 'resolved'`,
      [this.cfg.agencyId],
    );
    const eventLabel: Record<string, string> = {
      staff_feedback: "staff feedback",
      incident: "an incident",
      adverse_impact: "an adverse impact report",
      review_due: "a use-case review",
      monitoring_due: "scheduled monitoring",
    };
    let created = 0;
    for (const rule of rules)
      for (const event of events)
        created += await this.openFor(
          rule,
          { id: event.id, ref: event.name, kind: "ai_governance" },
          { reviewer_id: null },
          `AI governance ${eventLabel[event.event_type] ?? "action"} needs attention for ${event.name}.`,
        );
    await this.db.query(
      `UPDATE alerts a SET status='resolved',resolved_at=now()
       FROM alert_rules r
       WHERE a.agency_id=$1 AND a.rule_id=r.id
         AND r.trigger='ai_governance_action'
         AND a.subject_kind='ai_governance' AND a.resolved_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM ai_governance_events e
           LEFT JOIN LATERAL (
             SELECT status FROM ai_governance_event_updates
             WHERE agency_id=e.agency_id AND event_id=e.id
             ORDER BY created_at DESC LIMIT 1
           ) latest_update ON true
           WHERE e.agency_id=a.agency_id AND e.id=a.case_id
             AND COALESCE(latest_update.status,'open') <> 'resolved'
         )`,
      [this.cfg.agencyId],
    );
    return created;
  }

  /** X-18.2: a plan due within the rule's days, or past its date, alerts its owner, the owner's supervisor and managers as the rule names. Closed and withdrawn plans never alert. */
  private async evaluatePlans(today: string): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number | null;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger IN ('plan_due_soon','plan_overdue')",
      [this.cfg.agencyId],
    );
    if (!rules.length) return 0;
    const plans = await q<{
      id: string;
      title: string;
      office: string | null;
      owner_user_id: string | null;
      due: string;
    }>(
      this.db,
      "SELECT id,title,office,owner_user_id,due::text AS due FROM corrective_actions WHERE agency_id=$1 AND due IS NOT NULL AND status NOT IN ('closed','withdrawn')",
      [this.cfg.agencyId],
    );
    let n = 0;
    for (const rule of rules)
      for (const pl of plans) {
        const left = diffDays(pl.due, today);
        const subject: Subject = { id: pl.id, ref: pl.title, kind: "plan" };
        const who = { reviewer_id: pl.owner_user_id ?? null };
        if (rule.trigger === "plan_overdue" && left < 0)
          n += await this.openFor(
            rule,
            subject,
            who,
            `Corrective action plan "${pl.title}" is ${-left} day(s) past its due date.`,
          );
        if (
          rule.trigger === "plan_due_soon" &&
          rule.threshold !== null &&
          left >= 0 &&
          left <= rule.threshold
        )
          n += await this.openFor(
            rule,
            subject,
            who,
            `Corrective action plan "${pl.title}" is due in ${left} day(s).`,
          );
      }
    await this.db.query(
      "UPDATE alerts a SET status='resolved', resolved_at=now() FROM corrective_actions c WHERE a.subject_kind='plan' AND a.case_id=c.id AND a.agency_id=$1 AND a.resolved_at IS NULL AND c.status IN ('closed','withdrawn')",
      [this.cfg.agencyId],
    );
    return n;
  }

  /** X-2.4: a QA correction due within the rule's days, or past its date, alerts the worker, the supervisor and managers as the rule names. A corrected error stops its alert. */
  private async evaluateQaCorrections(today: string): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND threshold IS NOT NULL AND trigger='qa_correction_due'",
      [this.cfg.agencyId],
    );
    let n = 0;
    if (rules.length) {
      const errs = await q<{
        id: string;
        due: string;
        worker_user_id: string | null;
        supervisor_id: string | null;
        case_ref: string;
      }>(
        this.db,
        "SELECT e.id, e.due::text AS due, e.worker_user_id, e.supervisor_id, r.case_ref FROM qa_errors e JOIN qa_reviews r ON r.id=e.review_id WHERE e.agency_id=$1 AND e.status='open'",
        [this.cfg.agencyId],
      );
      for (const rule of rules)
        for (const e of errs) {
          const left = diffDays(e.due, today);
          if (left > rule.threshold) continue;
          const text =
            left < 0
              ? `A QA correction is ${-left} day(s) past its due date.`
              : `A QA correction is due in ${left} day(s).`;
          n += await this.openFor(
            rule,
            { id: e.id, ref: "QA correction", kind: "qa_error" },
            { reviewer_id: e.worker_user_id ?? e.supervisor_id ?? null },
            text,
          );
        }
    }
    await this.db.query(
      "UPDATE alerts a SET status='resolved', resolved_at=now() FROM qa_errors e WHERE a.subject_kind='qa_error' AND a.case_id=e.id AND a.agency_id=$1 AND a.resolved_at IS NULL AND e.status='corrected'",
      [this.cfg.agencyId],
    );
    return n;
  }

  /** X-2.6: tell the QA leads a day's flagged list is ready. Run by the system when the list is made. */
  async announceFlagList(
    listId: string,
    listDate: string,
    count: number,
  ): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number | null;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger='qa_flag_list'",
      [this.cfg.agencyId],
    );
    let n = 0;
    for (const rule of rules)
      n += await this.openFor(
        rule,
        { id: listId, ref: listDate, kind: "qa_list" },
        { reviewer_id: null },
        `The flagged-case list for ${listDate} is ready: ${count} case(s).`,
      );
    return n;
  }

  /** A fair hearing decision, or the carrying out of an order after a reversal or remand, that is due within the rule's days or already late alerts the case's reviewer, supervisor and managers as the rule names.
   *  A decided or withdrawn hearing stops its decision alert; a recorded compliance date stops the compliance alert. The dates come from the hearing record, which takes them from the State's notice clocks. */
  private async evaluateHearings(today: string): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND threshold IS NOT NULL AND trigger IN ('hearing_decision_due','hearing_compliance_due')",
      [this.cfg.agencyId],
    );
    let n = 0;
    if (rules.length) {
      const rows = await q<{
        id: string;
        status:
          | "requested"
          | "scheduled"
          | "held"
          | "decision_review"
          | "decided"
          | "withdrawn";
        final_due: string;
        comp_due: string | null;
        complied_on: Date | null;
        review_no: string;
        reviewer_id: string | null;
        office: string;
      }>(
        this.db,
        "SELECT h.id, h.status, h.final_action_due::text AS final_due, h.compliance_due::text AS comp_due, h.complied_on, c.review_no, c.reviewer_id, c.office FROM hearings h JOIN cases c ON c.id=h.case_id WHERE h.agency_id=$1 AND h.status<>'withdrawn'",
        [this.cfg.agencyId],
      );
      for (const rule of rules)
        for (const h of rows) {
          const subject: Subject = {
            id: h.id,
            ref: `Hearing, case ${h.review_no}`,
            kind: "hearing",
          };
          const who = { reviewer_id: h.reviewer_id ?? null, office: h.office };
          const due =
            rule.trigger === "hearing_decision_due"
              ? h.status === "decided"
                ? null
                : h.final_due
              : h.comp_due && !h.complied_on
                ? h.comp_due
                : null;
          if (!due) continue;
          const left = diffDays(due, today);
          if (left > rule.threshold) continue;
          const what =
            rule.trigger === "hearing_decision_due"
              ? "The hearing decision"
              : "The hearing order must be carried out";
          n += await this.openFor(
            rule,
            subject,
            who,
            left < 0
              ? `${what} for case ${h.review_no} is ${-left} day(s) late.`
              : `${what} for case ${h.review_no} is due in ${left} day(s).`,
          );
        }
    }
    await this.db.query(
      `UPDATE alerts a SET status='resolved', resolved_at=now() FROM alert_rules r, hearings h WHERE a.rule_id=r.id AND a.subject_kind='hearing' AND a.case_id=h.id::text AND a.agency_id=$1 AND a.resolved_at IS NULL
      AND ((r.trigger='hearing_decision_due' AND h.status IN ('decided','withdrawn')) OR (r.trigger='hearing_compliance_due' AND (h.complied_on IS NOT NULL OR h.status='withdrawn')))`,
      [this.cfg.agencyId],
    );
    return n;
  }

  /** The State QC director (the role HG-7 requires) is told before a dispute's arbitration request is due. The rule's threshold is the days before the last day. A dispute whose request is in, decided or closed stops alerting. */
  private async evaluateDisputes(today: string): Promise<number> {
    const rules = await q<RuleToRaise & { threshold: number }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND threshold IS NOT NULL AND trigger='dispute_arbitration_due'",
      [this.cfg.agencyId],
    );
    let n = 0;
    if (rules.length) {
      const rows = await q<{
        id: string;
        last_day: string;
        review_no: string;
        reviewer_id: string | null;
        office: string;
      }>(
        this.db,
        "SELECT d.id, d.last_day::text AS last_day, c.review_no, c.reviewer_id, c.office FROM disputes d JOIN cases c ON c.id=d.case_id WHERE d.agency_id=$1 AND d.status='Informal resolution' AND d.window_open",
        [this.cfg.agencyId],
      );
      for (const rule of rules)
        for (const d of rows) {
          const left = diffDays(d.last_day, today);
          if (left > rule.threshold) continue;
          n += await this.openFor(
            rule,
            {
              id: d.id,
              ref: `case ${d.review_no}`,
              kind: "dispute",
            },
            { reviewer_id: d.reviewer_id, office: d.office },
            left < 0
              ? `The last day to request arbitration for case ${d.review_no} was ${-left} day(s) ago.`
              : `The last day to request arbitration for case ${d.review_no} is in ${left} day(s).`,
          );
        }
    }
    await this.db.query(
      "UPDATE alerts a SET status='resolved', resolved_at=now() FROM alert_rules r, disputes d WHERE a.rule_id=r.id AND r.trigger='dispute_arbitration_due' AND a.subject_kind='dispute' AND a.case_id=d.id AND a.agency_id=$1 AND a.resolved_at IS NULL AND d.status<>'Informal resolution'",
      [this.cfg.agencyId],
    );
    return n;
  }

  /** The case reviewer (or the people the rule names) is told when a Regional Office request for case records is near its due date or late. The rule's threshold is the days before the due date. One alert covers a case: it names the soonest open request and how many are open. It resolves when the case has no open request. */
  private async evaluateRegionalRecords(today: string): Promise<number> {
    const rules = await q<RuleToRaise & { threshold: number }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND threshold IS NOT NULL AND trigger='regional_records_due'",
      [this.cfg.agencyId],
    );
    let n = 0;
    if (rules.length) {
      const rows = await q<{
        id: string;
        review_no: string;
        reviewer_id: string | null;
        office: string;
        due: string;
        open: number;
      }>(
        this.db,
        "SELECT c.id, c.review_no, c.reviewer_id, c.office, to_char(min(r.due_date),'YYYY-MM-DD') AS due, count(*)::int AS open FROM regional_record_requests r JOIN cases c ON c.id=r.case_id WHERE r.agency_id=$1 AND r.supplied_date IS NULL GROUP BY c.id, c.review_no, c.reviewer_id, c.office",
        [this.cfg.agencyId],
      );
      for (const rule of rules)
        for (const c of rows) {
          const left = diffDays(c.due, today);
          if (left > rule.threshold) continue;
          const what =
            c.open > 1
              ? `${c.open} Regional Office requests for case records on case ${c.review_no} are open. The first`
              : `The Regional Office request for case records on case ${c.review_no}`;
          n += await this.open(
            rule,
            c,
            left < 0
              ? `${what} was due ${-left} day(s) ago.`
              : `${what} is due in ${left} day(s).`,
          );
        }
    }
    await this.db.query(
      "UPDATE alerts a SET status='resolved', resolved_at=now() FROM alert_rules r WHERE a.rule_id=r.id AND r.trigger='regional_records_due' AND a.subject_kind='case' AND a.agency_id=$1 AND a.resolved_at IS NULL AND NOT EXISTS (SELECT 1 FROM regional_record_requests q WHERE q.agency_id=a.agency_id AND q.case_id=a.case_id AND q.supplied_date IS NULL)",
      [this.cfg.agencyId],
    );
    return n;
  }

  /** Draws up a draft corrective action plan for an office that is over a line, unless it already has a live plan for that rule.
   *  The draft has no owner and no due date: the State's people set those, and the plan is theirs to submit. */
  private async draftPlan(
    rule: { name: string; threshold: number },
    office: string,
    kind: string,
    rate: number,
    cases: number,
  ): Promise<void> {
    const title = `${office}: ${kind} error rate over ${(rule.threshold / 10).toFixed(1)}%`;
    const have = await one<{ id: string }>(
      this.db,
      "SELECT id FROM corrective_actions WHERE agency_id=$1 AND office=$2 AND title=$3 AND status NOT IN ('closed','withdrawn')",
      [this.cfg.agencyId, office, title],
    );
    if (have) return;
    const id = randomUUID();
    await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO corrective_actions (id,agency_id,office,title,description,created_by) VALUES ($1,$2,$3,$4,$5,NULL)",
        [
          id,
          this.cfg.agencyId,
          office,
          title,
          `Started by the system: the ${kind} error rate is ${(rate * 100).toFixed(1)}% over ${cases} sampled case(s). Set an owner and a due date, then submit.`,
        ],
      );
      await tx.query(
        "INSERT INTO corrective_action_events (agency_id,action_id,from_status,to_status,note,by_user) VALUES ($1,$2,NULL,$3,$4,$5)",
        [this.cfg.agencyId, id, "draft", `rule: ${rule.name}`, "system"],
      );
    });
    await this.audit.append({
      actorId: "system",
      actorRoles: ["service"],
      action: "ca.auto_draft",
      resourceType: "corrective_action",
      resourceId: id,
      outcome: "success",
      detail: { office, rule: rule.name },
    });
  }

  /** X-18.3: an office whose error rate over transmitted sampled cases passes a rule's line is flagged to the people the rule names.
   *  The rate is the same one the analytics report gives. The line is in tenths of a percent (60 means 6.0%). A rate over no cases is never flagged. */
  private async evaluateOffices(): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND threshold IS NOT NULL AND trigger IN ('office_case_error_rate','office_dollar_error_rate')",
      [this.cfg.agencyId],
    );
    if (!rules.length) return 0;
    const offices = await this.officeRates();
    let n = 0;
    for (const rule of rules) {
      const kind =
        rule.trigger === "office_case_error_rate" ? "case" : "dollar";
      const over = new Set<string>();
      for (const o of offices) {
        const rate = kind === "case" ? o.caseRate : o.dollarRate;
        if (rate === null || rate * 1000 <= rule.threshold) continue;
        over.add(o.office);
        if (rule.drafts_plan)
          await this.draftPlan(rule, o.office, kind, rate, o.cases);
        n += await this.openFor(
          rule,
          { id: `office:${o.office}`, ref: o.office, kind: "office" },
          { reviewer_id: null, office: o.office },
          `Office ${o.office}: ${kind === "case" ? "case" : "dollar"} error rate is ${(rate * 100).toFixed(1)}% over ${o.cases} sampled case(s), above the ${(rule.threshold / 10).toFixed(1)}% line.`,
        );
      }
      // An office back under the line no longer needs the alert.
      const open = await q<{ case_id: string }>(
        this.db,
        "SELECT DISTINCT case_id FROM alerts WHERE agency_id=$1 AND rule_id=$2 AND subject_kind='office' AND resolved_at IS NULL",
        [this.cfg.agencyId, rule.id],
      );
      for (const a of open)
        if (!over.has(String(a.case_id).slice(7)))
          await this.db.query(
            "UPDATE alerts SET status='resolved', resolved_at=now() WHERE agency_id=$1 AND rule_id=$2 AND case_id=$3 AND resolved_at IS NULL",
            [this.cfg.agencyId, rule.id, a.case_id],
          );
    }
    return n;
  }

  /** Event triggers (a required item missing, a federal return, returned mail) are raised by the code that sees the event. */
  async raise(
    trigger: "item_missing" | "federal_return" | "returned_mail",
    caseId: string,
    detail: string,
  ): Promise<number> {
    const c = await one<{
      id: string;
      review_no: string;
      reviewer_id: string | null;
    }>(
      this.db,
      "SELECT id,review_no,reviewer_id FROM cases WHERE id=$1 AND agency_id=$2",
      [caseId, this.cfg.agencyId],
    );
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "ai_governance_action"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number | null;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger=$2",
      [this.cfg.agencyId, trigger],
    );
    let n = 0;
    for (const r of rules)
      n += await this.open(r, c, `Case ${c.review_no}: ${detail}`);
    return n;
  }

  /** A new manual edition or policy document needs review: one alert per director. The text carries names of documents and counts only, no personal data. */
  async raiseManual(
    subjectId: string,
    ref: string,
    detail: string,
  ): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number | null;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger='manual_changed'",
      [this.cfg.agencyId],
    );
    let n = 0;
    for (const r of rules)
      n += await this.openFor(
        r,
        { id: subjectId, ref, kind: "manual" },
        { reviewer_id: null },
        `${ref}: ${detail}`,
      );
    return n;
  }

  /** X-17.5: a training certificate is near its expiry date or past it. One alert per person the rule names. The text names the module and the date, nothing else. */
  async raiseTraining(
    certId: string,
    ref: string,
    userId: string,
    detail: string,
  ): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number | null;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger='training_refresher'",
      [this.cfg.agencyId],
    );
    let n = 0;
    for (const r of rules)
      n += await this.openFor(
        r,
        { id: certId, ref, kind: "training" },
        { reviewer_id: userId },
        `${ref}: ${detail}`,
      );
    return n;
  }
  /** X-16.2: the extra check list is doing worse on real cases than its evidence said. One alert per QA lead; the text carries the level, the month and the rates only. */
  async raiseModel(
    subjectId: string,
    ref: string,
    detail: string,
  ): Promise<number> {
    const rules = await q<{
      id: string;
      agency_id: string;
      name: string;
      trigger:
        | "days_to_deadline"
        | "days_in_stage"
        | "item_missing"
        | "federal_return"
        | "returned_mail"
        | "plan_due_soon"
        | "plan_overdue"
        | "office_case_error_rate"
        | "office_dollar_error_rate"
        | "manual_changed"
        | "hearing_decision_due"
        | "hearing_compliance_due"
        | "qa_correction_due"
        | "qa_flag_list"
        | "training_refresher"
        | "model_accuracy"
        | "dispute_arbitration_due"
        | "regional_records_due";
      threshold: number | null;
      recipients: string[];
      channels: string[];
      cooldown_hours: number;
      escalate_after_hours: number | null;
      drafts_plan: boolean;
      enabled: boolean;
      is_default: boolean;
      created_by: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM alert_rules WHERE agency_id=$1 AND enabled AND trigger='model_accuracy'",
      [this.cfg.agencyId],
    );
    let n = 0;
    for (const r of rules)
      n += await this.openFor(
        r,
        { id: subjectId, ref, kind: "model" },
        { reviewer_id: null },
        `${ref}: ${detail}`,
      );
    return n;
  }
  /** A newer certificate replaces an older one, so the older one's reminder no longer applies. */
  async resolveTraining(certIds: string[]): Promise<void> {
    if (!certIds.length) return;
    await this.db.query(
      "UPDATE alerts SET status='resolved', resolved_at=now() WHERE agency_id=$1 AND subject_kind='training' AND resolved_at IS NULL AND case_id = ANY($2::text[])",
      [this.cfg.agencyId, certIds],
    );
  }

  /** An alert nobody has acknowledged within the rule's time goes to the manager, once. */
  private async escalateOverdue(now: Date): Promise<number> {
    const rows = await q<{
      id: string;
      agency_id: string;
      rule_id: string;
      case_id: string;
      case_ref: string;
      subject_kind:
        | "case"
        | "plan"
        | "office"
        | "manual"
        | "hearing"
        | "qa_error"
        | "qa_list"
        | "training"
        | "model"
        | "ai_governance"
        | "dispute";
      recipient_id: string;
      message: string;
      status: "open" | "acknowledged" | "snoozed" | "escalated" | "resolved";
      snoozed_until: Date | null;
      escalated_to: string | null;
      created_at: Date;
      resolved_at: Date | null;
      eh: number;
      rname: string;
    }>(
      this.db,
      `SELECT a.*, r.escalate_after_hours AS eh, r.name AS rname FROM alerts a JOIN alert_rules r ON r.id=a.rule_id
      WHERE a.agency_id=$1 AND a.status='open' AND a.resolved_at IS NULL AND r.escalate_after_hours IS NOT NULL AND a.created_at + (r.escalate_after_hours || ' hours')::interval <= $2`,
      [this.cfg.agencyId, now.toISOString()],
    );
    let n = 0;
    for (const a of rows) {
      const mgrs = (
        a.subject_kind === "ai_governance"
          ? await this.governanceRecipientIds()
          : await this.recipientIds("manager", { reviewer_id: null })
      ).filter((m) => m !== a.recipient_id);
      if (a.subject_kind === "ai_governance" && !mgrs.length) continue;
      await this.db.query(
        "UPDATE alerts SET status='escalated', escalated_to=$2 WHERE id=$1",
        [a.id, mgrs[0] ?? null],
      );
      await this.db.query(
        "INSERT INTO alert_actions (id,agency_id,alert_id,action,actor_id,note) VALUES ($1,$2,$3,$4,$5,$6)",
        [
          randomUUID(),
          this.cfg.agencyId,
          a.id,
          "escalate",
          "system",
          `no response within ${a.eh}h`,
        ],
      );
      for (const m of mgrs) {
        const r = await this.db.query(
          "INSERT INTO alerts (id,agency_id,rule_id,case_id,case_ref,subject_kind,recipient_id,message,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'open') ON CONFLICT DO NOTHING RETURNING id",
          [
            randomUUID(),
            this.cfg.agencyId,
            a.rule_id,
            a.case_id,
            a.case_ref,
            a.subject_kind,
            m,
            `Escalated: ${a.message}`,
          ],
        );
        n += r.rows.length;
        if (r.rows.length)
          await this.sendEmail(
            m,
            "individual",
            "Escalated alert",
            `[Escalated] ${a.message}`,
          );
      }
      await this.audit.append({
        actorId: "system",
        actorRoles: ["service"],
        action: "alert.escalate",
        resourceType: "alert",
        resourceId: a.id,
        outcome: "success",
        detail: { to: mgrs },
      });
    }
    return n;
  }

  async inbox(p: Principal) {
    if (p.kind !== "human" || !this.policy.has(p, "alert:own"))
      return this.deny(p, "alert.inbox", "no permission to view alerts");
    return q(
      this.db,
      'SELECT id, case_ref AS "caseRef", subject_kind AS "subjectKind", message, status, snoozed_until AS "snoozedUntil", created_at AS "createdAt" FROM alerts WHERE agency_id=$1 AND recipient_id=$2 AND resolved_at IS NULL ORDER BY created_at DESC LIMIT 200',
      [this.cfg.agencyId, p.id],
    );
  }

  private async mine(p: Principal, id: string) {
    if (p.kind !== "human" || !this.policy.has(p, "alert:own"))
      return this.deny(p, "alert.act", "no permission to act on alerts");
    const a = await one<{
      id: string;
      agency_id: string;
      rule_id: string;
      case_id: string;
      case_ref: string;
      subject_kind:
        | "case"
        | "plan"
        | "office"
        | "manual"
        | "hearing"
        | "qa_error"
        | "qa_list"
        | "training"
        | "model"
        | "ai_governance"
        | "dispute";
      recipient_id: string;
      message: string;
      status: "open" | "acknowledged" | "snoozed" | "escalated" | "resolved";
      snoozed_until: Date | null;
      escalated_to: string | null;
      created_at: Date;
      resolved_at: Date | null;
    }>(
      this.db,
      "SELECT * FROM alerts WHERE id=$1 AND agency_id=$2 AND recipient_id=$3 AND resolved_at IS NULL",
      [id, this.cfg.agencyId, p.id],
    );
    if (!a) throw new DomainError("not_found", "Alert not found", 404);
    return a;
  }
  private async record(
    p: Principal,
    id: string,
    action: string,
    note?: string,
  ) {
    await this.db.query(
      "INSERT INTO alert_actions (id,agency_id,alert_id,action,actor_id,note) VALUES ($1,$2,$3,$4,$5,$6)",
      [randomUUID(), this.cfg.agencyId, id, action, p.id, note ?? null],
    );
    await this.log(p, `alert.${action}`, id, { note });
  }
  async acknowledge(p: Principal, id: string) {
    await this.mine(p, id);
    await this.db.query("UPDATE alerts SET status='acknowledged' WHERE id=$1", [
      id,
    ]);
    await this.record(p, id, "acknowledge");
  }
  async snooze(p: Principal, id: string, hours: number) {
    await this.mine(p, id);
    if (!Number.isInteger(hours) || hours < 1 || hours > SNOOZE_MAX_HOURS)
      throw new DomainError(
        "bad_request",
        `Snooze between 1 and ${SNOOZE_MAX_HOURS} hours`,
        400,
      );
    await this.db.query(
      "UPDATE alerts SET status='snoozed', snoozed_until=now() + ($2 || ' hours')::interval WHERE id=$1",
      [id, String(hours)],
    );
    await this.record(p, id, "snooze", `${hours}h`);
  }
  async escalate(p: Principal, id: string, note: string) {
    const a = await this.mine(p, id);
    const mgrs = (
      a.subject_kind === "ai_governance"
        ? await this.governanceRecipientIds()
        : await this.recipientIds("manager", { reviewer_id: null })
    ).filter((m) => m !== p.id);
    if (!mgrs.length)
      throw new DomainError(
        "no_manager",
        a.subject_kind === "ai_governance"
          ? "No other authorized AI governance reviewer or decision-maker is available"
          : "No manager is set up to receive escalations",
        409,
      );
    await this.db.query(
      "UPDATE alerts SET status='escalated', escalated_to=$2 WHERE id=$1",
      [id, mgrs[0]],
    );
    for (const m of mgrs)
      await this.db.query(
        "INSERT INTO alerts (id,agency_id,rule_id,case_id,case_ref,subject_kind,recipient_id,message,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'open') ON CONFLICT DO NOTHING",
        [
          randomUUID(),
          this.cfg.agencyId,
          a.rule_id,
          a.case_id,
          a.case_ref,
          a.subject_kind,
          m,
          `Escalated: ${a.message}`,
        ],
      );
    await this.record(p, id, "escalate", note.slice(0, 300));
  }

  async setPreference(
    p: Principal,
    b: { mode: AlertEmailMode; emailEnabled: boolean },
  ) {
    if (p.kind !== "human" || !this.policy.has(p, "alert:own"))
      return this.deny(p, "alert.pref", "no permission");
    z.object({
      mode: z.enum(ALERT_EMAIL_MODES),
      emailEnabled: z.boolean(),
    }).parse(b);
    await this.db.query(
      "INSERT INTO alert_preferences (agency_id,user_id,mode,email_enabled) VALUES ($1,$2,$3,$4) ON CONFLICT (agency_id,user_id) DO UPDATE SET mode=$3,email_enabled=$4",
      [this.cfg.agencyId, p.id, b.mode, b.emailEnabled],
    );
    await this.log(p, "alert.pref", p.id, b);
  }

  /**
   * Sends the daily summary when the agency's local time is within `windowMinutes` after alerts.dailySummaryTime,
   * in accountManagement.workHours.timeZone. A caller that checks every `windowMinutes` sends it once a day.
   */
  async sendSummariesIfDue(
    now: Date,
    windowMinutes: number,
  ): Promise<{ sent: number }> {
    const since =
      localMinutes(now, this.cfg.accountManagement.workHours.timeZone) -
      toMin(this.cfg.alerts.dailySummaryTime);
    if (since < 0 || since >= windowMinutes) return { sent: 0 };
    return this.sendSummaries(now);
  }

  /**
   * The "One summary a day" email: one per person who chose it, listing their open alerts (DE-3.4).
   * A person who already has a sent summary since the start of the agency's local day is skipped, so a restart or a second server does not send it twice and a failed send is tried again on the next check.
   */
  async sendSummaries(now = new Date()): Promise<{ sent: number }> {
    const startOfLocalDay = new Date(
      Math.floor(now.getTime() / 60000) * 60000 -
        localMinutes(now, this.cfg.accountManagement.workHours.timeZone) *
          60000,
    );
    const users = await q<{ user_id: string }>(
      this.db,
      "SELECT p.user_id FROM alert_preferences p WHERE p.agency_id=$1 AND p.mode='summary' AND p.email_enabled",
      [this.cfg.agencyId],
    );
    let sent = 0;
    for (const u of users) {
      const already = await one(
        this.db,
        "SELECT 1 FROM alert_emails WHERE agency_id=$1 AND user_id=$2 AND kind='summary' AND status='sent' AND sent_at >= $3",
        [this.cfg.agencyId, u.user_id, startOfLocalDay],
      );
      if (already) continue;
      const open = await q<{ message: string }>(
        this.db,
        "SELECT message FROM alerts WHERE agency_id=$1 AND recipient_id=$2 AND status IN ('open','escalated') AND resolved_at IS NULL ORDER BY created_at",
        [this.cfg.agencyId, u.user_id],
      );
      if (!open.length) continue;
      const status = await this.sendEmail(
        u.user_id,
        "summary",
        "Your daily alert summary",
        `Open alerts (${open.length}):\n` +
          open.map((o) => `- ${o.message}`).join("\n"),
      );
      if (status === "sent") sent++;
    }
    return { sent };
  }
}
