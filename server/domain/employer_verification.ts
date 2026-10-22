// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Consent-based employer or payroll verification: a reviewer records the household member's consent, drafts the request from the State's own wording, logs that it was sent, and logs the answer. An answer with an amount is also kept as an employer-or-payroll verification on the income line. Nothing is sent from here.
 * @module domain/employer_verification
 * @see X-6.3
 * @remarks
 * Data handled: the consenting person's name, how and when consent was given, the employer's name, the request wording, and the amount the employer gave. Kept by case id as plain text; protection is case checks, the audit log and the database.
 * Access: case visibility to read; `doc:verify` as a person to record anything. Works only while the State has turned on consent-based verification. A request needs an active consent that has not run out. Denials are audited.
 */
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import type {Principal} from '../policy/permissions.js';
import {DomainError} from './errors.js';
import type {DocumentService} from './documents/service.js';

const Ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Consent = z
  .object({
    personName: z.string().trim().min(2).max(120),
    method: z.enum(['written', 'verbal', 'electronic']),
    givenOn: Ymd,
    expiresOn: Ymd.optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
const Withdraw = z.object({note: z.string().trim().min(3).max(500)}).strict();
const Draft = z
  .object({
    incomeId: z.string().min(1),
    consentId: z.string().min(1),
    employerName: z.string().trim().min(2).max(120),
  })
  .strict();
const Request = z
  .object({
    incomeId: z.string().min(1),
    consentId: z.string().min(1),
    employerName: z.string().trim().min(2).max(120),
    channel: z.enum(['mail', 'email', 'portal', 'phone']),
    sentOn: Ymd,
    letterBody: z.string().max(8000).optional(),
  })
  .strict();
const Response = z
  .object({
    answeredOn: Ymd,
    noAnswer: z.boolean().default(false),
    amountCents: z.number().int().min(0).max(100_000_000).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    b => !b.noAnswer || b.amountCents === null || b.amountCents === undefined,
    'A request with no answer cannot have an amount',
  );
const ymd = (v: unknown) =>
  (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10);

export class EmployerVerificationService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private docs: DocumentService,
    private today: () => string,
  ) {}
  private get t() {
    return this.cfg.agencyId;
  }
  private async need(
    p: Principal,
    caseId: string,
    action: string,
    write: boolean,
  ) {
    if (
      write &&
      !(p.kind === 'human' && this.docs.policy.has(p, 'doc:verify'))
    ) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action,
        resourceType: 'employer_verification',
        outcome: 'deny',
        detail: {reason: 'requires doc:verify as a person'},
      });
      throw new DomainError(
        'forbidden',
        'You do not have permission to do this (doc:verify)',
        403,
      );
    }
    await this.docs.caseFor(p, caseId, action);
  }
  private async settings() {
    return one<{offered: boolean; wording: string}>(
      this.db,
      'SELECT consent_verification_offered AS offered, consent_letter_wording AS wording FROM income_settings WHERE agency_id=$1',
      [this.t],
    );
  }
  private async offered() {
    if (!(await this.settings())?.offered)
      throw new DomainError(
        'not_offered',
        'Your State has not turned on consent-based employer verification. A State administrator turns it on under Document checks.',
        409,
      );
  }
  private async activeConsent(caseId: string, consentId: string) {
    const c = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      person_name: string;
      method: 'written' | 'verbal' | 'electronic';
      given_on: Date;
      expires_on: Date | null;
      status: 'active' | 'withdrawn';
      note: string | null;
      recorded_by: string;
      withdrawn_on: Date | null;
      withdrawn_by: string | null;
      created_at: Date;
    }>(
      this.db,
      'SELECT * FROM income_consents WHERE id=$1 AND agency_id=$2 AND case_id=$3',
      [consentId, this.t, caseId],
    );
    if (!c)
      throw new DomainError('not_found', 'Consent not found on this case', 404);
    if (c.status !== 'active')
      throw new DomainError(
        'no_consent',
        'That consent was withdrawn. Record a new consent before asking the employer.',
        409,
      );
    if (c.expires_on && ymd(c.expires_on) < this.today())
      throw new DomainError(
        'no_consent',
        'That consent has run out. Record a new consent before asking the employer.',
        409,
      );
    return c;
  }

  async forCase(p: Principal, caseId: string) {
    await this.need(p, caseId, 'employer.read', false);
    const consents = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      person_name: string;
      method: 'written' | 'verbal' | 'electronic';
      given_on: Date;
      expires_on: Date | null;
      status: 'active' | 'withdrawn';
      note: string | null;
      recorded_by: string;
      withdrawn_on: Date | null;
      withdrawn_by: string | null;
      created_at: Date;
    }>(
      this.db,
      'SELECT * FROM income_consents WHERE agency_id=$1 AND case_id=$2 ORDER BY created_at',
      [this.t, caseId],
    );
    const reqs = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      income_id: string;
      consent_id: string;
      employer_name: string;
      channel: 'mail' | 'email' | 'portal' | 'phone';
      letter_body: string | null;
      sent_on: Date;
      status: 'sent' | 'answered' | 'no_answer';
      answered_on: Date | null;
      response_amount_cents: number | null;
      response_note: string | null;
      recorded_by: string;
      answered_by: string | null;
      created_at: Date;
      income_label: string;
    }>(
      this.db,
      'SELECT r.*, s.label AS income_label FROM employer_requests r JOIN income_sources s ON s.id=r.income_id WHERE r.agency_id=$1 AND r.case_id=$2 ORDER BY r.created_at',
      [this.t, caseId],
    );
    return {
      offered: !!(await this.settings())?.offered,
      wordingSet: !!(await this.settings())?.wording?.trim(),
      consents: consents.map(c => ({
        id: c.id,
        personName: c.person_name,
        method: c.method,
        givenOn: ymd(c.given_on),
        expiresOn: c.expires_on ? ymd(c.expires_on) : null,
        status: c.status,
        expired: !!c.expires_on && ymd(c.expires_on) < this.today(),
        note: c.note,
        withdrawnOn: c.withdrawn_on ? ymd(c.withdrawn_on) : null,
      })),
      requests: reqs.map(r => ({
        id: r.id,
        incomeId: r.income_id,
        incomeLabel: r.income_label,
        consentId: r.consent_id,
        employerName: r.employer_name,
        channel: r.channel,
        sentOn: ymd(r.sent_on),
        status: r.status,
        answeredOn: r.answered_on ? ymd(r.answered_on) : null,
        responseAmountCents:
          r.response_amount_cents === null ||
          r.response_amount_cents === undefined
            ? null
            : Number(r.response_amount_cents),
        responseNote: r.response_note,
      })),
    };
  }
  async recordConsent(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, 'employer.consent', true);
    await this.offered();
    const b = Consent.parse(input);
    if (b.givenOn > this.today())
      throw new DomainError(
        'invalid',
        'The date consent was given cannot be in the future',
        422,
      );
    if (b.expiresOn && b.expiresOn < b.givenOn)
      throw new DomainError(
        'invalid',
        'Consent cannot run out before it was given',
        422,
      );
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO income_consents (id,agency_id,case_id,person_name,method,given_on,expires_on,note,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        id,
        this.t,
        caseId,
        b.personName,
        b.method,
        b.givenOn,
        b.expiresOn ?? null,
        b.note ?? null,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'employer.consent',
      resourceType: 'income_consent',
      resourceId: id,
      outcome: 'success',
      detail: {caseId, method: b.method, givenOn: b.givenOn},
    });
    return {id};
  }
  async withdrawConsent(
    p: Principal,
    caseId: string,
    consentId: string,
    input: unknown,
  ) {
    await this.need(p, caseId, 'employer.consent.withdraw', true);
    const b = Withdraw.parse(input);
    const r = await one<{id: string}>(
      this.db,
      "UPDATE income_consents SET status='withdrawn', withdrawn_on=$4, withdrawn_by=$5, note=COALESCE(note || ' | ', '') || $6 WHERE id=$1 AND agency_id=$2 AND case_id=$3 AND status='active' RETURNING id",
      [consentId, this.t, caseId, this.today(), p.id, 'Withdrawn: ' + b.note],
    );
    if (!r)
      throw new DomainError(
        'not_found',
        'No active consent with that id on this case',
        404,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'employer.consent.withdraw',
      resourceType: 'income_consent',
      resourceId: consentId,
      outcome: 'success',
      detail: {caseId},
    });
  }
  /** The State's wording with the names filled in. The wording is the State's; if it is empty there is nothing to draft from. Nothing is sent. */
  async draftLetter(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, 'employer.draft', true);
    await this.offered();
    const b = Draft.parse(input);
    const wording: string = (await this.settings())?.wording ?? '';
    if (!wording.trim())
      throw new DomainError(
        'wording_missing',
        'Enter the employer request wording under Document checks first. No wording is built in.',
        409,
      );
    const c = await this.activeConsent(caseId, b.consentId);
    const line = await one<{label: string}>(
      this.db,
      'SELECT label FROM income_sources WHERE id=$1 AND agency_id=$2 AND case_id=$3',
      [b.incomeId, this.t, caseId],
    );
    if (!line)
      throw new DomainError(
        'not_found',
        'Income line not found on this case',
        404,
      );
    const fill: Record<string, string> = {
      employer: b.employerName,
      person: c.person_name,
      income: line.label,
      date: this.today(),
      consent_date: ymd(c.given_on),
    };
    return {
      body: wording.replace(
        /\{(employer|person|income|date|consent_date)\}/g,
        (_, k: string) => fill[k]!,
      ),
    };
  }
  async logRequest(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, 'employer.request', true);
    await this.offered();
    const b = Request.parse(input);
    await this.activeConsent(caseId, b.consentId);
    if (
      !(await one<{x: number}>(
        this.db,
        'SELECT 1 AS x FROM income_sources WHERE id=$1 AND agency_id=$2 AND case_id=$3',
        [b.incomeId, this.t, caseId],
      ))
    )
      throw new DomainError(
        'not_found',
        'Income line not found on this case',
        404,
      );
    if (b.sentOn > this.today())
      throw new DomainError(
        'invalid',
        'The date sent cannot be in the future',
        422,
      );
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO employer_requests (id,agency_id,case_id,income_id,consent_id,employer_name,channel,letter_body,sent_on,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [
        id,
        this.t,
        caseId,
        b.incomeId,
        b.consentId,
        b.employerName,
        b.channel,
        b.letterBody ?? null,
        b.sentOn,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'employer.request',
      resourceType: 'employer_request',
      resourceId: id,
      outcome: 'success',
      detail: {caseId, channel: b.channel, sentOn: b.sentOn},
    });
    return {id};
  }
  /** Log the employer's answer. An answer with an amount is also kept as an employer-or-payroll verification, so it feeds the income flags. */
  async recordResponse(
    p: Principal,
    caseId: string,
    requestId: string,
    input: unknown,
  ) {
    await this.need(p, caseId, 'employer.response', true);
    const b = Response.parse(input);
    if (b.answeredOn > this.today())
      throw new DomainError(
        'invalid',
        'The date of the answer cannot be in the future',
        422,
      );
    const r = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      income_id: string;
      consent_id: string;
      employer_name: string;
      channel: 'mail' | 'email' | 'portal' | 'phone';
      letter_body: string | null;
      sent_on: Date;
      status: 'sent' | 'answered' | 'no_answer';
      answered_on: Date | null;
      response_amount_cents: number | null;
      response_note: string | null;
      recorded_by: string;
      answered_by: string | null;
      created_at: Date;
    }>(
      this.db,
      'SELECT * FROM employer_requests WHERE id=$1 AND agency_id=$2 AND case_id=$3',
      [requestId, this.t, caseId],
    );
    if (!r)
      throw new DomainError('not_found', 'Request not found on this case', 404);
    if (r.status !== 'sent')
      throw new DomainError(
        'already_answered',
        'This request already has an answer logged',
        409,
      );
    if (
      !b.noAnswer &&
      (b.amountCents === null || b.amountCents === undefined) &&
      !b.note
    )
      throw new DomainError(
        'invalid',
        'Enter the amount the employer gave, a note, or mark that there was no answer',
        422,
      );
    await this.db.transaction(async tx => {
      await tx.query(
        'UPDATE employer_requests SET status=$2, answered_on=$3, response_amount_cents=$4, response_note=$5, answered_by=$6 WHERE id=$1',
        [
          requestId,
          b.noAnswer ? 'no_answer' : 'answered',
          b.answeredOn,
          b.amountCents ?? null,
          b.note ?? null,
          p.id,
        ],
      );
      if (!b.noAnswer && b.amountCents !== null && b.amountCents !== undefined)
        await tx.query(
          "INSERT INTO income_verifications (id,agency_id,income_id,method,verified_on,matched_amount_cents,note,recorded_by) VALUES ($1,$2,$3,'employer_payroll',$4,$5,$6,$7)",
          [
            randomUUID(),
            this.t,
            r.income_id,
            b.answeredOn,
            b.amountCents,
            'From the employer request to ' + r.employer_name,
            p.id,
          ],
        );
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'employer.response',
      resourceType: 'employer_request',
      resourceId: requestId,
      outcome: 'success',
      detail: {
        caseId,
        noAnswer: b.noAnswer,
        hasAmount: b.amountCents !== null && b.amountCents !== undefined,
      },
    });
  }
}
