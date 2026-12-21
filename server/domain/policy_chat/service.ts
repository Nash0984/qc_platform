// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Policy chat service: answers a policy question from cited rule, source and manual-page passages plus values the rules engine computed for a case, optionally having a configured model word the answer after its output is checked. It names the parts of a question nothing covers, and refuses when the configured model engine fails. Every exchange is stored with its retention date and tied to the audit chain before validated answer text is streamed.
 * @module domain/policy_chat/service
 * @see X-10; X-10.5; X-19.12; X-19.14
 * @remarks
 * Data handled: the question and answer are stored in policy_chat_exchanges; SSN-like numbers in the question are replaced before use or storage; case figures are dollar amounts and codes only, with no names; a case is read only through the case service, which enforces visibility.
 * Access: any signed-in person while the chat is enabled; case questions need access to that case; `config:admin` turns the chat on or off; `audit:read` lists everyone's exchanges (others see their own).
 */
import { usd } from "../lines.js";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../../db/client.js";
import { one, q } from "../../db/client.js";
import type { AgencyConfig } from "../../config.js";
import type { Audit } from "../../audit/chain.js";
import {
  Policy,
  readableCaseIds,
  type Principal,
} from "../../policy/permissions.js";
import { loadRuleRecords, type RuleRecord } from "../../rules/index.js";
import { DomainError } from "../errors.js";
import { hostedProviders } from "./anthropic.js";
import {
  LLM_ASSISTANCE_SWITCH,
  llmAssistanceEnabled,
} from "../llm/settings.js";
import {
  checkModelOutput,
  providerFor,
  type ComputedFact,
  type ModelProvider,
} from "./provider.js";
import {
  citationFor,
  quoteChunk,
  retrieve,
  ruleChunk,
  ruleChunks,
  ruleIndex,
  sources,
  visibleTo,
  type CitedPassage,
  type Chunk,
} from "./retrieval.js";
import { uncoveredParts } from "./coverage.js";
import type { ManualService } from "../manual.js";
import type { CaseService } from "../cases.js";
import type { EligibilityAdvice } from "../case_eligibility.js";
import { HOUSEHOLD_ROOT, MEMBER_ROOT } from "../eligibility.js";

const SSN = /\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/g;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function* answerChunks(answer: string, size = 72): Generator<string> {
  const characters = Array.from(answer);
  for (let offset = 0; offset < characters.length; offset += size)
    yield characters.slice(offset, offset + size).join("");
}
const AskSchema = z
  .object({
    question: z.string().trim().min(3).max(1000),
    caseId: z.string().max(80).optional(),
    threadId: z.string().max(80).optional(),
    rulesInForceOn: z.iso.date().optional(),
    intent: z.literal("eligibility_advisory").optional(),
  })
  .strict();
export const SWITCH_KEY = "policy_chat";

export interface ChatAnswer {
  id: string;
  /** The conversation this exchange belongs to; send it back with the next question so a follow-up is read in context. */
  threadId: string;
  rulesInForceOn: string;
  /** 'model' when a configured model worded the answer from the material below; 'retrieval_only' when no model is configured; 'no_answer' when the configured model engine failed,
   *  so nothing is shown in its place (X-19.12). The service writes no sentences of its own. */
  mode: "retrieval_only" | "model" | "no_answer";
  /** Present only when a model composed it and it passed the checks. */
  answer: string | null;
  /** What the answer rests on: passages retrieved for the question and values the rules engine computed for the case. */
  passages: CitedPassage[];
  computed: ComputedFact[];
  /** X-19.12: the parts of the question that no rule, source or manual passage covers, in the words asked. Empty when every part is covered. */
  notCoveredBySources: string[];
  auditHead: string;
  provider: string;
  modelRejected?: string;
}
/** Sent to a streaming client: sources first, then only checked and recorded answer text, followed by its audit-linked record. */
export type ChatEvent =
  | {
      type: "sources";
      rulesInForceOn: string;
      passages: ChatAnswer["passages"];
      computed: ComputedFact[];
    }
  | { type: "answer_delta"; text: string }
  | { type: "answer"; answer: ChatAnswer };
type CaseReader = Pick<
  CaseService,
  "get" | "requireCaseRead" | "eligibilityAdvisory"
>;

/** What one question carries through the steps of an answer. */
interface Asked {
  question: string;
  caseId?: string;
  earlier: string[];
  rulesInForceOn: string;
  computed: ComputedFact[];
  eligibilityAdvice?: EligibilityAdvice;
  eligibilityRequested?: boolean;
}
/** The passages an answer rests on, as sent to the model and as shown with citations. */
interface Found {
  passages: CitedPassage[];
  notCoveredBySources: string[];
}
interface Worded {
  answer: string | null;
  mode: ChatAnswer["mode"];
  modelRejected?: string;
}
type Variance = NonNullable<Awaited<ReturnType<CaseReader["get"]>>["variance"]>;

/** Case state and solver evidence included with the values the chat may explain. */
function caseFigures(
  caseId: string,
  V: Variance,
  tol: number | null,
  state: {
    stage: number;
    stageName: string;
    version: number;
    disposition: string | null;
  },
): ComputedFact[] {
  const counts = V.over === null ? "cannot be decided" : V.over ? "yes" : "no";
  const figures: ComputedFact[] = [
    {
      id: `case:${caseId}:allotA`,
      label: "Allotment the agency authorized for the sample month",
      value:
        V.authorizedCents === null || V.authorizedCents === undefined
          ? "not recorded yet"
          : usd(V.authorizedCents),
    },
    {
      id: `case:${caseId}:allotB`,
      label: "Allotment from the QC figures",
      value: usd(V.b.allot),
    },
    { id: `case:${caseId}:amount`, label: "Error amount", value: usd(V.amt) },
    {
      id: `case:${caseId}:tolerance`,
      label: "Error tolerance threshold",
      value: tol === null ? "not yet published by FNA" : usd(tol),
    },
    {
      id: `case:${caseId}:counts`,
      label: "Counts toward the error rate",
      value: counts,
    },
    {
      id: `case:${caseId}:item8`,
      label: "FNS-380-1 Item 8 code",
      value: String(V.item8),
    },
    {
      id: `case:${caseId}:workflow-state`,
      label: "Current QC workflow state; the model must not change it",
      value: `${state.stageName} (stage ${state.stage})`,
    },
    {
      id: `case:${caseId}:record-version`,
      label: "Case record version read by the rules engine",
      value: String(state.version),
    },
    {
      id: `case:${caseId}:disposition`,
      label: "Recorded case disposition",
      value: state.disposition ?? "not recorded",
    },
  ];
  for (const rule of V.trace) {
    figures.push({
      id: `case:${caseId}:engine-rule:${rule.id}`,
      label: `Rules-engine trace: ${rule.title}`,
      value: `${rule.id} = ${JSON.stringify(rule.value)}; ${rule.jurisdiction}; effective from ${rule.effectiveFrom}; ${rule.citation}`,
    });
  }
  return figures;
}

/**
 * Policy chat. The rules engine computes; stored rules and source text are retrieved and cited; a model, when one is configured, only words
 * the result and is checked before it is shown. Every exchange is kept unchangeable and tied to the audit chain and to the case it concerned.
 */
export class PolicyChatService {
  readonly policy: Policy;
  private provider: ModelProvider;
  private ruleCache?: { fp: string; rules: RuleRecord[] };
  /** Rule records, reloaded only when the table changes. The fingerprint (row count, latest update time) costs one small query; every write to a rule row sets updated_at, so a change on any server instance is seen on the next ask. */
  private async rules(): Promise<RuleRecord[]> {
    const f = await one<{ n: number; m: string | null }>(
      this.db,
      "SELECT count(*)::int AS n, max(updated_at)::text AS m FROM rule_records",
      [],
    );
    const fp = `${f?.n}|${f?.m}`;
    if (this.ruleCache?.fp !== fp)
      this.ruleCache = { fp, rules: await loadRuleRecords(this.db) };
    return this.ruleCache.rules;
  }

  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: CaseReader,
    private today: () => string,
    providers: Record<string, () => ModelProvider> = {},
    private manual?: Pick<ManualService, "chunksFor">,
  ) {
    this.policy = new Policy(cfg);
    this.provider = providerFor(cfg.policyChat?.provider ?? "placeholder", {
      ...hostedProviders(cfg.policyChat, cfg.outboundHosts),
      ...providers,
    });
  }

  async status(p?: Principal) {
    const row = await one<{
      enabled: boolean;
      reason: string | null;
      changed_at: Date;
    }>(
      this.db,
      "SELECT enabled, reason, changed_at FROM feature_switches WHERE agency_id=$1 AND key=$2",
      [this.cfg.agencyId, SWITCH_KEY],
    );
    const configOn = this.cfg.policyChat?.enabled !== false;
    return {
      enabled: configOn && row?.enabled !== false,
      configEnabled: configOn,
      switchedOffReason: row && !row.enabled ? row.reason : null,
      llmEnabled: await llmAssistanceEnabled(this.db, this.cfg.agencyId),
      canManageLlm:
        !!p && p.kind === "human" && this.policy.has(p, "config:admin"),
      provider: this.provider.id,
      modelConfigured: this.provider.configured(),
      available: Object.entries(hostedProviders(this.cfg.policyChat)).map(
        ([name, make]) => ({ name, keyPresent: make().configured() }),
      ),
    };
  }

  /** The agency administrator can disable model wording without disabling rule evaluation or source retrieval. */
  async setLlmSwitch(p: Principal, enabled: boolean, reason: string) {
    if (p.kind !== "human" || !this.policy.has(p, "config:admin")) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "llm.assistance.switch",
        resourceType: "llm_assistance",
        outcome: "deny",
        detail: { reason: "no permission" },
      });
      throw new DomainError(
        "forbidden",
        "Only an agency administrator can change language-model assistance.",
        403,
      );
    }
    if (reason.trim().length < 5)
      throw new DomainError(
        "reason_required",
        "Give a reason for the change",
        400,
      );
    await this.db.query(
      `INSERT INTO feature_switches (agency_id,key,enabled,reason,changed_by) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (agency_id,key) DO UPDATE SET enabled=$3, reason=$4, changed_by=$5, changed_at=now()`,
      [this.cfg.agencyId, LLM_ASSISTANCE_SWITCH, enabled, reason.trim(), p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "llm.assistance.switch",
      resourceType: "llm_assistance",
      outcome: "success",
      detail: { enabled, reason: reason.trim() },
    });
    return this.status(p);
  }

  /** X-10.5: the agency administrator can turn the chat off and on. A reason is required either way, and the change is audited. */
  async setSwitch(p: Principal, enabled: boolean, reason: string) {
    if (p.kind !== "human" || !this.policy.has(p, "config:admin")) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "policy_chat.switch",
        resourceType: "policy_chat",
        outcome: "deny",
        detail: { reason: "no permission" },
      });
      throw new DomainError(
        "forbidden",
        "Only an agency administrator can turn the policy chat on or off. Ask one to make this change.",
        403,
      );
    }
    if (reason.trim().length < 5)
      throw new DomainError(
        "reason_required",
        "Give a reason for the change",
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
      action: "policy_chat.switch",
      resourceType: "policy_chat",
      outcome: "success",
      detail: { enabled, reason: reason.trim() },
    });
    return this.status();
  }

  async ask(
    p: Principal,
    input: unknown,
    emit?: (e: ChatEvent) => void | Promise<void>,
  ): Promise<ChatAnswer> {
    const b = AskSchema.parse(input);
    await this.mayAsk(p);
    const question = b.question.replace(SSN, "[number removed]");
    const thread = await this.threadContext(p, b.threadId);
    if (b.threadId && b.caseId && b.caseId !== thread.caseId)
      throw new DomainError(
        "case_mismatch",
        "Start a new conversation to choose a different case.",
        409,
      );
    const caseId = thread.caseId ?? b.caseId;
    if (b.intent && !caseId)
      throw new DomainError(
        "case_required",
        "Choose a case before requesting an eligibility calculation.",
        400,
      );
    const advisory =
      b.intent && caseId
        ? await this.cases.eligibilityAdvisory(p, caseId)
        : undefined;
    const facts =
      caseId && !advisory ? await this.caseFacts(p, caseId) : undefined;
    const presentation = advisory
      ? this.advisoryFigures(caseId!, advisory)
      : undefined;
    const asked: Asked = {
      question,
      caseId,
      earlier: thread.earlier,
      rulesInForceOn:
        advisory?.rulesInForceOn ??
        facts?.rulesInForceOn ??
        b.rulesInForceOn ??
        this.today(),
      computed: presentation?.computed ?? facts?.computed ?? [],
      eligibilityRequested: !!advisory,
      ...(advisory?.status === "calculated"
        ? { eligibilityAdvice: advisory.advice }
        : {}),
    };
    const found =
      presentation?.found ??
      (await this.material(asked, facts?.traceRuleIds ?? []));
    await emit?.({
      type: "sources",
      rulesInForceOn: asked.rulesInForceOn,
      passages: found.passages,
      computed: asked.computed,
    });
    // An eligibility calculation is returned directly; case facts and advice
    // never go to a model, and missing evidence cannot become a model answer.
    const worded: Worded = advisory
      ? { answer: null, mode: "retrieval_only" }
      : await this.word(asked, found, !!emit);
    const refused = worded.mode === "no_answer";
    const kept = await this.keep(p, b.threadId, asked, found, worded);
    const result: ChatAnswer = {
      id: kept.id,
      threadId: kept.threadId,
      rulesInForceOn: asked.rulesInForceOn,
      mode: worded.mode,
      answer: worded.answer,
      passages: refused ? [] : found.passages,
      computed: refused ? [] : asked.computed,
      notCoveredBySources: found.notCoveredBySources,
      auditHead: kept.head,
      provider: advisory ? "rules-engine" : this.provider.id,
      modelRejected: worded.modelRejected,
    };
    if (worded.mode === "model" && worded.answer) {
      for (const text of answerChunks(worded.answer))
        await emit?.({ type: "answer_delta", text });
    }
    await emit?.({ type: "answer", answer: result });
    return result;
  }

  private advisoryFigures(
    caseId: string,
    advisory: Awaited<ReturnType<CaseService["eligibilityAdvisory"]>>,
  ) {
    const fact = (key: string, label: string, value: string) => ({
      id: `case:${caseId}:eligibility-${key}`,
      label,
      value,
    });
    if (advisory.status !== "calculated")
      return {
        computed: [fact("gap", "No eligibility result", advisory.message)],
        found: { passages: [], notCoveredBySources: [] },
      };
    const calculation = advisory.advice.calculation;
    if (calculation.kind === "program_rules") {
      const { rules, jurisdictions } = calculation;
      const checks = calculation.result.sourceAxioms;
      const checkedIds = new Set(checks.map((check) => check.ruleId));
      return {
        computed: [
          fact(
            "scope",
            `${calculation.program} QC rule checks`,
            "Independent rule checks only; no combined eligibility decision or benefit amount was calculated.",
          ),
          ...checks.map((check) =>
            fact(
              check.ruleId,
              check.title,
              check.status === "verified"
                ? `Predicate ${check.result ? "satisfied" : "not satisfied"}. ${check.limitation}`
                : `${check.status}: ${check.missingFacts?.join(", ") ?? check.limitation}`,
            ),
          ),
          ...(!checks.length
            ? [
                fact(
                  "gap",
                  "No applicable rule checks",
                  "No active boolean rules matched this program, jurisdiction, and date. No result was inferred.",
                ),
              ]
            : []),
        ],
        found: {
          passages: rules
            .filter((rule) => checkedIds.has(rule.id))
            .map((rule) =>
              quoteChunk(
                ruleChunk(
                  rule,
                  jurisdictions.find((j) => j.id === rule.jurisdiction)?.name ??
                    rule.jurisdiction,
                ),
              ),
            ),
          notCoveredBySources: [],
        },
      };
    }
    const { result, jurisdictions, rules } = calculation;
    const exact = new Map<string, RuleRecord>();
    for (const rule of rules) if (!exact.has(rule.id)) exact.set(rule.id, rule);
    const ids = new Set([
      ...result.eligibility!.householdFailed,
      ...result.eligibility!.members.flatMap((m) => m.failed),
      HOUSEHOLD_ROOT,
      MEMBER_ROOT,
      "snap.eligible",
      "snap.gross_fail",
      "snap.net_fail",
      "snap.elig.hh.resources_ok",
    ]);
    const passages = [...ids].flatMap((id) => {
      const rule = exact.get(id);
      return rule
        ? [
            quoteChunk(
              ruleChunk(
                rule,
                jurisdictions.find((j) => j.id === rule.jurisdiction)?.name ??
                  rule.jurisdiction,
              ),
            ),
          ]
        : [];
    });
    return {
      computed: [
        fact(
          "result",
          "Advisory SNAP calculation — not a decision",
          result.elig
            ? "Meets the evaluated requirements"
            : "Does not meet the evaluated requirements",
        ),
        fact(
          "resources",
          "Countable resources",
          usd(result.eligibility!.countableResources),
        ),
        fact(
          "allotment",
          "Calculated sample-month allotment",
          usd(result.allot),
        ),
        ...(result.reason
          ? [fact("reason", "Calculation reason", result.reason)]
          : []),
      ],
      found: { passages, notCoveredBySources: [] },
    };
  }

  /** Only a person may ask, and only while the chat is on; a refusal while it is off is audited. */
  private async mayAsk(p: Principal): Promise<void> {
    if (p.kind !== "human")
      throw new DomainError(
        "forbidden",
        "Only people can use the policy chat",
        403,
      );
    if ((await this.status()).enabled) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "policy_chat.ask",
      resourceType: "policy_chat",
      outcome: "deny",
      detail: { reason: "switched off" },
    });
    throw new DomainError("disabled", "The policy chat is turned off", 503);
  }

  /** A follow-up: the conversation's case and its last four questions, oldest first. Only the person who started it may continue it. */
  private async threadContext(
    p: Principal,
    threadId: string | undefined,
  ): Promise<{ caseId?: string; earlier: string[] }> {
    if (!threadId) return { earlier: [] };
    const t = await one<{
      id: string;
      user_id: string;
      case_id: string | null;
    }>(
      this.db,
      "SELECT id, user_id, case_id FROM policy_chat_threads WHERE id=$1 AND agency_id=$2",
      [threadId, this.cfg.agencyId],
    );
    if (!t || t.user_id !== p.id)
      throw new DomainError("not_found", "Conversation not found", 404);
    if (t.case_id) await this.cases.requireCaseRead(p, t.case_id);
    const earlier = (
      await q<{ question: string }>(
        this.db,
        "SELECT question FROM policy_chat_exchanges WHERE thread_id=$1 ORDER BY created_at DESC LIMIT 4",
        [threadId],
      )
    )
      .map((r) => r.question)
      .reverse();
    return { caseId: t.case_id ?? undefined, earlier };
  }

  /** Permission-check and audit the case read; supply its current workflow state, version, figures, and solver trace. */
  private async caseFacts(p: Principal, caseId: string) {
    const c = await this.cases.get(p, caseId); // enforces who may read this case, and audits the read
    const V = c.variance;
    return {
      rulesInForceOn: `${c.summary.sampleMonth}-01`,
      computed: V
        ? caseFigures(caseId, V, c.toleranceCents, {
            stage: c.summary.stage,
            stageName: c.summary.stageName,
            version: c.summary.version,
            disposition: c.summary.disposition,
          })
        : [
            {
              id: `case:${caseId}:workflow-state`,
              label: "Current QC workflow state; the model must not change it",
              value: `${c.summary.stageName} (stage ${c.summary.stage})`,
            },
            {
              id: `case:${caseId}:record-version`,
              label: "Case record version read by the rules engine",
              value: String(c.summary.version),
            },
            {
              id: `case:${caseId}:disposition`,
              label: "Recorded case disposition",
              value: c.summary.disposition ?? "not recorded",
            },
          ],
      traceRuleIds: V
        ? [...new Set<string>((V.trace ?? []).map((t) => t.id))].slice(0, 8)
        : [],
    };
  }

  /** The passages an answer may rest on (trace rules first, then retrieved rules and manual pages), how each is cited, and the parts of the question nothing covers. */
  private async material(asked: Asked, traceRuleIds: string[]): Promise<Found> {
    const { question, rulesInForceOn } = asked;
    const jurisdiction = this.cfg.brand.jurisdictionId;
    const max = this.cfg.policyChat?.maxPassages ?? 6;
    const rules = await this.rules();
    const forced = ruleChunks(
      rules.filter((r) => traceRuleIds.includes(r.id)),
      rulesInForceOn,
      jurisdiction,
    ).map(quoteChunk);
    const found = retrieve(
      question,
      rules,
      rulesInForceOn,
      jurisdiction,
      max,
      asked.earlier.slice(-1).join(" "),
    );
    const manualHits: Chunk[] = this.manual
      ? await this.manual.chunksFor(
          question,
          Math.ceil(max / 2),
          rulesInForceOn,
        )
      : [];
    const fromManual = manualHits.map(quoteChunk);
    const passages = [
      ...forced,
      ...[...found, ...fromManual].filter(
        (f, i, all) =>
          !forced.some((x) => x.id === f.id) &&
          all.findIndex((y) => y.id === f.id) === i,
      ),
    ].slice(0, max + forced.length + fromManual.length);
    const notCoveredBySources = await this.uncovered(question, rules, asked);
    return { passages, notCoveredBySources };
  }

  /** X-19.12: the parts of the question no rule, source or manual passage covers. */
  private uncovered(
    question: string,
    rules: RuleRecord[],
    asked: Asked,
  ): Promise<string[]> {
    const jurisdiction = this.cfg.brand.jurisdictionId;
    const max = this.cfg.policyChat?.maxPassages ?? 6;
    const manualMax = Math.max(1, Math.ceil(max / 2));
    return uncoveredParts(question, async (part) => [
      ...ruleIndex(rules, asked.rulesInForceOn, jurisdiction)
        .search(part, max)
        .map((h) => h.chunk),
      ...sources()
        .search(part, max * 8)
        .filter((h) => visibleTo(h.chunk, jurisdiction))
        .slice(0, max)
        .map((h) => h.chunk),
      ...(this.manual
        ? await this.manual.chunksFor(part, manualMax, asked.rulesInForceOn)
        : []),
    ]);
  }

  /** Has the configured model word the answer, and checks its output. With no model, or nothing to rest on, the answer is the sources alone. */
  private async word(
    asked: Asked,
    found: Found,
    stream = false,
  ): Promise<Worded> {
    const { passages, notCoveredBySources } = found;
    if (
      !(await llmAssistanceEnabled(this.db, this.cfg.agencyId)) ||
      !this.provider.configured() ||
      passages.length + asked.computed.length === 0
    )
      return { answer: null, mode: "retrieval_only" };
    const input = {
      question: asked.question,
      rulesInForceOn: asked.rulesInForceOn,
      passages: passages.map(({ id, label, text, authority }) => ({
        id,
        label: authority
          ? `${label} — ${authority.effectiveFrom ? `effective from ${authority.effectiveFrom}` : "effective date not recorded (reference only)"}`
          : `${label} — reference text; effective date not verified here`,
        text,
      })),
      computed: asked.computed,
      earlier: asked.earlier,
      notCoveredBySources,
    };
    try {
      const out =
        stream && this.provider.composeStream
          ? await this.provider.composeStream(input)
          : await this.provider.compose(input);
      const problem = checkModelOutput(out, input);
      return problem
        ? { answer: null, mode: "retrieval_only", modelRejected: problem }
        : { answer: out.text, mode: "model" };
    } catch (e) {
      // X-19.12: an engine error is a refusal. The sources alone are a weaker answer, so none are shown in its place.
      return {
        answer: null,
        mode: "no_answer",
        modelRejected: `provider error: ${String((e as { message?: unknown } | null)?.message ?? e).slice(0, 160)}`,
      };
    }
  }

  /** X-19.14: the State's period, counted from the day asked. With no period set, no date, so the sweep never removes the exchange. */
  private keepUntil(): string | null {
    const keepDays = this.cfg.policyChat?.keepDays;
    if (keepDays === undefined) return null;
    return new Date(
      Date.parse(`${this.today()}T00:00:00Z`) + keepDays * 86_400_000,
    )
      .toISOString()
      .slice(0, 10);
  }

  /** Stores the exchange (and a new conversation for a first question), tied to the current audit head, and audits it. */
  private async keep(
    p: Principal,
    threadIdIn: string | undefined,
    asked: Asked,
    found: Found,
    worded: Worded,
  ): Promise<{ id: string; threadId: string; head: string }> {
    const { question, caseId, rulesInForceOn, computed } = asked;
    const { passages, notCoveredBySources } = found;
    const { answer, mode, modelRejected } = worded;
    const id = randomUUID();
    const threadId = threadIdIn ?? randomUUID();
    const provider = asked.eligibilityRequested
      ? "rules-engine"
      : this.provider.id;
    const { head, notify } = await this.db.transaction(async (tx) => {
      if (!threadIdIn)
        await tx.query(
          "INSERT INTO policy_chat_threads (id,agency_id,user_id,case_id,title) VALUES ($1,$2,$3,$4,$5)",
          [
            threadId,
            this.cfg.agencyId,
            p.id,
            caseId ?? null,
            question.slice(0, 80),
          ],
        );
      const computedJson = JSON.stringify(computed);
      const {
        hash: head,
        prevHash,
        notify,
      } = await this.audit.appendInWithHash(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "policy_chat.ask",
        resourceType: caseId ? "case" : "policy_chat",
        resourceId: caseId ?? id,
        outcome: "success",
        detail: {
          exchangeId: id,
          threadId,
          mode,
          provider,
          passageIds: passages.map((x) => x.id),
          computedHash: sha(computedJson),
          modelRejected: modelRejected ?? null,
          notCoveredBySources,
          keepDays: this.cfg.policyChat?.keepDays ?? null,
          ...(asked.eligibilityAdvice
            ? {
                eligibilityCalculationHash:
                  asked.eligibilityAdvice.calculationHash,
                caseVersion: asked.eligibilityAdvice.caseVersion,
                verificationId: asked.eligibilityAdvice.verification.id,
              }
            : {}),
        },
      });
      // The row and event commit together; save the predecessor chosen under the chain lock.
      await tx.query(
        `INSERT INTO policy_chat_exchanges (id,agency_id,asked_by,case_id,as_of,question,answer,mode,provider,model_rejected_reason,passages,computed,computed_hash,audit_head,thread_id,not_covered_by_sources,keep_until,eligibility_advice)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18::jsonb)`,
        [
          id,
          this.cfg.agencyId,
          p.id,
          caseId ?? null,
          rulesInForceOn,
          question,
          answer,
          mode,
          provider,
          modelRejected ?? null,
          JSON.stringify(passages),
          computedJson,
          sha(computedJson),
          prevHash,
          threadId,
          JSON.stringify(notCoveredBySources),
          this.keepUntil(),
          asked.eligibilityAdvice
            ? JSON.stringify(asked.eligibilityAdvice)
            : null,
        ],
      );
      return { head, notify };
    });
    notify();
    return { id, threadId, head };
  }

  /** X-10.1: the person's decision on an answer. Added, never changed; the newest decision is the current one. Only the person who asked can decide. */
  async decide(
    p: Principal,
    exchangeId: string,
    decision: unknown,
    note?: string,
  ) {
    const d = z.enum(["used", "not_useful", "wrong"]).parse(decision);
    const ex = await one<{
      id: string;
      asked_by: string;
      case_id: string | null;
    }>(
      this.db,
      "SELECT id, asked_by, case_id FROM policy_chat_exchanges WHERE id=$1 AND agency_id=$2",
      [exchangeId, this.cfg.agencyId],
    );
    if (p.kind !== "human" || !ex || ex.asked_by !== p.id)
      throw new DomainError("not_found", "Answer not found", 404);
    if (ex.case_id) await this.cases.requireCaseRead(p, ex.case_id);
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO policy_chat_feedback (id,agency_id,exchange_id,user_id,decision,note) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, this.cfg.agencyId, exchangeId, p.id, d, note?.slice(0, 500) ?? null],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "policy_chat.decision",
      resourceType: "policy_chat",
      resourceId: exchangeId,
      outcome: "success",
      detail: { exchangeId, decision: d },
    });
    return { id, exchangeId, decision: d };
  }

  /** Your conversations, newest first. */
  async threads(p: Principal) {
    const allowed = await this.readable(p);
    return q(
      this.db,
      `SELECT t.id, t.title, t.case_id AS "caseId", t.created_at AS "startedAt", (SELECT max(e.created_at) FROM policy_chat_exchanges e WHERE e.thread_id=t.id) AS "lastAt"
      FROM policy_chat_threads t WHERE t.agency_id=$1 AND t.user_id=$2 AND
      (t.case_id IS NULL OR $3::text[] IS NULL OR t.case_id=ANY($3)) ORDER BY 5 DESC NULLS LAST LIMIT 100`,
      [this.cfg.agencyId, p.id, allowed],
    );
  }

  /** One conversation with its saved source excerpts and your current decision on each answer. */
  async thread(p: Principal, threadId: string) {
    const t = await one<{ id: string; title: string; case_id: string | null }>(
      this.db,
      "SELECT id, title, case_id FROM policy_chat_threads WHERE id=$1 AND agency_id=$2 AND user_id=$3",
      [threadId, this.cfg.agencyId, p.id],
    );
    if (!t) throw new DomainError("not_found", "Conversation not found", 404);
    if (t.case_id) await this.cases.requireCaseRead(p, t.case_id);
    const rows = await q<{
      id: string;
      question: string;
      rulesInForceOn: string;
      answer: string | null;
      mode: "retrieval_only" | "model" | "no_answer";
      provider: string;
      passages: string;
      computed: string;
      not_covered_by_sources: string;
      auditHead: string;
      at: Date;
      decision: "used" | "not_useful" | "wrong" | null;
    }>(
      this.db,
      `SELECT e.id, e.question, e.as_of::text AS "rulesInForceOn", e.answer, e.mode, e.provider, e.passages, e.computed, e.not_covered_by_sources, e.audit_head AS "auditHead", e.created_at AS "at",
      (SELECT f.decision FROM policy_chat_feedback f WHERE f.exchange_id=e.id AND f.user_id=$2 ORDER BY f.created_at DESC, f.id DESC LIMIT 1) AS decision
      FROM policy_chat_exchanges e WHERE e.thread_id=$1 ORDER BY e.created_at, e.id`,
      [threadId, p.id],
    );
    const auditHashByExchange = await this.auditHashes(rows.map((r) => r.id));
    type SavedPassage = Pick<CitedPassage, "id" | "label"> &
      Partial<Omit<CitedPassage, "id" | "label">>;
    const isSnapshot = (x: SavedPassage): x is CitedPassage =>
      typeof x.text === "string" && typeof x.citation === "string";
    const exchanges = rows.map((r) => ({
      ...r,
      passages:
        r.mode === "no_answer"
          ? []
          : (JSON.parse(r.passages) as SavedPassage[]),
      computed: r.mode === "no_answer" ? [] : JSON.parse(r.computed),
      notCoveredBySources: JSON.parse(r.not_covered_by_sources),
    }));
    // Older records only kept ids and labels; preserve their existing lookup.
    // New records remain readable even when a source changes or is withdrawn.
    const rules = exchanges.some((r) => r.passages.some((x) => !isSnapshot(x)))
      ? await this.rules()
      : [];
    const textFor = (id: string, rulesInForceOn: string): string | undefined =>
      (id.startsWith("src:")
        ? sources().chunks
        : ruleIndex(rules, rulesInForceOn, this.cfg.brand.jurisdictionId).chunks
      ).find((c) => c.id === id)?.text;
    return {
      id: t.id,
      title: t.title,
      caseId: t.case_id,
      // A refused answer shows nothing in its place, now or later (X-19.12); the stored row still holds what reached the engine.
      exchanges: exchanges.map((r) => ({
        ...r,
        // Older exchanges store the prior chain head. Show the actual linked
        // ask-event hash when it exists, and never label the prior hash as the entry.
        auditHead: auditHashByExchange.get(r.id) ?? null,
        passages: r.passages.map((x) =>
          isSnapshot(x)
            ? x
            : {
                ...x,
                ...citationFor(x.id, rules),
                text: textFor(x.id, r.rulesInForceOn),
              },
        ),
      })),
    };
  }

  /** A person sees their own exchanges; an auditor sees all of them. */
  async list(p: Principal, caseId?: string) {
    const all = this.policy.has(p, "audit:read");
    const allowed = all ? null : await this.readable(p);
    const exchanges = await q<{
      id: string;
      askedBy: string;
      caseId: string | null;
      rulesInForceOn: string;
      question: string;
      answer: string | null;
      mode: string;
      provider: string;
      modelRejected: string | null;
      notCoveredBySources: string;
      computedHash: string;
      keepUntil: string | null;
      hold: boolean;
      holdReason: string | null;
      at: Date;
    }>(
      this.db,
      `SELECT e.id, e.asked_by AS "askedBy", e.case_id AS "caseId", e.as_of AS "rulesInForceOn", e.question, e.answer, e.mode, e.provider, e.model_rejected_reason AS "modelRejected", e.not_covered_by_sources AS "notCoveredBySources", e.computed_hash AS "computedHash",
      to_char(e.keep_until, 'YYYY-MM-DD') AS "keepUntil", e.hold AS "hold", e.hold_reason AS "holdReason", e.created_at AS "at"
      FROM policy_chat_exchanges e WHERE e.agency_id=$1 AND ($2::boolean OR e.asked_by=$3) AND ($4::text IS NULL OR e.case_id=$4)
      AND (e.case_id IS NULL OR $5::text[] IS NULL OR e.case_id=ANY($5)) ORDER BY e.created_at DESC LIMIT 200`,
      [this.cfg.agencyId, all, p.id, caseId ?? null, allowed],
    );
    const auditHashByExchange = await this.auditHashes(
      exchanges.map((exchange) => exchange.id),
    );
    return exchanges.map((exchange) => ({
      ...exchange,
      auditHead: auditHashByExchange.get(exchange.id) ?? null,
    }));
  }

  /** Resolve exact ask-event hashes in one bounded query for conversation history and audit views. */
  private async auditHashes(
    exchangeIds: string[],
  ): Promise<Map<string, string>> {
    if (!exchangeIds.length) return new Map();
    const rows = await q<{ exchangeId: string; hash: string }>(
      this.db,
      `SELECT detail::jsonb->>'exchangeId' AS "exchangeId", hash
       FROM audit_log
       WHERE agency_id=$1 AND action='policy_chat.ask'
       AND detail::jsonb->>'exchangeId'=ANY($2::text[])`,
      [this.cfg.agencyId, exchangeIds],
    );
    return new Map(rows.map((row) => [row.exchangeId, row.hash]));
  }

  private readable(p: Principal) {
    return readableCaseIds(
      { db: this.db, agencyId: this.cfg.agencyId, policy: this.policy },
      p,
    );
  }
}
