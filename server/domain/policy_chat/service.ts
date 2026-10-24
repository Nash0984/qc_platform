// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Policy chat service: answers a policy question from cited rule, source and manual-page passages plus values the rules engine computed for a case, optionally having a configured model word the answer after its output is checked. It names the parts of a question nothing covers, and refuses when the configured model engine fails. Every exchange is stored with its retention date and tied to the audit chain.
 * @module domain/policy_chat/service
 * @see X-10; X-10.5; X-19.12; X-19.14
 * @remarks
 * Data handled: the question and answer are stored in policy_chat_exchanges; SSN-like numbers in the question are replaced before use or storage; case figures are dollar amounts and codes only, with no names; a case is read only through the case service, which enforces visibility.
 * Access: any signed-in person while the chat is enabled; case questions need access to that case; `config:admin` turns the chat on or off; `audit:read` lists everyone's exchanges (others see their own).
 */
import {createHash, randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../../db/client.js';
import {one, q} from '../../db/client.js';
import type {AgencyConfig} from '../../config.js';
import type {Audit} from '../../audit/chain.js';
import {Policy, type Principal} from '../../policy/permissions.js';
import {loadRuleRecords, type RuleRecord} from '../../rules/index.js';
import {DomainError} from '../errors.js';
import {hostedProviders} from './anthropic.js';
import {
  checkModelOutput,
  providerFor,
  type ComputedFact,
  type ModelProvider,
  type Passage,
} from './provider.js';
import {
  CHUNK_LIMIT,
  citationFor,
  retrieve,
  ruleChunks,
  ruleIndex,
  sources,
  visibleTo,
  type Chunk,
} from './retrieval.js';
import {uncoveredParts} from './coverage.js';
import type {ManualService} from '../manual.js';
import type {CaseService} from '../cases.js';

const usd = (c: number) =>
  '$' + (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
const SSN = /\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/g;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const AskSchema = z
  .object({
    question: z.string().trim().min(3).max(1000),
    caseId: z.string().max(80).optional(),
    threadId: z.string().max(80).optional(),
    rulesInForceOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
  })
  .strict();
export const SWITCH_KEY = 'policy_chat';

export interface ChatAnswer {
  id: string;
  /** The conversation this exchange belongs to; send it back with the next question so a follow-up is read in context. */
  threadId: string;
  /** 'model' when a configured model worded the answer from the material below; 'retrieval_only' when no model is configured; 'no_answer' when the configured model engine failed,
   *  so nothing is shown in its place (X-19.12). The service writes no sentences of its own. */
  mode: 'retrieval_only' | 'model' | 'no_answer';
  /** Present only when a model composed it and it passed the checks. */
  answer: string | null;
  /** What the answer rests on: passages retrieved for the question and values the rules engine computed for the case. */
  passages: {
    id: string;
    label: string;
    text: string;
    citation: string;
    url?: string;
  }[];
  computed: ComputedFact[];
  /** X-19.12: the parts of the question that no rule, source or manual passage covers, in the words asked. Empty when every part is covered. */
  notCoveredBySources: string[];
  auditHead: string;
  provider: string;
  modelRejected?: string;
}
/** Sent to a streaming client as the work proceeds: the sources first (before any model call), then the finished answer. */
export type ChatEvent =
  | {
      type: 'sources';
      passages: ChatAnswer['passages'];
      computed: ComputedFact[];
    }
  | {type: 'answer'; answer: ChatAnswer};
type CaseReader = Pick<CaseService, 'get'>;

/**
 * Policy chat. The rules engine computes; stored rules and source text are retrieved and cited; a model, when one is configured, only words
 * the result and is checked before it is shown. Every exchange is kept unchangeable and tied to the audit chain and to the case it concerned.
 */
export class PolicyChatService {
  readonly policy: Policy;
  private provider: ModelProvider;
  private ruleCache?: {fp: string; rules: RuleRecord[]};
  /** Rule records, reloaded only when the table changes. The fingerprint (row count, latest update time) costs one small query; every write to a rule row sets updated_at, so a change on any server instance is seen on the next ask. */
  private async rules(): Promise<RuleRecord[]> {
    const f = await one<{n: number; m: string | null}>(
      this.db,
      'SELECT count(*)::int AS n, max(updated_at)::text AS m FROM rule_records',
      [],
    );
    const fp = `${f?.n}|${f?.m}`;
    if (this.ruleCache?.fp !== fp)
      this.ruleCache = {fp, rules: await loadRuleRecords(this.db)};
    return this.ruleCache.rules;
  }

  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: CaseReader,
    private today: () => string,
    providers: Record<string, () => ModelProvider> = {},
    private manual?: Pick<ManualService, 'chunksFor'>,
  ) {
    this.policy = new Policy(cfg);
    this.provider = providerFor(cfg.policyChat?.provider ?? 'placeholder', {
      ...hostedProviders(cfg.policyChat, cfg.outboundHosts),
      ...providers,
    });
  }

  async status() {
    const row = await one<{
      enabled: boolean;
      reason: string | null;
      changed_at: Date;
    }>(
      this.db,
      'SELECT enabled, reason, changed_at FROM feature_switches WHERE agency_id=$1 AND key=$2',
      [this.cfg.agencyId, SWITCH_KEY],
    );
    const configOn = this.cfg.policyChat?.enabled !== false;
    return {
      enabled: configOn && row?.enabled !== false,
      configEnabled: configOn,
      switchedOffReason: row && !row.enabled ? row.reason : null,
      provider: this.provider.id,
      modelConfigured: this.provider.configured(),
      available: Object.entries(hostedProviders(this.cfg.policyChat)).map(
        ([name, make]) => ({name, keyPresent: make().configured()}),
      ),
    };
  }

  /** X-10.5: the agency administrator can turn the chat off and on. A reason is required either way, and the change is audited. */
  async setSwitch(p: Principal, enabled: boolean, reason: string) {
    if (p.kind !== 'human' || !this.policy.has(p, 'config:admin')) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'policy_chat.switch',
        resourceType: 'policy_chat',
        outcome: 'deny',
        detail: {reason: 'no permission'},
      });
      throw new DomainError(
        'forbidden',
        'Only a system administrator can turn the policy chat on or off',
        403,
      );
    }
    if (reason.trim().length < 5)
      throw new DomainError(
        'reason_required',
        'Give a reason for the change',
        400,
      );
    await this.db.query(
      `INSERT INTO feature_switches (agency_id,key,enabled,reason,changed_by) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (agency_id,key) DO UPDATE SET enabled=$3, reason=$4, changed_by=$5, changed_at=now()`,
      [this.cfg.agencyId, SWITCH_KEY, enabled, reason.trim(), p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'policy_chat.switch',
      resourceType: 'policy_chat',
      outcome: 'success',
      detail: {enabled, reason: reason.trim()},
    });
    return this.status();
  }

  async ask(
    p: Principal,
    input: unknown,
    emit?: (e: ChatEvent) => void,
  ): Promise<ChatAnswer> {
    const b = AskSchema.parse(input);
    if (p.kind !== 'human')
      throw new DomainError(
        'forbidden',
        'Only people can use the policy chat',
        403,
      );
    const st = await this.status();
    if (!st.enabled) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'policy_chat.ask',
        resourceType: 'policy_chat',
        outcome: 'deny',
        detail: {reason: 'switched off'},
      });
      throw new DomainError('disabled', 'The policy chat is turned off', 503);
    }
    const question = b.question.replace(SSN, '[number removed]');
    let caseId = b.caseId;
    let earlier: string[] = [];
    if (b.threadId) {
      const t = await one<{
        id: string;
        user_id: string;
        case_id: string | null;
      }>(
        this.db,
        'SELECT id, user_id, case_id FROM policy_chat_threads WHERE id=$1 AND agency_id=$2',
        [b.threadId, this.cfg.agencyId],
      );
      if (!t || t.user_id !== p.id)
        throw new DomainError('not_found', 'Conversation not found', 404);
      caseId = t.case_id ?? caseId;
      earlier = (
        await q<{question: string}>(
          this.db,
          'SELECT question FROM policy_chat_exchanges WHERE thread_id=$1 ORDER BY created_at DESC LIMIT 4',
          [b.threadId],
        )
      )
        .map(r => r.question)
        .reverse();
    }
    let rulesInForceOn = b.rulesInForceOn ?? this.today();
    let computed: ComputedFact[] = [];
    let traceRuleIds: string[] = [];

    if (caseId) {
      const c = await this.cases.get(p, caseId); // enforces who may read this case, and audits the read
      rulesInForceOn = `${c.summary.sampleMonth}-01`;
      const V = c.variance;
      if (V) {
        const tol: number | null = c.toleranceCents;
        computed = [
          {
            id: `case:${caseId}:allotA`,
            label: 'Allotment the State authorized for the sample month',
            value:
              V.authorizedCents === null || V.authorizedCents === undefined
                ? 'not recorded yet'
                : usd(V.authorizedCents),
          },
          {
            id: `case:${caseId}:allotB`,
            label: 'Allotment from the QC figures',
            value: usd(V.b.allot),
          },
          {
            id: `case:${caseId}:amount`,
            label: 'Error amount',
            value: usd(V.amt),
          },
          {
            id: `case:${caseId}:tolerance`,
            label: 'Error tolerance threshold',
            value: tol === null ? 'not yet published by FNA' : usd(tol),
          },
          {
            id: `case:${caseId}:counts`,
            label: 'Counts toward the error rate',
            value:
              V.over === null ? 'cannot be decided' : V.over ? 'yes' : 'no',
          },
          {
            id: `case:${caseId}:item8`,
            label: 'FNS-380-1 Item 8 code',
            value: String(V.item8),
          },
        ];
        traceRuleIds = [
          ...new Set<string>((V.trace ?? []).map(t => t.id)),
        ].slice(0, 8);
      }
    }

    const rules = await this.rules();
    const forced: Passage[] = ruleChunks(
      rules.filter(r => traceRuleIds.includes(r.id)),
      rulesInForceOn,
      this.cfg.brand.jurisdictionId,
    ).map(c => ({
      id: c.id,
      label: `${c.label} - ${c.citation}`,
      text: c.text.slice(0, CHUNK_LIMIT),
    }));
    const found = retrieve(
      question,
      rules,
      rulesInForceOn,
      this.cfg.brand.jurisdictionId,
      this.cfg.policyChat?.maxPassages ?? 6,
      earlier.slice(-1).join(' '),
    );
    const max = this.cfg.policyChat?.maxPassages ?? 6;
    const manualHits: Chunk[] = this.manual
      ? await this.manual.chunksFor(question, Math.ceil(max / 2))
      : [];
    const fromManual: Passage[] = manualHits.map(c => ({
      id: c.id,
      label: `${c.label} - ${c.citation}`,
      text: c.text.slice(0, CHUNK_LIMIT),
    }));
    const passages = [
      ...forced,
      ...[...found, ...fromManual].filter(
        (f, i, all) =>
          !forced.some(x => x.id === f.id) &&
          all.findIndex(y => y.id === f.id) === i,
      ),
    ].slice(0, max + forced.length + fromManual.length);

    const shown = passages.map(x => ({
      ...x,
      ...(x.id.startsWith('manual:')
        ? {
            id: x.id,
            citation: manualHits.find(c => c.id === x.id)?.citation ?? x.id,
          }
        : citationFor(x.id, rules)),
    }));
    const manualMax = Math.max(1, Math.ceil(max / 2));
    const notCoveredBySources = await uncoveredParts(question, async part => [
      ...ruleIndex(rules, rulesInForceOn, this.cfg.brand.jurisdictionId)
        .search(part, max)
        .map(h => h.chunk),
      ...sources()
        .search(part, max * 8)
        .filter(h => visibleTo(h.chunk, this.cfg.brand.jurisdictionId))
        .slice(0, max)
        .map(h => h.chunk),
      ...(this.manual ? await this.manual.chunksFor(part, manualMax) : []),
    ]);
    emit?.({type: 'sources', passages: shown, computed});
    let answer: string | null = null;
    let mode: ChatAnswer['mode'] = 'retrieval_only';
    let modelRejected: string | undefined;

    if (this.provider.configured() && passages.length + computed.length > 0) {
      const input = {
        question,
        rulesInForceOn,
        passages,
        computed,
        earlier,
        notCoveredBySources,
      };
      try {
        const out = await this.provider.compose(input);
        const problem = checkModelOutput(out, input);
        if (problem) modelRejected = problem;
        else {
          answer = out.text;
          mode = 'model';
        }
      } catch (e) {
        // X-19.12: an engine error is a refusal. The sources alone are a weaker answer, so none are shown in its place.
        modelRejected = `provider error: ${String((e as {message?: unknown} | null)?.message ?? e).slice(0, 160)}`;
        mode = 'no_answer';
      }
    }
    const refused = mode === 'no_answer';

    const id = randomUUID();
    const threadId = b.threadId ?? randomUUID();
    if (!b.threadId)
      await this.db.query(
        'INSERT INTO policy_chat_threads (id,agency_id,user_id,case_id,title) VALUES ($1,$2,$3,$4,$5)',
        [
          threadId,
          this.cfg.agencyId,
          p.id,
          caseId ?? null,
          question.slice(0, 80),
        ],
      );
    const head =
      (
        await one<{hash: string}>(
          this.db,
          'SELECT hash FROM audit_log WHERE agency_id=$1 ORDER BY seq DESC LIMIT 1',
          [this.cfg.agencyId],
        )
      )?.hash ?? '0'.repeat(64);
    const computedJson = JSON.stringify(computed);
    const keepDays = this.cfg.policyChat?.keepDays;
    // X-19.14: the State's period, counted from the day asked. With no period set, no date, so the sweep never removes the exchange.
    const keepUntil =
      keepDays === undefined
        ? null
        : new Date(
            Date.parse(`${this.today()}T00:00:00Z`) + keepDays * 86_400_000,
          )
            .toISOString()
            .slice(0, 10);
    // The row keeps what reached the engine, even on a refusal, so a reviewer can rebuild the exchange.
    await this.db.query(
      `INSERT INTO policy_chat_exchanges (id,agency_id,asked_by,case_id,as_of,question,answer,mode,provider,model_rejected_reason,passages,computed,computed_hash,audit_head,thread_id,not_covered_by_sources,keep_until)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [
        id,
        this.cfg.agencyId,
        p.id,
        caseId ?? null,
        rulesInForceOn,
        question,
        answer,
        mode,
        this.provider.id,
        modelRejected ?? null,
        JSON.stringify(passages.map(x => ({id: x.id, label: x.label}))),
        computedJson,
        sha(computedJson),
        head,
        threadId,
        JSON.stringify(notCoveredBySources),
        keepUntil,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'policy_chat.ask',
      resourceType: caseId ? 'case' : 'policy_chat',
      resourceId: caseId ?? id,
      outcome: 'success',
      detail: {
        exchangeId: id,
        threadId,
        mode,
        provider: this.provider.id,
        passageIds: passages.map(x => x.id),
        computedHash: sha(computedJson),
        modelRejected: modelRejected ?? null,
        notCoveredBySources,
        keepDays: keepDays ?? null,
      },
    });
    const result: ChatAnswer = {
      id,
      threadId,
      mode,
      answer,
      passages: refused ? [] : shown,
      computed: refused ? [] : computed,
      notCoveredBySources,
      auditHead: head,
      provider: this.provider.id,
      modelRejected,
    };
    emit?.({type: 'answer', answer: result});
    return result;
  }

  /** X-10.1: the person's decision on an answer. Added, never changed; the newest decision is the current one. Only the person who asked can decide. */
  async decide(
    p: Principal,
    exchangeId: string,
    decision: unknown,
    note?: string,
  ) {
    const d = z.enum(['used', 'not_useful', 'wrong']).parse(decision);
    const ex = await one<{id: string; asked_by: string}>(
      this.db,
      'SELECT id, asked_by FROM policy_chat_exchanges WHERE id=$1 AND agency_id=$2',
      [exchangeId, this.cfg.agencyId],
    );
    if (!ex || ex.asked_by !== p.id)
      throw new DomainError('not_found', 'Answer not found', 404);
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO policy_chat_feedback (id,agency_id,exchange_id,user_id,decision,note) VALUES ($1,$2,$3,$4,$5,$6)',
      [id, this.cfg.agencyId, exchangeId, p.id, d, note?.slice(0, 500) ?? null],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'policy_chat.decision',
      resourceType: 'policy_chat',
      resourceId: exchangeId,
      outcome: 'success',
      detail: {exchangeId, decision: d},
    });
    return {id, exchangeId, decision: d};
  }

  /** Your conversations, newest first. */
  async threads(p: Principal) {
    return q(
      this.db,
      `SELECT t.id, t.title, t.case_id AS "caseId", t.created_at AS "startedAt", (SELECT max(e.created_at) FROM policy_chat_exchanges e WHERE e.thread_id=t.id) AS "lastAt"
      FROM policy_chat_threads t WHERE t.agency_id=$1 AND t.user_id=$2 ORDER BY 5 DESC NULLS LAST LIMIT 100`,
      [this.cfg.agencyId, p.id],
    );
  }

  /** One conversation with each answer's sources (as stored: id and label) and your current decision on it. */
  async thread(p: Principal, threadId: string) {
    const t = await one<{id: string; title: string; case_id: string | null}>(
      this.db,
      'SELECT id, title, case_id FROM policy_chat_threads WHERE id=$1 AND agency_id=$2 AND user_id=$3',
      [threadId, this.cfg.agencyId, p.id],
    );
    if (!t) throw new DomainError('not_found', 'Conversation not found', 404);
    const rows = await q<{
      id: string;
      question: string;
      rulesInForceOn: string;
      answer: string | null;
      mode: 'retrieval_only' | 'model' | 'no_answer';
      provider: string;
      passages: string;
      computed: string;
      not_covered_by_sources: string;
      auditHead: string;
      at: Date;
      decision: 'used' | 'not_useful' | 'wrong' | null;
    }>(
      this.db,
      `SELECT e.id, e.question, e.as_of AS "rulesInForceOn", e.answer, e.mode, e.provider, e.passages, e.computed, e.not_covered_by_sources, e.audit_head AS "auditHead", e.created_at AS "at",
      (SELECT f.decision FROM policy_chat_feedback f WHERE f.exchange_id=e.id AND f.user_id=$2 ORDER BY f.created_at DESC, f.id DESC LIMIT 1) AS decision
      FROM policy_chat_exchanges e WHERE e.thread_id=$1 ORDER BY e.created_at, e.id`,
      [threadId, p.id],
    );
    const rules = await this.rules();
    const textFor = (id: string, rulesInForceOn: string): string | undefined =>
      (id.startsWith('src:')
        ? sources().chunks
        : ruleIndex(rules, rulesInForceOn, this.cfg.brand.jurisdictionId).chunks
      ).find(c => c.id === id)?.text;
    return {
      id: t.id,
      title: t.title,
      caseId: t.case_id,
      // A refused answer shows nothing in its place, now or later (X-19.12); the stored row still holds what reached the engine.
      exchanges: rows.map(r => ({
        ...r,
        passages:
          r.mode === 'no_answer'
            ? []
            : (JSON.parse(r.passages) as ChatAnswer['passages']).map(x => ({
                ...x,
                ...citationFor(x.id, rules),
                text: textFor(x.id, r.rulesInForceOn),
              })),
        computed: r.mode === 'no_answer' ? [] : JSON.parse(r.computed),
        notCoveredBySources: JSON.parse(r.not_covered_by_sources),
      })),
    };
  }

  /** A person sees their own exchanges; an auditor sees all of them. */
  async list(p: Principal, caseId?: string) {
    const all = this.policy.has(p, 'audit:read');
    return q(
      this.db,
      `SELECT id, asked_by AS "askedBy", case_id AS "caseId", as_of AS "rulesInForceOn", question, answer, mode, provider, model_rejected_reason AS "modelRejected", not_covered_by_sources AS "notCoveredBySources", computed_hash AS "computedHash", audit_head AS "auditHead", to_char(keep_until, 'YYYY-MM-DD') AS "keepUntil", hold AS "hold", hold_reason AS "holdReason", created_at AS "at"
      FROM policy_chat_exchanges WHERE agency_id=$1 AND ($2::boolean OR asked_by=$3) AND ($4::text IS NULL OR case_id=$4) ORDER BY created_at DESC LIMIT 200`,
      [this.cfg.agencyId, all, p.id, caseId ?? null],
    );
  }
}
