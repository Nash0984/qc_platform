// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Policy chat service: answers a policy question from cited rule, source and manual-page passages plus values the rules engine computed for a case, optionally having a configured model word the answer after its output is checked. Every exchange is stored and tied to the audit chain.
 * @module domain/policyChat/service
 * @see X-10; X-10.5
 * @remarks
 * Data handled: the question and answer are stored in policy_chat_exchanges; SSN-like numbers in the question are replaced before use or storage; case figures are dollar amounts and codes only, with no names; a case is read only through the case service, which enforces visibility.
 * Access: any signed-in person while the chat is enabled; case questions need access to that case; `config:admin` turns the chat on or off; `audit:read` lists everyone's exchanges (others see their own).
 */
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../../db/client.js';
import { one, q } from '../../db/client.js';
import type { TenantConfig } from '../../config.js';
import type { Audit } from '../../audit/chain.js';
import { Policy, type Principal } from '../../policy/permissions.js';
import { loadRuleRecords } from '../../rules/index.js';
import { DomainError } from '../errors.js';
import { checkModelOutput, providerFor, type ComputedFact, type ModelProvider, type Passage } from './provider.js';
import { citationFor, retrieve, ruleChunks, type Chunk } from './retrieval.js';
import type { ManualService } from '../manual.js';

const usd = (c: number) => '$' + (c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2));
const SSN = /\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/g;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const AskSchema = z.object({
  question: z.string().trim().min(3).max(1000),
  caseId: z.string().max(80).optional(),
  asOf: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).strict();
export const SWITCH_KEY = 'policy_chat';

export interface ChatAnswer {
  id: string;
  /** 'model' when a configured model worded the answer from the material below; 'retrieval_only' when no model did. The service writes no sentences of its own. */
  mode: 'retrieval_only' | 'model';
  /** Present only when a model composed it and it passed the checks. */
  answer: string | null;
  /** What the answer rests on: passages retrieved for the question and values the rules engine computed for the case. */
  passages: { id: string; label: string; text: string; citation: string; url?: string }[];
  computed: ComputedFact[];
  auditHead: string; provider: string; modelRejected?: string;
}
type CaseReader = { get(p: Principal, id: string): Promise<any> };

/**
 * Policy chat. The rules engine computes; stored rules and source text are retrieved and cited; a model, when one is configured, only words
 * the result and is checked before it is shown. Every exchange is kept unchangeable and tied to the audit chain and to the case it concerned.
 */
export class PolicyChatService {
  readonly policy: Policy; private provider: ModelProvider;
  constructor(private db: Db, private cfg: TenantConfig, private audit: Audit, private cases: CaseReader, private today: () => string, providers: Record<string, () => ModelProvider> = {}, private manual?: Pick<ManualService, 'chunksFor'>) {
    this.policy = new Policy(cfg); this.provider = providerFor(cfg.policyChat?.provider ?? 'placeholder', providers);
  }

  async status() {
    const row = await one<any>(this.db, 'SELECT enabled, reason, changed_at FROM feature_switches WHERE tenant_id=$1 AND key=$2', [this.cfg.tenantId, SWITCH_KEY]);
    const configOn = this.cfg.policyChat?.enabled !== false;
    return { enabled: configOn && row?.enabled !== false, configEnabled: configOn, switchedOffReason: row && !row.enabled ? row.reason : null, provider: this.provider.id, modelConfigured: this.provider.configured() };
  }

  /** X-10.5: the tenant administrator can turn the chat off and on. A reason is required either way, and the change is audited. */
  async setSwitch(p: Principal, enabled: boolean, reason: string) {
    if (p.kind !== 'human' || !this.policy.has(p, 'config:admin')) {
      await this.audit.append({ actorId: p.id, actorRoles: p.roles, action: 'policy_chat.switch', resourceType: 'policy_chat', outcome: 'deny', detail: { reason: 'no permission' } });
      throw new DomainError('forbidden', 'Only a system administrator can turn the policy chat on or off', 403);
    }
    if (reason.trim().length < 5) throw new DomainError('reason_required', 'Give a reason for the change', 400);
    await this.db.query(`INSERT INTO feature_switches (tenant_id,key,enabled,reason,changed_by) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (tenant_id,key) DO UPDATE SET enabled=$3, reason=$4, changed_by=$5, changed_at=now()`, [this.cfg.tenantId, SWITCH_KEY, enabled, reason.trim(), p.id]);
    await this.audit.append({ actorId: p.id, actorRoles: p.roles, action: 'policy_chat.switch', resourceType: 'policy_chat', outcome: 'success', detail: { enabled, reason: reason.trim() } });
    return this.status();
  }

  async ask(p: Principal, input: unknown): Promise<ChatAnswer> {
    const b = AskSchema.parse(input);
    if (p.kind !== 'human') throw new DomainError('forbidden', 'Only people can use the policy chat', 403);
    const st = await this.status();
    if (!st.enabled) {
      await this.audit.append({ actorId: p.id, actorRoles: p.roles, action: 'policy_chat.ask', resourceType: 'policy_chat', outcome: 'deny', detail: { reason: 'switched off' } });
      throw new DomainError('disabled', 'The policy chat is turned off', 503);
    }
    const question = b.question.replace(SSN, '[number removed]');
    let asOf = b.asOf ?? this.today();
    let computed: ComputedFact[] = []; let traceRuleIds: string[] = [];

    if (b.caseId) {
      const c = await this.cases.get(p, b.caseId); // enforces who may read this case, and audits the read
      asOf = `${c.summary.sampleMonth}-01`;
      const V = c.variance;
      if (V) {
        const tol: number | null = c.toleranceCents;
        computed = [
          { id: `case:${b.caseId}:allotA`, label: 'Allotment, computation A', value: usd(V.a.allot) },
          { id: `case:${b.caseId}:allotB`, label: 'Allotment, computation B', value: usd(V.b.allot) },
          { id: `case:${b.caseId}:amount`, label: 'Error amount', value: usd(V.amt) },
          { id: `case:${b.caseId}:tolerance`, label: 'Error tolerance threshold', value: tol === null ? 'not yet published by FNA' : usd(tol) },
          { id: `case:${b.caseId}:counts`, label: 'Counts toward the error rate', value: V.over === null ? 'cannot be decided' : V.over ? 'yes' : 'no' },
          { id: `case:${b.caseId}:item8`, label: 'FNS-380-1 Item 8 code', value: String(V.item8) },
        ];
        traceRuleIds = [...new Set<string>((V.trace ?? []).map((t: any) => t.id))].slice(0, 8);
            }
    }

    const rules = await loadRuleRecords(this.db);
    const forced: Passage[] = ruleChunks(rules.filter((r) => traceRuleIds.includes(r.id)), asOf, this.cfg.brand.stateCode).map((c) => ({ id: c.id, label: `${c.label} - ${c.citation}`, text: c.text.slice(0, 900) }));
    const found = retrieve(question, rules, asOf, this.cfg.brand.stateCode, this.cfg.policyChat?.maxPassages ?? 6);
    const max = this.cfg.policyChat?.maxPassages ?? 6;
    const manualHits: Chunk[] = this.manual ? await this.manual.chunksFor(question, Math.ceil(max / 2)) : [];
    const fromManual: Passage[] = manualHits.map((c) => ({ id: c.id, label: `${c.label} - ${c.citation}`, text: c.text.slice(0, 900) }));
    const passages = [...forced, ...[...found, ...fromManual].filter((f, i, all) => !forced.some((x) => x.id === f.id) && all.findIndex((y) => y.id === f.id) === i)].slice(0, max + forced.length + fromManual.length);

    let answer: string | null = null; let mode: ChatAnswer['mode'] = 'retrieval_only';
    let cites = passages.map((x) => x.id); let modelRejected: string | undefined;

    if (this.provider.configured() && passages.length + computed.length > 0) {
      const input = { question, asOf, passages, computed };
      try {
        const out = await this.provider.compose(input);
        const problem = checkModelOutput(out, input);
        if (problem) modelRejected = problem; else { answer = out.text; mode = 'model'; cites = out.cites; }
      } catch (e: any) { modelRejected = `provider error: ${String(e?.message ?? e).slice(0, 160)}`; }
    }

    const id = randomUUID();
    const head = (await one<{ hash: string }>(this.db, 'SELECT hash FROM audit_log WHERE tenant_id=$1 ORDER BY seq DESC LIMIT 1', [this.cfg.tenantId]))?.hash ?? '0'.repeat(64);
    const shown = passages.map((x) => ({ ...x, ...(x.id.startsWith('manual:') ? { id: x.id, citation: manualHits.find((c) => c.id === x.id)?.citation ?? x.id } : citationFor(x.id, rules)) }));
    const computedJson = JSON.stringify(computed);
    await this.db.query(`INSERT INTO policy_chat_exchanges (id,tenant_id,asked_by,case_id,as_of,question,answer,mode,provider,model_rejected_reason,passages,computed,computed_hash,audit_head)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [id, this.cfg.tenantId, p.id, b.caseId ?? null, asOf, question, answer, mode, this.provider.id, modelRejected ?? null, JSON.stringify(passages.map((x) => ({ id: x.id, label: x.label }))), computedJson, sha(computedJson), head]);
    await this.audit.append({ actorId: p.id, actorRoles: p.roles, action: 'policy_chat.ask', resourceType: b.caseId ? 'case' : 'policy_chat', resourceId: b.caseId ?? id, outcome: 'success',
      detail: { exchangeId: id, mode, provider: this.provider.id, passageIds: passages.map((x) => x.id), computedHash: sha(computedJson), modelRejected: modelRejected ?? null } });
    return { id, mode, answer, passages: shown, computed, auditHead: head, provider: this.provider.id, modelRejected };
  }

  /** A person sees their own exchanges; an auditor sees all of them. */
  async list(p: Principal, caseId?: string) {
    const all = this.policy.has(p, 'audit:read');
    return q(this.db, `SELECT id, asked_by AS "askedBy", case_id AS "caseId", as_of AS "asOf", question, answer, mode, provider, model_rejected_reason AS "modelRejected", computed_hash AS "computedHash", audit_head AS "auditHead", created_at AS "at"
      FROM policy_chat_exchanges WHERE tenant_id=$1 AND ($2::boolean OR asked_by=$3) AND ($4::text IS NULL OR case_id=$4) ORDER BY created_at DESC LIMIT 200`, [this.cfg.tenantId, all, p.id, caseId ?? null]);
  }
}
