// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Client notification service: records and revokes per-channel consent, queues messages only where consent is granted and outside quiet hours, queues the State's configured reminders counted back from each open letter's response due date, claims each due message before sending it so overlapping runs send it once, sends through the configured provider with retry and a circuit breaker, writes each message in the household's language when the State has written its words, and honours inbound STOP replies. Every decision is audited.
 * @module domain/notify/service
 * @see DE-5; DE-5.1; DE-5.3; DE-5.6
 * @remarks
 * Data handled: client phone number or email address is stored in plain text in contact_preferences, with a keyed hash used for matching; messages carry only the case reference, action and contact number; inbound webhooks are signature-checked by the provider.
 * Access: `notify:manage` to record consent and schedule; reminders are queued by the system on a timer; `notify:manage` or `notify:read` to list; sending and inbound STOP handling run as the system.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../../db/client.js";
import { one, q } from "../../db/client.js";
import type { AgencyConfig } from "../../config.js";
import type { Audit } from "../../audit/chain.js";
import { Policy, type Principal } from "../../policy/permissions.js";
import { DomainError } from "../errors.js";
import { buildMessage } from "./content.js";
import { nextAllowed } from "./quiet.js";
import {
  DeliveryRejected,
  resolveProvider,
  type SendResult,
} from "./providers.js";
import { callerHash } from "../call_hash.js";
import { todayYmd } from "../deadlines.js";

const Channel = z.enum(["sms", "email", "voice", "mail"]);
const UNCONFIRMED_DELIVERY =
  "Delivery unconfirmed. Check with the message provider before sending again.";
export const ConsentSchema = z
  .object({
    caseRef: z.string().trim().min(1).max(60),
    channel: Channel,
    address: z.string().trim().min(3).max(200),
    source: z.string().trim().min(2).max(100),
    language: z.string().trim().min(2).max(10),
    timezone: z.string().trim().min(3).max(60),
    quietStart: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
    quietEnd: z
      .string()
      .regex(/^\d{2}:\d{2}$/)
      .optional(),
  })
  .strict();
export const ScheduleSchema = z
  .object({
    caseRef: z.string().trim().min(1).max(60),
    channel: Channel,
    template: z.string().trim().min(1).max(60),
    milestone: z.string().trim().min(1).max(60),
    action: z.string().trim().min(3).max(100),
    sendAfter: z.string().datetime().optional(),
  })
  .strict();

export class NotificationService {
  readonly policy: Policy;
  private consecutiveFailures = 0;
  private pausedUntil = 0;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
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
      resourceType: "notification",
      resourceId: undefined,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private settings() {
    const n = this.cfg.notifications;
    if (!n)
      throw new DomainError(
        "NOTIFICATIONS_NOT_CONFIGURED",
        "This agency has not set up household notifications. Add a notifications block to the agency settings.",
        503,
      );
    return n;
  }

  /** A refusal that names who can do the task: the agency's roles that hold the permission, or the agency administrator when none does. */
  private askFor(task: string, perm: string): string {
    const who = this.policy.roleNamesHolding(perm);
    return who
      ? `You do not have permission to ${task}. Ask someone with the ${who} role to do it.`
      : `You do not have permission to ${task}. Ask your agency administrator.`;
  }

  async grantConsent(p: Principal, input: unknown): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "notify:manage"))
      return this.deny(
        p,
        "notify.consent.grant",
        this.askFor("record contact permission", "notify:manage"),
      );
    const b = ConsentSchema.parse(input);
    await this.db.query(
      `INSERT INTO contact_preferences (agency_id,case_ref,channel,address,consent,consented_at,revoked_at,source,language,timezone,quiet_start,quiet_end,address_hash)
       VALUES ($1,$2,$3,$4,'granted',now(),NULL,$5,$6,$7,$8,$9,$10)
       ON CONFLICT (agency_id,case_ref,channel) DO UPDATE SET address=$4,consent='granted',consented_at=now(),revoked_at=NULL,source=$5,language=$6,timezone=$7,quiet_start=$8,quiet_end=$9,address_hash=$10,updated_at=now()`,
      [
        this.cfg.agencyId,
        b.caseRef,
        b.channel,
        b.address,
        b.source,
        b.language,
        b.timezone,
        b.quietStart ?? null,
        b.quietEnd ?? null,
        callerHash(b.address),
      ],
    );
    await this.db.query(
      "INSERT INTO consent_events (id,agency_id,case_ref,channel,event,source,actor_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        this.cfg.agencyId,
        b.caseRef,
        b.channel,
        "granted",
        b.source,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "notify.consent.grant",
      resourceType: "notification",
      resourceId: b.caseRef,
      outcome: "success",
      detail: { channel: b.channel, source: b.source },
    });
  }

  /** Staff consent revocation: requires a signed-in person with notify:manage before cancelling waiting notices (SEC-104). */
  async revokeConsentAsStaff(
    p: Principal,
    caseRef: string,
    channel: z.infer<typeof Channel>,
    source: string,
  ): Promise<{ cancelled: number }> {
    if (p.kind !== "human" || !this.policy.has(p, "notify:manage"))
      return this.deny(
        p,
        "notify.consent.revoke",
        this.askFor("revoke contact permission", "notify:manage"),
      );
    return this.revokeConsent(
      { id: p.id, roles: p.roles },
      caseRef,
      channel,
      source,
    );
  }

  /** Honoured at once: marks consent revoked and cancels everything still waiting on that channel. */
  async revokeConsent(
    actor: { id: string; roles: string[] },
    caseRef: string,
    channel: z.infer<typeof Channel>,
    source: string,
  ): Promise<{ cancelled: number }> {
    await this.db.query(
      "UPDATE contact_preferences SET consent='revoked', revoked_at=now(), updated_at=now() WHERE agency_id=$1 AND case_ref=$2 AND channel=$3",
      [this.cfg.agencyId, caseRef, channel],
    );
    await this.db.query(
      "INSERT INTO consent_events (id,agency_id,case_ref,channel,event,source,actor_id) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        this.cfg.agencyId,
        caseRef,
        channel,
        "revoked",
        source,
        actor.id,
      ],
    );
    const r = await this.db.query(
      "UPDATE notification_messages SET status='cancelled', block_reason='consent revoked' WHERE agency_id=$1 AND case_ref=$2 AND channel=$3 AND status='scheduled' RETURNING id",
      [this.cfg.agencyId, caseRef, channel],
    );
    await this.audit.append({
      actorId: actor.id,
      actorRoles: actor.roles,
      action: "notify.consent.revoke",
      resourceType: "notification",
      resourceId: caseRef,
      outcome: "success",
      detail: { channel, source, cancelled: r.rows.length },
    });
    return { cancelled: r.rows.length };
  }

  /** Queue a message. Refused unless consent is granted for that channel; held outside the client's quiet hours. */
  async schedule(
    p: Principal,
    input: unknown,
  ): Promise<{ id: string; sendAfter: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "notify:manage"))
      return this.deny(
        p,
        "notify.schedule",
        this.askFor("schedule messages", "notify:manage"),
      );
    const n = this.settings();
    const b = ScheduleSchema.parse(input);
    const pref = await one<{
      agency_id: string;
      case_ref: string;
      channel: "sms" | "email" | "voice" | "mail";
      address: string;
      consent: "granted" | "revoked" | "none";
      consented_at: Date | null;
      revoked_at: Date | null;
      source: string;
      language: string;
      timezone: string;
      quiet_start: string | null;
      quiet_end: string | null;
      address_hash: string | null;
      updated_at: Date;
    }>(
      this.db,
      "SELECT * FROM contact_preferences WHERE agency_id=$1 AND case_ref=$2 AND channel=$3",
      [this.cfg.agencyId, b.caseRef, b.channel],
    );
    if (!pref || pref.consent !== "granted")
      throw new DomainError(
        "NO_CONSENT",
        "The household has not agreed to messages on this channel. Record their agreement on the Contact permission tab in Letters first, or use another channel.",
        409,
      );
    const built = buildMessage(
      {
        caseRef: b.caseRef,
        action: b.action,
        contactNumber: n.contactNumber,
        channel: b.channel,
      },
      n.messageText,
      pref.language,
    );
    const body = built.body;
    if (built.fallback)
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "notify.language_fallback",
        resourceType: "notification",
        resourceId: undefined,
        outcome: "success",
        detail: {
          caseRef: b.caseRef,
          channel: b.channel,
          ...built.fallback,
        },
      });
    const want = b.sendAfter ? new Date(b.sendAfter) : new Date();
    const qs = pref.quiet_start ?? n.quietHours.start,
      qe = pref.quiet_end ?? n.quietHours.end;
    const at =
      b.channel === "mail" ? want : nextAllowed(want, pref.timezone, qs, qe);
    const id = randomUUID();
    try {
      await this.db.query(
        "INSERT INTO notification_messages (id,agency_id,case_ref,channel,template,milestone,body,language,status,send_after,next_attempt_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'scheduled',$9,$9)",
        [
          id,
          this.cfg.agencyId,
          b.caseRef,
          b.channel,
          b.template,
          b.milestone,
          body,
          pref.language,
          at.toISOString(),
        ],
      );
    } catch {
      throw new DomainError(
        "duplicate",
        "This notice was already scheduled for this milestone.",
        409,
      );
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "notify.schedule",
      resourceType: "notification",
      resourceId: id,
      outcome: "success",
      detail: {
        caseRef: b.caseRef,
        channel: b.channel,
        milestone: b.milestone,
      },
    });
    return { id, sendAfter: at.toISOString() };
  }

  /**
   * DE-5.1 / X-13.4: queues the reminders the State configured, counted back from each open letter's response due date.
   * Runs as the system. A client without consent on a channel gets nothing on it. Each point is queued once (the milestone is unique).
   */
  async scheduleReminders(now = new Date()): Promise<{ queued: number }> {
    const n = this.cfg.notifications;
    if (!n || n.reminders.length === 0) return { queued: 0 };
    const today = todayYmd(this.cfg.accountManagement.workHours.timeZone, now);
    let queued = 0;
    for (const r of n.reminders) {
      const letters = await q<{ id: string; due: string; case_number: string }>(
        this.db,
        `SELECT l.id, l.response_due::text AS due, c.case_number FROM letters l JOIN cases c ON c.id=l.case_id
        WHERE l.agency_id=$1 AND l.kind = ANY($2) AND l.status='batched' AND l.response_due >= $3::date`,
        [this.cfg.agencyId, r.letterKinds, today],
      );
      for (const l of letters) {
        const prefs = await q<{
          agency_id: string;
          case_ref: string;
          channel: "sms" | "email" | "voice" | "mail";
          address: string;
          consent: "granted" | "revoked" | "none";
          consented_at: Date | null;
          revoked_at: Date | null;
          source: string;
          language: string;
          timezone: string;
          quiet_start: string | null;
          quiet_end: string | null;
          address_hash: string | null;
          updated_at: Date;
        }>(
          this.db,
          "SELECT * FROM contact_preferences WHERE agency_id=$1 AND case_ref=$2 AND consent='granted'",
          [this.cfg.agencyId, l.case_number],
        );
        for (const pref of prefs)
          for (const d of r.daysBefore) {
            const at = new Date(`${l.due}T14:00:00Z`);
            at.setUTCDate(at.getUTCDate() - d);
            if (at.toISOString().slice(0, 10) < today) continue; // a point already passed is skipped, never sent late
            const built = buildMessage(
              {
                caseRef: l.case_number,
                action: r.action,
                contactNumber: n.contactNumber,
                channel: pref.channel,
              },
              n.messageText,
              pref.language,
            );
            const body = built.body;
            if (built.fallback)
              await this.audit.append({
                actorId: "system",
                actorRoles: ["service"],
                action: "notify.language_fallback",
                resourceType: "notification",
                resourceId: undefined,
                outcome: "success",
                detail: {
                  caseRef: l.case_number,
                  channel: pref.channel,
                  ...built.fallback,
                },
              });
            const sendAt =
              pref.channel === "mail"
                ? at
                : nextAllowed(
                    at,
                    pref.timezone,
                    pref.quiet_start ?? n.quietHours.start,
                    pref.quiet_end ?? n.quietHours.end,
                  );
            try {
              await this.db.query(
                "INSERT INTO notification_messages (id,agency_id,case_ref,channel,template,milestone,body,language,status,send_after,next_attempt_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'scheduled',$9,$9)",
                [
                  randomUUID(),
                  this.cfg.agencyId,
                  l.case_number,
                  pref.channel,
                  r.template,
                  `letter:${l.id}:d${d}`,
                  body,
                  pref.language,
                  sendAt.toISOString(),
                ],
              );
              queued++;
            } catch {
              /* already queued for this point */
            }
          }
      }
    }
    if (queued)
      await this.audit.append({
        actorId: "system",
        actorRoles: ["service"],
        action: "notify.reminders",
        resourceType: "notification",
        resourceId: undefined,
        outcome: "success",
        detail: { queued },
      });
    return { queued };
  }

  /** Links each accepted notice to exactly one audit entry, even after a restart or competing worker. */
  private async recordAcceptedDeliveries() {
    const notifications = await this.db.transaction(async (tx) => {
      const accepted = await q<{
        id: string;
        channel: string;
        case_ref: string;
        sent_at: Date;
      }>(
        tx,
        `SELECT id, channel, case_ref, sent_at FROM notification_messages
         WHERE agency_id=$1 AND delivery_audit_pending
         ORDER BY sent_at LIMIT 100 FOR UPDATE SKIP LOCKED`,
        [this.cfg.agencyId],
      );
      const notify = [];
      for (const m of accepted) {
        notify.push(
          await this.audit.appendIn(tx, {
            actorId: "system",
            actorRoles: ["service"],
            action: "notify.send",
            resourceType: "notification",
            resourceId: m.id,
            outcome: "success",
            detail: {
              channel: m.channel,
              caseRef: m.case_ref,
              acceptedAt: m.sent_at.toISOString(),
            },
          }),
        );
        await tx.query(
          "UPDATE notification_messages SET delivery_audit_pending=false WHERE id=$1",
          [m.id],
        );
      }
      return notify;
    });
    for (const notify of notifications) notify();
  }

  /** Recheck consent and quiet hours; retry only when the provider confirms it did not accept the notice. */
  async dispatchDue(now = new Date()): Promise<{
    sent: number;
    failed: number;
    blocked: number;
    deferred: number;
  }> {
    const n = this.settings();
    const out = { sent: 0, failed: 0, blocked: 0, deferred: 0 };
    const startedAt = Date.now();
    const currentTime = () =>
      now.getTime() + Math.max(0, Date.now() - startedAt);
    await this.recordAcceptedDeliveries();
    // With no sender set up, scheduled notices stay queued and nothing is sent.
    if (!this.cfg.messageProvider || now.getTime() < this.pausedUntil)
      return out;
    const provider = resolveProvider(this.cfg.messageProvider);
    const due = await q<{
      id: string;
      case_ref: string;
      channel: "sms" | "email" | "voice" | "mail";
      body: string;
      language: string;
      attempts: number;
      next_attempt_at: Date;
    }>(
      this.db,
      // Batch claims expire only for rows where the provider call never started.
      `UPDATE notification_messages SET next_attempt_at=$3 WHERE id IN (
         SELECT id FROM notification_messages WHERE agency_id=$1 AND status='scheduled' AND next_attempt_at <= $2
         ORDER BY next_attempt_at LIMIT 100 FOR UPDATE SKIP LOCKED)
       RETURNING id, case_ref, channel, body, language, attempts, next_attempt_at`,
      [
        this.cfg.agencyId,
        now.toISOString(),
        new Date(now.getTime() + n.retryMinutes[0] * 60_000).toISOString(),
      ],
    );
    for (const m of due) {
      const pref = await one<{
        agency_id: string;
        case_ref: string;
        channel: "sms" | "email" | "voice" | "mail";
        address: string;
        consent: "granted" | "revoked" | "none";
        consented_at: Date | null;
        revoked_at: Date | null;
        source: string;
        language: string;
        timezone: string;
        quiet_start: string | null;
        quiet_end: string | null;
        address_hash: string | null;
        updated_at: Date;
      }>(
        this.db,
        "SELECT * FROM contact_preferences WHERE agency_id=$1 AND case_ref=$2 AND channel=$3",
        [this.cfg.agencyId, m.case_ref, m.channel],
      );
      if (!pref || pref.consent !== "granted") {
        const blocked = await this.db.query(
          "UPDATE notification_messages SET status='blocked', block_reason='no consent at send time' WHERE id=$1 AND status='scheduled' AND next_attempt_at=$2",
          [m.id, m.next_attempt_at],
        );
        out.blocked += blocked.affectedRows ?? 0;
        continue;
      }
      if (m.channel !== "mail") {
        const sendTime = new Date(currentTime());
        const later = nextAllowed(
          sendTime,
          pref.timezone,
          pref.quiet_start ?? n.quietHours.start,
          pref.quiet_end ?? n.quietHours.end,
        );
        if (later.getTime() > sendTime.getTime()) {
          const deferred = await this.db.query(
            "UPDATE notification_messages SET next_attempt_at=$3 WHERE id=$1 AND status='scheduled' AND next_attempt_at=$2",
            [m.id, m.next_attempt_at, later.toISOString()],
          );
          out.deferred += deferred.affectedRows ?? 0;
          continue;
        }
      }
      // Persist the hold before crossing the provider boundary. A lost reply or process crash must not release it for retry.
      const mine = await this.db.query(
        `UPDATE notification_messages SET status='blocked', block_reason=$3, attempts=attempts+1
         WHERE id=$1 AND status='scheduled' AND next_attempt_at=$2`,
        [m.id, m.next_attempt_at, UNCONFIRMED_DELIVERY],
      );
      if (!mine.affectedRows) continue;
      let accepted: SendResult;
      try {
        accepted = await provider.send({
          to: pref.address,
          fromName: this.cfg.brand.agency,
          body: m.body,
          language: m.language,
          channel: m.channel,
        });
      } catch (e) {
        const attempts = m.attempts + 1;
        const rejected = e instanceof DeliveryRejected;
        const final = !rejected || attempts >= n.maxAttempts;
        if (rejected) {
          const wait =
            n.retryMinutes[Math.min(attempts - 1, n.retryMinutes.length - 1)];
          await this.db.query(
            "UPDATE notification_messages SET last_error=$2, status=$3, next_attempt_at=$4, block_reason=NULL WHERE id=$1",
            [
              m.id,
              "The message provider refused the notice.",
              final ? "failed" : "scheduled",
              new Date(currentTime() + wait * 60_000).toISOString(),
            ],
          );
          out.failed++;
        } else out.blocked++;
        await this.audit.append({
          actorId: "system",
          actorRoles: ["service"],
          action: "notify.send",
          resourceType: "notification",
          resourceId: m.id,
          outcome: "failure",
          detail: {
            attempts,
            final,
            reason: rejected ? "provider_rejected" : "delivery_unconfirmed",
          },
        });
        if (++this.consecutiveFailures >= n.breakerFailures) {
          this.pausedUntil = currentTime() + n.breakerPauseMinutes * 60_000;
          break;
        }
        continue;
      }
      await this.db.query(
        `UPDATE notification_messages SET status='sent', sent_at=now(), provider_ref=$2,
           block_reason=NULL, last_error=NULL, delivery_audit_pending=true WHERE id=$1`,
        [m.id, accepted.providerRef],
      );
      this.consecutiveFailures = 0;
      out.sent++;
    }
    if (out.sent) await this.recordAcceptedDeliveries();
    return out;
  }

  async list(p: Principal, caseRef?: string) {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "notify:manage") || this.policy.has(p, "notify:read")
      )
    )
      return this.deny(
        p,
        "notify.list",
        this.askFor("view messages", "notify:read"),
      );
    return q(
      this.db,
      'SELECT id, case_ref AS "caseRef", channel, template, milestone, status, attempts, send_after AS "sendAfter", sent_at AS "sentAt", block_reason AS "blockReason" FROM notification_messages WHERE agency_id=$1 AND ($2::text IS NULL OR case_ref=$2) ORDER BY created_at DESC LIMIT 200',
      [this.cfg.agencyId, caseRef ?? null],
    );
  }

  /** Inbound text from the provider. A stop word revokes SMS consent at once; nothing else is acted on. */
  async handleInbound(
    headers: Record<string, string | string[] | undefined>,
    body: unknown,
    url: string,
  ): Promise<{ revoked: number }> {
    this.settings();
    const provider = resolveProvider(this.cfg.messageProvider);
    if (!provider.parseInbound)
      throw new DomainError(
        "INBOUND_UNSUPPORTED",
        "This provider does not support inbound messages.",
        501,
      );
    const m = provider.parseInbound(headers, body, url);
    if (!/^\s*(stop|stopall|unsubscribe|cancel|end|quit)\s*$/i.test(m.text))
      return { revoked: 0 };
    const rows = await q<{ case_ref: string }>(
      this.db,
      "SELECT case_ref FROM contact_preferences WHERE agency_id=$1 AND channel='sms' AND address=$2 AND consent='granted'",
      [this.cfg.agencyId, m.from],
    );
    for (const r of rows)
      await this.revokeConsent(
        { id: "system", roles: ["service"] },
        r.case_ref,
        "sms",
        "client replied STOP",
      );
    return { revoked: rows.length };
  }
}
