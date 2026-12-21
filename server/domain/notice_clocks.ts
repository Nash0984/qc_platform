// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The single home of the notice day counts (appeal window, aid paid pending, advance notice, final action, compliance, continuance cap), editable by the State with federal defaults, and of the notice anchor that starts those clocks. Letters, hearings and other channels all use it.
 * @module domain/notice_clocks
 * @see 7 CFR 273.13, 7 CFR 273.15
 * @remarks
 * Data handled: per-case notice date, effective date and prior benefit amount, stored as plain values by case id; protection is the audit log and the database, not encryption here.
 * Access: `hearing:configure` to change the day counts; `hearing:manage` or `letter:send` to view them; `anchor` is called by other services that have already checked access.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { addDays, diffDays } from "./deadlines.js";

const Ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-10-14");
/** 7 CFR 273.15(g): a household is allowed to ask for a hearing on any action in the prior 90 days. */
const FEDERAL_APPEAL_WINDOW_DAYS = 90;
/** 7 CFR 273.13(a)(1): a notice of adverse action gives at least 10 days from the mailing date to the effective date. */
const FEDERAL_ADVANCE_NOTICE_DAYS = 10;
const SettingsInput = z
  .object({
    appealWindowDays: z
      .number()
      .int()
      .min(
        FEDERAL_APPEAL_WINDOW_DAYS,
        `Federal rules give a household at least ${FEDERAL_APPEAL_WINDOW_DAYS} days to ask for a hearing. Enter ${FEDERAL_APPEAL_WINDOW_DAYS} or more.`,
      )
      .max(365),
    aidPendingDays: z.number().int().min(0).max(90),
    advanceNoticeDays: z
      .number()
      .int()
      .min(
        FEDERAL_ADVANCE_NOTICE_DAYS,
        `Federal rules require at least ${FEDERAL_ADVANCE_NOTICE_DAYS} days of notice before a change. Enter ${FEDERAL_ADVANCE_NOTICE_DAYS} or more.`,
      )
      .max(90),
    finalActionDays: z.number().int().min(1).max(365),
    complianceDays: z.number().int().min(1).max(365),
    // 7 CFR 273.15(c)(4): a household is entitled to at least one postponement, so a State cannot set 0.
    maxContinuances: z.number().int().min(1).max(20),
  })
  .strict();
export const AnchorInput = z
  .object({
    caseId: z.string(),
    kind: z.string().trim().min(2).max(40),
    noticeDate: Ymd,
    effectiveDate: Ymd.optional(),
    priorBenefitCents: z.number().int().min(0).optional(),
    source: z.enum(["state_system", "letter", "worker_entered"]),
    letterId: z.string().uuid().optional(),
  })
  .strict();
export interface Clocks {
  appealWindowDays: number;
  aidPendingDays: number;
  advanceNoticeDays: number;
  finalActionDays: number;
  complianceDays: number;
  maxContinuances: number;
}

/** The one place that holds the notice day counts and anchors the clocks to the date on a notice. Letters, hearings and the other channels all call this; none keeps its own copy. */
export class NoticeClockService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  /** The agency's configured day counts. Missing configuration is an explicit setup error. */
  async clocks(): Promise<Clocks> {
    const r = await one<{
      agency_id: string;
      appeal_window_days: number;
      aid_pending_days: number;
      advance_notice_days: number;
      final_action_days: number;
      compliance_days: number;
      max_continuances: number;
      updated_by: string | null;
      updated_at: Date;
    }>(this.db, "SELECT * FROM notice_settings WHERE agency_id=$1", [
      this.cfg.agencyId,
    ]);
    if (!r)
      throw new DomainError(
        "NOTICE_SETTINGS_NOT_CONFIGURED",
        "Notice deadlines have not been configured for this agency.",
        409,
      );
    return {
      appealWindowDays: r.appeal_window_days,
      aidPendingDays: r.aid_pending_days,
      advanceNoticeDays: r.advance_notice_days,
      finalActionDays: r.final_action_days,
      complianceDays: r.compliance_days,
      maxContinuances: r.max_continuances,
    };
  }
  async view(p: Principal): Promise<Clocks> {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "hearing:manage") ||
        this.policy.has(p, "hearing:configure") ||
        this.policy.has(p, "letter:send")
      )
    )
      throw new DomainError(
        "forbidden",
        "You do not have permission to view notice settings. Ask your agency administrator.",
        403,
      );
    return this.clocks();
  }
  async set(p: Principal, input: unknown): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "hearing:configure")) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "notice.settings.set",
        resourceType: "notice_settings",
        resourceId: undefined,
        outcome: "deny",
        detail: {},
      });
      throw new DomainError(
        "forbidden",
        "You do not have permission to change notice settings. Ask your agency administrator.",
        403,
      );
    }
    const b = SettingsInput.parse(input);
    const notify = await this.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO notice_settings
        (agency_id, appeal_window_days, aid_pending_days, advance_notice_days, final_action_days, compliance_days, max_continuances, updated_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (agency_id) DO UPDATE SET
        appeal_window_days=EXCLUDED.appeal_window_days,
        aid_pending_days=EXCLUDED.aid_pending_days,
        advance_notice_days=EXCLUDED.advance_notice_days,
        final_action_days=EXCLUDED.final_action_days,
        compliance_days=EXCLUDED.compliance_days,
        max_continuances=EXCLUDED.max_continuances,
        updated_by=EXCLUDED.updated_by,
        updated_at=now()`,
        [
          this.cfg.agencyId,
          b.appealWindowDays,
          b.aidPendingDays,
          b.advanceNoticeDays,
          b.finalActionDays,
          b.complianceDays,
          b.maxContinuances,
          p.id,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "notice.settings.set",
        resourceType: "notice_settings",
        resourceId: undefined,
        outcome: "success",
        detail: b,
      });
    });
    notify();
  }

  /** The last day a household may ask for a hearing. It counts from the notice date, never from the day the request arrives. */
  async appealDeadline(noticeDate: string): Promise<string> {
    return addDays(noticeDate, (await this.clocks()).appealWindowDays);
  }

  /** The change may not take effect sooner than the State's advance-notice days after the notice date. */
  async checkAdvance(
    noticeDate: string,
    effectiveDate?: string,
  ): Promise<void> {
    const c = await this.clocks();
    if (
      effectiveDate &&
      diffDays(effectiveDate, noticeDate) < c.advanceNoticeDays
    )
      throw new DomainError(
        "NOTICE_TOO_SHORT",
        `The change cannot take effect before ${c.advanceNoticeDays} days after the notice date. Move the effective date to ${addDays(noticeDate, c.advanceNoticeDays)} or later.`,
        409,
      );
  }

  /**
   * Records the notice that starts the clocks. The change may not take effect sooner than the State's advance-notice days after the notice date. Recording the same notice twice returns the first record.
   * Called by the system when an adverse letter is made, by an import from the State's system, or by a worker.
   */
  async anchor(
    actor: { id: string; roles: string[] },
    input: unknown,
  ): Promise<{ id: string; created: boolean }> {
    const b = AnchorInput.parse(input);
    await this.checkAdvance(b.noticeDate, b.effectiveDate);
    const id = randomUUID();
    const r = await one<{ id: string }>(
      this.db,
      `INSERT INTO notice_anchors (id,agency_id,case_id,kind,notice_date,effective_date,prior_benefit_cents,source,letter_id,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      ON CONFLICT (agency_id,case_id,kind,notice_date) DO NOTHING RETURNING id`,
      [
        id,
        this.cfg.agencyId,
        b.caseId,
        b.kind,
        b.noticeDate,
        b.effectiveDate ?? null,
        b.priorBenefitCents ?? null,
        b.source,
        b.letterId ?? null,
        actor.id,
      ],
    );
    if (r) {
      await this.audit.append({
        actorId: actor.id,
        actorRoles: actor.roles,
        action: "notice.anchor",
        resourceType: "notice_anchor",
        resourceId: id,
        outcome: "success",
        detail: { kind: b.kind, source: b.source },
      });
      return { id, created: true };
    }
    const first = (await one<{ id: string }>(
      this.db,
      "SELECT id FROM notice_anchors WHERE agency_id=$1 AND case_id=$2 AND kind=$3 AND notice_date=$4",
      [this.cfg.agencyId, b.caseId, b.kind, b.noticeDate],
    ))!;
    return { id: first.id, created: false };
  }
}
