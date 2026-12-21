// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Optional call-center module: records inbound calls matched to a case by keyed phone hash, pushes a masked screen-pop to staff, tracks answer/complete and recording consent, and runs a consent-gated callback queue. Off unless the State enables it.
 * @module domain/callcenter
 * @remarks
 * Data handled: raw phone numbers are never stored (keyed hash only); staff screens show a masked name (first initial and surname); callback needs recorded client consent; every action is audited.
 * Access: `intake:call` (service account) to report calls; `call:handle` (human staff) to subscribe, answer, complete and work callbacks. A callback also needs case read on its case (mustReadCase, Policy.canReadCase, without a grade read) to queue, claim or close it; the callback list uses the same rule (no grade read, so it shows only callbacks the person may claim) and leaves out other cases before its row limit, or filters nothing for `case:read:all` and `case:read:state`, and each refusal is logged against the case.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { one, q } from "../db/client.js";
import {
  CaseAccessService,
  mustReadCase,
  type Principal,
  readableCaseIds,
} from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { callerHash } from "./call_hash.js";

export interface PopEvent {
  type: "screen_pop";
  callId: string;
  caseId: string | null;
  reviewNo: string | null;
  name: string | null;
  language: string;
  at: string;
}
type Sink = (e: PopEvent) => void;

/** "J. Smith" from "Jane Smith": a first initial and surname, never the full name. */
export const maskName = (n: string | null | undefined): string | null => {
  const p = (n ?? "").trim().split(/\s+/).filter(Boolean);
  return p.length === 0
    ? null
    : p.length === 1
      ? `${p[0][0]}.`
      : `${p[0][0].toUpperCase()}. ${p[p.length - 1]}`;
};

export class CallCenterService extends CaseAccessService {
  private sinks = new Map<string, Set<Sink>>();

  private on() {
    if (!this.cfg.callCenter?.enabled)
      throw new DomainError(
        "CALLCENTER_DISABLED",
        "Turn on the call center in this agency's settings first. An agency administrator can do it.",
        404,
      );
    if (!process.env.CALL_HASH_KEY)
      throw new DomainError(
        "CALLCENTER_NOT_CONFIGURED",
        "The call-center module needs its caller-matching key (CALL_HASH_KEY).",
        503,
      );
    return this.cfg.callCenter;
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
      resourceType: "call",
      resourceId: undefined,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private can(p: Principal, perm: string) {
    return this.policy.has(p, perm);
  }
  /** A callback is worked only by someone who may act on its case (Policy.canReadCase); a refusal is logged against the case. */
  private async mustSeeCallbackCase(p: Principal, id: string, action: string) {
    const r = await one<{ case_id: string }>(
      this.db,
      "SELECT case_id FROM callback_requests WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r)
      throw new DomainError(
        "not_found",
        "No callback has that id. Refresh the list and try again.",
        404,
      );
    await mustReadCase(this.cases, p, r.case_id, action);
  }
  /** Refuses a callback unless the client agreed to be called back by voice or text on this case. */
  private async callbackConsent(caseId: string): Promise<void> {
    const ok = await one<{ "1": number }>(
      this.db,
      "SELECT 1 FROM contact_preferences cp JOIN cases c ON c.review_no=cp.case_ref AND c.agency_id=cp.agency_id WHERE c.id=$2 AND cp.agency_id=$1 AND cp.channel IN ('voice','sms') AND cp.consent='granted'",
      [this.cfg.agencyId, caseId],
    );
    if (!ok)
      throw new DomainError(
        "NO_CONSENT",
        "The client has not agreed to be called back. Ask the client for consent and record it first.",
        409,
      );
  }

  /** What a caller hears first: language choice, and the TTY / relay-service notice. */
  menu() {
    const c = this.on();
    return { languages: c.languages, ttyNotice: c.ttyNotice };
  }

  /** The phone system reports an inbound call (service account). The caller is matched by keyed hash; staff see a masked name. */
  async inbound(
    p: Principal,
    input: unknown,
  ): Promise<{ callId: string; matched: boolean }> {
    const c = this.on();
    if (!this.can(p, "intake:call"))
      return this.deny(
        p,
        "call.inbound",
        "You do not have permission to report calls. Ask your agency administrator.",
      );
    const b = z
      .object({
        number: z.string().min(7).max(20),
        language: z.string().min(2).max(10).optional(),
        queue: z.string().max(60).optional(),
      })
      .strict()
      .parse(input);
    const lang = c.languages.some((l) => l.code === b.language)
      ? b.language!
      : c.languages[0].code;
    const h = callerHash(b.number)!;
    const pref = await one<{ case_ref: string }>(
      this.db,
      "SELECT case_ref FROM contact_preferences WHERE agency_id=$1 AND address_hash=$2 AND channel IN ('voice','sms') ORDER BY updated_at DESC LIMIT 1",
      [this.cfg.agencyId, h],
    );
    const cs = pref
      ? await one<{ id: string; review_no: string; data: string }>(
          this.db,
          "SELECT id, review_no, data FROM cases WHERE agency_id=$1 AND (review_no=$2 OR case_number=$2)",
          [this.cfg.agencyId, pref.case_ref],
        )
      : null;
    const callId = randomUUID();
    await this.db.query(
      "INSERT INTO call_records (id,agency_id,direction,caller_hash,case_id,language,queue) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        callId,
        this.cfg.agencyId,
        "inbound",
        h,
        cs?.id ?? null,
        lang,
        b.queue ?? null,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "call.inbound",
      resourceType: "call",
      resourceId: callId,
      outcome: "success",
      detail: { matched: !!cs, language: lang },
    });
    this.pop({
      type: "screen_pop",
      callId,
      caseId: cs?.id ?? null,
      reviewNo: cs?.review_no ?? null,
      name: cs ? maskName(JSON.parse(cs.data).face?.head) : null,
      language: lang,
      at: new Date().toISOString(),
    });
    return { callId, matched: !!cs };
  }

  private pop(e: PopEvent) {
    for (const s of this.sinks.get(this.cfg.agencyId) ?? []) {
      try {
        s(e);
      } catch {
        /* a closed connection is removed by its own close handler */
      }
    }
  }
  /** Staff screen subscription (server-sent events). Returns an unsubscribe function. */
  async subscribe(p: Principal, sink: Sink): Promise<() => void> {
    this.on();
    if (p.kind !== "human" || !this.can(p, "call:handle"))
      return this.deny(
        p,
        "call.subscribe",
        "You do not have permission to take calls. Ask your agency administrator.",
      );
    const set = this.sinks.get(this.cfg.agencyId) ?? new Set<Sink>();
    set.add(sink);
    this.sinks.set(this.cfg.agencyId, set);
    return () => {
      set.delete(sink);
    };
  }

  async answer(
    p: Principal,
    callId: string,
    recording: "given" | "declined" | "not_asked",
  ) {
    this.on();
    if (p.kind !== "human" || !this.can(p, "call:handle"))
      return this.deny(
        p,
        "call.answer",
        "You do not have permission to take calls. Ask your agency administrator.",
      );
    z.enum(["given", "declined", "not_asked"]).parse(recording);
    const r = await this.db.query(
      "UPDATE call_records SET status='answered', handled_by=$3, recording_consent=$4 WHERE id=$1 AND agency_id=$2 AND status='ringing' RETURNING id",
      [callId, this.cfg.agencyId, p.id, recording],
    );
    if (!r.rows.length)
      throw new DomainError("wrong_state", "Call is not ringing", 409);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "call.answer",
      resourceType: "call",
      resourceId: callId,
      outcome: "success",
      detail: { recording },
    });
  }
  /** Recording may only start if consent was given, or the state does not require all-party consent. */
  recordingAllowed(consent: "given" | "declined" | "not_asked"): boolean {
    const c = this.on();
    return (
      consent === "given" ||
      (consent === "not_asked" && !c.recordingRequiresAllPartyConsent)
    );
  }
  async complete(p: Principal, callId: string) {
    this.on();
    if (p.kind !== "human" || !this.can(p, "call:handle"))
      return this.deny(
        p,
        "call.complete",
        "You do not have permission to take calls. Ask your agency administrator.",
      );
    await this.db.query(
      "UPDATE call_records SET status='completed', ended_at=now() WHERE id=$1 AND agency_id=$2 AND status='answered' AND handled_by=$3",
      [callId, this.cfg.agencyId, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "call.complete",
      resourceType: "call",
      resourceId: callId,
      outcome: "success",
      detail: {},
    });
  }

  // ---- callback queue ----
  async requestCallback(
    p: Principal,
    input: unknown,
  ): Promise<{ id: string; dueAt: string }> {
    const c = this.on();
    if (p.kind !== "human" || !this.can(p, "call:handle"))
      return this.deny(
        p,
        "call.callback",
        "You do not have permission to take calls. Ask your agency administrator.",
      );
    const b = z
      .object({ caseId: z.string(), language: z.string().max(10).optional() })
      .strict()
      .parse(input);
    await mustReadCase(this.cases, p, b.caseId, "call.callback");
    await this.callbackConsent(b.caseId);
    const id = randomUUID(),
      due = new Date(Date.now() + c.callbackWithinHours * 3_600_000);
    await this.db.query(
      "INSERT INTO callback_requests (id,agency_id,case_id,language,due_at,created_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        id,
        this.cfg.agencyId,
        b.caseId,
        b.language ?? c.languages[0].code,
        due.toISOString(),
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "call.callback",
      resourceType: "call",
      resourceId: id,
      outcome: "success",
      detail: { caseId: b.caseId },
    });
    return { id, dueAt: due.toISOString() };
  }
  async callbacks(p: Principal) {
    this.on();
    if (p.kind !== "human" || !this.can(p, "call:handle"))
      return this.deny(
        p,
        "call.callbacks",
        "You do not have permission to take calls. Ask your agency administrator.",
      );
    return q(
      this.db,
      // Callbacks on cases the person cannot act on are left out before the row limit: the same rule as claim and finish, so no grade read.
      // The join also names the agency, so with no case filter (an agency-wide reader) a row can never show another agency's case.
      "SELECT r.id, c.review_no AS \"reviewNo\", r.language, r.due_at AS \"dueAt\", r.status, r.due_at < now() AS overdue FROM callback_requests r JOIN cases c ON c.id=r.case_id AND c.agency_id=r.agency_id WHERE r.agency_id=$1 AND r.status IN ('pending','claimed') AND ($2::text[] IS NULL OR r.case_id = ANY($2)) ORDER BY r.due_at LIMIT 200",
      [this.cfg.agencyId, await readableCaseIds(this.cases, p)],
    );
  }
  async claimCallback(p: Principal, id: string) {
    this.on();
    if (p.kind !== "human" || !this.can(p, "call:handle"))
      return this.deny(
        p,
        "call.claim",
        "You do not have permission to take calls. Ask your agency administrator.",
      );
    await this.mustSeeCallbackCase(p, id, "call.claim");
    const r = await this.db.query(
      "UPDATE callback_requests SET status='claimed', claimed_by=$3 WHERE id=$1 AND agency_id=$2 AND status='pending' RETURNING id",
      [id, this.cfg.agencyId, p.id],
    );
    if (!r.rows.length)
      throw new DomainError("wrong_state", "Already claimed or closed", 409);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "call.claim",
      resourceType: "call",
      resourceId: id,
      outcome: "success",
      detail: {},
    });
  }
  async finishCallback(p: Principal, id: string, outcome: string) {
    this.on();
    if (p.kind !== "human" || !this.can(p, "call:handle"))
      return this.deny(
        p,
        "call.finish",
        "You do not have permission to take calls. Ask your agency administrator.",
      );
    const o = z.string().trim().min(3).max(300).parse(outcome);
    await this.mustSeeCallbackCase(p, id, "call.finish");
    const r = await this.db.query<{ case_id: string }>(
      "UPDATE callback_requests SET status='done', outcome=$4 WHERE id=$1 AND agency_id=$2 AND status='claimed' AND claimed_by=$3 RETURNING case_id",
      [id, this.cfg.agencyId, p.id, o],
    );
    if (!r.rows.length)
      throw new DomainError(
        "wrong_state",
        "Claim it first, and only the person who claimed it can close it",
        409,
      );
    await this.db.query(
      "INSERT INTO contacts (id,agency_id,case_id,kind,outcome,by_user) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        randomUUID(),
        this.cfg.agencyId,
        r.rows[0].case_id,
        "Phone call",
        `Callback: ${o}`,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "call.finish",
      resourceType: "call",
      resourceId: id,
      outcome: "success",
      detail: {},
    });
  }
}
