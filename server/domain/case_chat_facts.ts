// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Holds facts proposed from the case chat and applies each to the case record only after the reviewer confirms it.
 * @see X-19.5; X-19.6
 * @module domain/case_chat_facts
 * @remarks
 * Data handled: household and member eligibility facts, contact notes and the reviewer's own words (Social Security numbers are replaced before storage); stored in case_chat_facts, which a decided row cannot change.
 * Access: reading and proposing need read access to the case; confirming needs the right to work the case, checked by the case service when it applies the fact.
 */
/**
 * Facts the reviewer states in the case chat. The chat only proposes; the reviewer who works the case confirms each fact, and only then
 * does it reach the case record (a contact, or a household or member fact in the eligibility block). A rejected fact changes nothing.
 * The chat itself never edits findings, computations or stages (X-19.6): the change is the reviewer's own confirmed act, made through the
 * case service, so its permission, version and audit checks apply unchanged.
 */
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import type {Principal} from '../policy/permissions.js';
import {loadRuleRecords} from '../rules/index.js';
import {DomainError} from './errors.js';
import type {CaseService} from './cases.js';

const Propose = z
  .object({
    caseId: z.string().min(1).max(80),
    exchangeId: z.string().max(80).optional(),
    kind: z.enum(['note', 'contact', 'household', 'member']),
    factKey: z.string().max(120).default(''),
    memberId: z.string().max(80).optional(),
    value: z.union([z.boolean(), z.number().finite(), z.string().max(1000)]),
    statement: z.string().trim().min(3).max(1000),
  })
  .strict();
const SSN = /\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/g;

export class CaseChatFactService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: CaseService,
  ) {}

  /** The household and member facts the eligibility rules read, taken from the stored rules so the list cannot drift. */
  async catalogue() {
    const keys = new Set<string>();
    for (const r of await loadRuleRecords(this.db))
      for (const i of r.inputs ?? [])
        if (i.startsWith('fact:hh.') || i.startsWith('fact:m.'))
          keys.add(i.slice(5));
    keys.delete('hh.countable_resources'); // computed from resources and vehicles, never typed
    return [...keys].sort().map(key => ({
      key,
      scope: key.startsWith('hh.') ? 'household' : 'member',
      label: key.replace(/^(hh|m)\./, '').replace(/_/g, ' '),
    }));
  }

  async propose(p: Principal, input: unknown) {
    const b = Propose.parse(input);
    if (p.kind !== 'human')
      throw new DomainError('forbidden', 'Only people can propose facts', 403);
    await this.cases.get(p, b.caseId); // who may read this case, audited
    if (b.kind === 'household' || b.kind === 'member') {
      const known = await this.catalogue();
      const want = b.kind === 'household' ? 'hh.' : 'm.';
      if (!b.factKey.startsWith(want) || !known.some(k => k.key === b.factKey))
        throw new DomainError(
          'unknown_fact',
          'That is not a fact the eligibility rules read. Pick one from the list.',
          400,
        );
      if (b.kind === 'member' && !b.memberId)
        throw new DomainError(
          'member_required',
          'Say which household member this is about',
          400,
        );
    }
    if (
      b.kind === 'contact' &&
      !(
        [
          'Phone call',
          'Email',
          'Interview',
          'Collateral contact',
          'Data match',
        ] as string[]
      ).includes(b.factKey)
    )
      throw new DomainError('bad_kind', 'Pick the type of contact', 400);
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO case_chat_facts (id,agency_id,case_id,exchange_id,kind,fact_key,member_id,value,statement,proposed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [
        id,
        this.cfg.agencyId,
        b.caseId,
        b.exchangeId ?? null,
        b.kind,
        b.factKey,
        b.memberId ?? null,
        JSON.stringify(b.value),
        b.statement.replace(SSN, '[number removed]'),
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'case.chat_fact.propose',
      resourceType: 'case',
      resourceId: b.caseId,
      outcome: 'success',
      detail: {id, kind: b.kind, factKey: b.factKey},
    });
    return {id};
  }

  async list(p: Principal, caseId: string) {
    await this.cases.get(p, caseId);
    return q(
      this.db,
      `SELECT f.id, f.kind, f.fact_key AS "factKey", f.member_id AS "memberId", f.value, f.statement, f.status, f.proposed_at AS "proposedAt", f.decided_at AS "decidedAt", f.decision_note AS "decisionNote",
      u.display_name AS "proposedBy", d.display_name AS "decidedBy"
      FROM case_chat_facts f JOIN users u ON u.id=f.proposed_by LEFT JOIN users d ON d.id=f.decided_by WHERE f.case_id=$1 AND f.agency_id=$2 ORDER BY f.proposed_at DESC`,
      [caseId, this.cfg.agencyId],
    );
  }

  /** Confirm applies the fact through the case service, then marks it confirmed. Reject only marks it. */
  async decide(p: Principal, id: string, accept: boolean, note: string) {
    const f = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      exchange_id: string | null;
      kind: 'note' | 'contact' | 'household' | 'member';
      fact_key: string;
      member_id: string | null;
      value: string;
      statement: string;
      status: 'proposed' | 'confirmed' | 'rejected';
      proposed_by: string;
      proposed_at: Date;
      decided_by: string | null;
      decided_at: Date | null;
      decision_note: string | null;
    }>(this.db, 'SELECT * FROM case_chat_facts WHERE id=$1 AND agency_id=$2', [
      id,
      this.cfg.agencyId,
    ]);
    if (!f) throw new DomainError('not_found', 'Fact not found', 404);
    if (f.status !== 'proposed')
      throw new DomainError(
        'already_decided',
        'This fact was already decided',
        409,
      );
    const value = JSON.parse(f.value);
    if (accept) {
      if (f.kind === 'contact')
        await this.cases.addContact(p, f.case_id, f.fact_key, String(value));
      else if (f.kind === 'household' || f.kind === 'member') {
        const c = await this.cases.get(p, f.case_id);
        const elig = c.data.sq.elig;
        if (!elig)
          throw new DomainError(
            'no_eligibility_block',
            'This case has no household facts recorded yet, so this fact has nowhere to go. Add the household facts on the case page first.',
            409,
          );
        const next = structuredClone(elig);
        if (f.kind === 'household') next.household[f.fact_key] = value;
        else {
          const m = next.members.find(x => x.id === f.member_id);
          if (!m)
            throw new DomainError(
              'no_member',
              'That household member is not on this case',
              409,
            );
          m.facts[f.fact_key] = value;
        }
        await this.cases.update(
          p,
          f.case_id,
          {sq: {...c.data.sq, elig: next}},
          c.summary.version,
        );
      }
    }
    await this.db.query(
      'UPDATE case_chat_facts SET status=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1',
      [id, accept ? 'confirmed' : 'rejected', p.id, note.slice(0, 300)],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: accept ? 'case.chat_fact.confirm' : 'case.chat_fact.reject',
      resourceType: 'case',
      resourceId: f.case_id,
      outcome: 'success',
      detail: {id, kind: f.kind, factKey: f.fact_key},
    });
  }
}
