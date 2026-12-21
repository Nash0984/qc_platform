// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Retention for filed policy chat exchanges: places and releases a hold, and runs the sweep that removes exchanges past the State's retention date, off hold, with no case, appeal or audit open, and logs each removal in the audit chain.
 * @module domain/policy_chat/retention
 * @see X-19.14; S-11
 * @remarks
 * Data handled: policy chat exchanges and the decisions on them (questions and answers that may name a case id); the removal log keeps exchange ids, case ids, dates and computed-value hashes, never the question or answer text.
 * Access: `doc:hold` places and releases a hold; `doc:dispose:approve` runs the sweep; people only. The database trigger refuses any other change or removal.
 */
import { z } from "zod";
import type { Db } from "../../db/client.js";
import { one, q } from "../../db/client.js";
import type { AgencyConfig } from "../../config.js";
import type { Audit } from "../../audit/chain.js";
import { Policy, type Principal } from "../../policy/permissions.js";
import { DomainError } from "../errors.js";

const Reason = z
  .string()
  .trim()
  .min(5, "Give a reason of at least 5 letters")
  .max(500);

/** Hold and the retention sweep for policy chat exchanges (X-19.14). */
export class ChatRecordKeepingService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private today: () => string,
  ) {
    this.policy = new Policy(cfg);
  }

  private async need(p: Principal, perm: string, action: string, id?: string) {
    if (p.kind === "human" && this.policy.has(p, perm)) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "policy_chat",
      resourceId: id,
      outcome: "deny",
      detail: { reason: "no permission", needs: perm },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to do this. Ask your records officer.",
      403,
    );
  }

  private async exchange(id: string) {
    const e = await one<{ id: string; hold: boolean }>(
      this.db,
      "SELECT id, hold FROM policy_chat_exchanges WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!e) throw new DomainError("not_found", "Answer not found", 404);
    return e;
  }

  /** Keeps an exchange past its retention date until the hold is released. A reason is required and the hold is audited. */
  async placeHold(p: Principal, id: string, reason: unknown) {
    await this.need(p, "doc:hold", "policy_chat.hold.place", id);
    const why = Reason.parse(reason);
    const e = await this.exchange(id);
    if (e.hold)
      throw new DomainError("exists", "This answer is already on hold", 409);
    await this.db.query(
      "UPDATE policy_chat_exchanges SET hold=true, hold_reason=$2, hold_by=$3, hold_at=now() WHERE id=$1",
      [id, why, p.id],
    );
    await this.log(p, "policy_chat.hold.place", id, { reason: why });
    return { id, hold: true };
  }

  /** Ends a hold. The exchange then follows its retention date again. */
  async releaseHold(p: Principal, id: string, reason: unknown) {
    await this.need(p, "doc:hold", "policy_chat.hold.release", id);
    const why = Reason.parse(reason);
    const e = await this.exchange(id);
    if (!e.hold)
      throw new DomainError("wrong_state", "This answer is not on hold", 409);
    await this.db.query(
      "UPDATE policy_chat_exchanges SET hold=false, hold_reason=NULL, hold_by=NULL, hold_at=NULL WHERE id=$1",
      [id],
    );
    await this.log(p, "policy_chat.hold.release", id, { reason: why });
    return { id, hold: false };
  }

  /**
   * Removes every exchange past its retention date that is not on hold and whose case, appeal or audit is closed, with the decisions on it,
   * then removes conversations left empty. With a period set, an exchange filed before the period was set gets its date first, counted from the day asked.
   * The removal and its log entry are one transaction, so nothing is removed without a log entry. The database refuses any row the conditions do not allow.
   */
  async sweep(p: Principal) {
    await this.need(p, "doc:dispose:approve", "policy_chat.retention.sweep");
    const rulesInForceOn = this.today();
    const days = this.cfg.policyChat?.keepDays ?? null;
    let removed: {
      id: string;
      caseId: string | null;
      keepUntil: string;
      computedHash: string;
    }[] = [];
    let dated = 0;
    let kept = { held: 0, open: 0 };
    const notify = await this.db.transaction(async (tx) => {
      await tx.query(
        "SELECT set_config('qc.chat_retention_sweep', 'on', true)",
      );
      if (days !== null)
        dated = (
          await q(
            tx,
            "UPDATE policy_chat_exchanges SET keep_until = ((created_at AT TIME ZONE $3)::date + $2::int) WHERE agency_id=$1 AND keep_until IS NULL RETURNING id",
            [
              this.cfg.agencyId,
              days,
              this.cfg.accountManagement.workHours.timeZone,
            ],
          )
        ).length;
      // Past due on the State's date and on the database's own clock (read in the State's zone), so a server clock set ahead cannot remove a record early.
      const due =
        "agency_id=$1 AND keep_until IS NOT NULL AND keep_until < $2::date AND keep_until < (now() AT TIME ZONE $3)::date";
      const k = await one<{ held: number; open: number }>(
        tx,
        `SELECT count(*) FILTER (WHERE hold)::int AS held, count(*) FILTER (WHERE NOT hold AND chat_record_case_still_open(case_id))::int AS open FROM policy_chat_exchanges WHERE ${due}`,
        [
          this.cfg.agencyId,
          rulesInForceOn,
          this.cfg.accountManagement.workHours.timeZone,
        ],
      );
      kept = { held: k?.held ?? 0, open: k?.open ?? 0 };
      const ids = (
        await q<{ id: string }>(
          tx,
          `SELECT id FROM policy_chat_exchanges WHERE ${due} AND NOT hold AND NOT chat_record_case_still_open(case_id) ORDER BY keep_until, id`,
          [
            this.cfg.agencyId,
            rulesInForceOn,
            this.cfg.accountManagement.workHours.timeZone,
          ],
        )
      ).map((r) => r.id);
      if (ids.length) {
        await tx.query(
          "DELETE FROM policy_chat_feedback WHERE exchange_id = ANY($1::text[])",
          [ids],
        );
        removed = (
          await q<{
            id: string;
            caseId: string | null;
            keepUntil: string;
            computedHash: string;
            thread_id: string | null;
          }>(
            tx,
            'DELETE FROM policy_chat_exchanges WHERE id = ANY($1::text[]) RETURNING id, case_id AS "caseId", to_char(keep_until, \'YYYY-MM-DD\') AS "keepUntil", computed_hash AS "computedHash", thread_id',
            [ids],
          )
        ).map(({ thread_id: _t, ...r }) => r);
        await tx.query(
          "DELETE FROM policy_chat_threads t WHERE t.agency_id=$1 AND NOT EXISTS (SELECT 1 FROM policy_chat_exchanges e WHERE e.thread_id=t.id)",
          [this.cfg.agencyId],
        );
      }
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "policy_chat.retention.sweep",
        resourceType: "policy_chat",
        outcome: "success",
        detail: {
          rulesInForceOn,
          keepDays: days,
          datedNow: dated,
          removed,
          keptOnHold: kept.held,
          keptOpen: kept.open,
        },
      });
    });
    notify();
    return {
      rulesInForceOn,
      keepDays: days,
      removed: removed.map((r) => r.id),
      keptOnHold: kept.held,
      keptOpen: kept.open,
    };
  }

  private log(
    p: Principal,
    action: string,
    id: string,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "policy_chat",
      resourceId: id,
      outcome: "success",
      detail,
    });
  }
}
