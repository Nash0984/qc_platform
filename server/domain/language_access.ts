// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Language access for letters and the other channels: the State's languages and their taglines, titled legal wording sections (each with a source), the reading-grade limit, an editable plain-language word list (empty until the State enters it), household language choices with where each came from, and interpreter requests (booked through the State's service when one is set; otherwise recorded for a person to book) with the State's own editable lists of help types, places and steps.
 * @module domain/language_access
 * @see X-11.1, X-13.1, X-13.2, X-13.5
 * @remarks
 * Data handled: household spoken and written language and interpreter needs, stored by case id as plain text; protection is case checks, the audit log and the database, not encryption here. Legal wording is State-entered text; nothing is shipped. An interpreter request sends only the language, type of help, place and date to the State's booking service (none by default), and the booking reference and result are kept with the request and on the case's contact log.
 * Access: `language:manage` to change languages, wording, the reading limit, the word list and the interpreter lists; `letter:send`, `call:handle` or `language:manage` to record language choices and request interpreters; `letter:send`, `letter:edit`, `letter:approve`, `call:handle` or `language:manage` to view. A household's choices and interpreter requests also need the case itself (Policy.canReadCase): read only to view, and without a grade read to record or change; requests on cases the person cannot see are left out of the list, and each refusal is logged against the case.
 */
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import {type CaseRef, Policy, type Principal} from '../policy/permissions.js';
import {DomainError} from './errors.js';
import {gradeLevel} from './reading_level.js';
import {LANGUAGE_LIBRARY} from './language_library.js';
import {bookInterpreter} from './interpreter_vendor.js';

const LangCode = z
  .string()
  .regex(
    /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/,
    'Use a language code such as en, es or zh-Hans',
  );
const LanguageInput = z
  .object({
    label: z.string().trim().min(2).max(60),
    tagline: z.string().trim().max(2000),
    sourceNote: z.string().trim().max(300).optional(),
    enabled: z.boolean(),
    rtl: z.boolean().default(false),
  })
  .strict();
const SectionInput = z
  .object({
    title: z.string().trim().min(2).max(120),
    content: z.string().trim().min(2).max(8000),
    source: z
      .string()
      .trim()
      .min(3, 'Say where this wording came from')
      .max(300),
    sortOrder: z.number().int().min(0).max(999).default(0),
    enabled: z.boolean().default(true),
  })
  .strict();
const SectionKey = z
  .string()
  .regex(
    /^[a-z][a-z0-9_]{1,40}$/,
    'Use lowercase letters, numbers and underscores',
  );
const TermInput = z
  .object({
    plain: z.string().trim().min(1).max(120),
    enabled: z.boolean().default(true),
  })
  .strict();
const PrefInput = z
  .object({
    spokenLanguage: LangCode.nullable().optional(),
    writtenLanguage: LangCode.nullable().optional(),
    needsInterpreter: z.boolean().default(false),
    source: z.enum(['self_reported', 'state_system', 'worker_entered']),
  })
  .strict();
/** Built-in interpreter choices. They go in on first use; the State then edits labels, order and whether each can be picked. */
const OPTION_SEEDS: Record<
  'service_type' | 'context' | 'status',
  [string, string][]
> = {
  service_type: [
    ['phone', 'Phone'],
    ['video', 'Video'],
    ['in_person', 'In person'],
    ['document', 'Written translation'],
  ],
  context: [
    ['interview', 'Interview'],
    ['hearing', 'Hearing'],
    ['call', 'Call'],
    ['other', 'Other'],
  ],
  status: [
    ['requested', 'Requested'],
    ['confirmed', 'Confirmed'],
    ['completed', 'Done'],
    ['cancelled', 'Cancelled'],
    ['no_show', 'No-show'],
  ],
};
/** Choices the program itself relies on: a new request starts as "requested" and a hearing asks for the "hearing" context. They can be renamed but not switched off. */
const LOCKED = new Set(['status:requested', 'context:hearing']);
const OptionKind = z.enum(['service_type', 'context', 'status']);
const OptionCode = z
  .string()
  .regex(
    /^[a-z][a-z0-9_]{1,30}$/,
    'Use lowercase letters, numbers and underscores',
  );
const OptionInput = z
  .object({
    label: z.string().trim().min(2).max(60),
    enabled: z.boolean().default(true),
    sortOrder: z.number().int().min(0).max(999).default(0),
  })
  .strict();
const RequestInput = z
  .object({
    caseId: z.string().optional(),
    language: LangCode,
    serviceType: z.string().min(2).max(31),
    context: z.string().min(2).max(31),
    neededOn: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    note: z.string().trim().max(500).optional(),
  })
  .strict();

/** The case columns Policy.canReadCase needs. */
const CASE_REF =
  'SELECT c.id, c.reviewer_id, c.office, c.stage, c.cleared_by, c.transmitted_at, u.supervisor_id AS reviewer_supervisor_id, u.grade AS reviewer_grade FROM cases c LEFT JOIN users u ON u.id=c.reviewer_id';
const NO_CASE =
  'We could not find that case. Check the case link and try again.';
const NO_REQUEST =
  'We could not find that interpreter request. Refresh the list and try again.';
const CASE_DENIED =
  'You cannot see this case. Ask your supervisor to assign it to you if you need to work on it.';
/** Passed by callers that only read, so a grade read (DQ-1) counts for them. */
const REVIEW = {review: true} as const;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class LanguageAccessService {
  readonly policy: Policy;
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
      resourceType: 'language_access',
      resourceId: undefined,
      outcome: 'deny',
      detail: {reason: why},
    });
    throw new DomainError('forbidden', why, 403);
  }
  private log(
    p: Principal,
    action: string,
    id: string | undefined,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'language_access',
      resourceId: id,
      outcome: 'success',
      detail,
    });
  }
  private canManage(p: Principal) {
    return p.kind === 'human' && this.policy.has(p, 'language:manage');
  }
  private canView(p: Principal) {
    return (
      p.kind === 'human' &&
      (this.policy.has(p, 'language:manage') ||
        this.policy.has(p, 'letter:send') ||
        this.policy.has(p, 'letter:edit') ||
        this.policy.has(p, 'letter:approve') ||
        this.policy.has(p, 'call:handle'))
    );
  }

  /** Loads the case and checks the person may see it (Policy.canReadCase): read only with `REVIEW`, or to act on it without. A refusal is logged against the case. */
  private async mustSeeCase(
    p: Principal,
    caseId: string,
    action: string,
    opts: {review?: boolean} = {},
  ): Promise<void> {
    const c = await one<CaseRef>(
      this.db,
      `${CASE_REF} WHERE c.id=$1 AND c.agency_id=$2`,
      [caseId, this.cfg.agencyId],
    );
    if (!c) throw new DomainError('not_found', NO_CASE, 404);
    const d = this.policy.canReadCase(p, c, opts);
    if (d.allow) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'case',
      resourceId: caseId,
      outcome: 'deny',
      detail: {reason: d.reason, rule: d.rule},
    });
    throw new DomainError('forbidden', CASE_DENIED, 403);
  }
  /** An interpreter request tied to a case may be changed only by someone who may act on that case. */
  private async mustSeeRequestCase(p: Principal, id: string, action: string) {
    const r = await one<{case_id: string | null}>(
      this.db,
      'SELECT case_id FROM interpreter_requests WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError('not_found', NO_REQUEST, 404);
    if (r.case_id) await this.mustSeeCase(p, r.case_id, action);
  }
  /** Keeps the requests the person may see: those with no case, and those on a case they may read. */
  private async visibleRequests<T extends {caseId: string | null}>(
    p: Principal,
    rows: T[],
  ): Promise<T[]> {
    const ids = [...new Set(rows.map(r => r.caseId).filter(x => x !== null))];
    const refs = await q<CaseRef>(
      this.db,
      `${CASE_REF} WHERE c.agency_id=$1 AND c.id = ANY($2)`,
      [this.cfg.agencyId, ids],
    );
    const seen = new Set(
      refs
        .filter(c => this.policy.canReadCase(p, c, REVIEW).allow)
        .map(c => c.id),
    );
    return rows.filter(r => r.caseId === null || seen.has(r.caseId));
  }

  /** The names a State can pick languages from. Names only; the State enters its own legal wording. */
  library() {
    return LANGUAGE_LIBRARY;
  }

  // ---- languages ----
  async row(language: string) {
    const r = await one<{
      agency_id: string;
      language: string;
      label: string;
      tagline: string;
      source_note: string | null;
      enabled: boolean;
      rtl: boolean;
      updated_by: string | null;
      updated_at: Date;
    }>(
      this.db,
      'SELECT * FROM letter_languages WHERE agency_id=$1 AND language=$2 AND enabled',
      [this.cfg.agencyId, language],
    );
    if (!r)
      throw new DomainError(
        'LANGUAGE_NOT_SET',
        `"${language}" is not one of this State's languages. Add it under Language access first.`,
        409,
      );
    return r;
  }
  async list(p: Principal) {
    if (!this.canView(p))
      return this.deny(p, 'language.list', 'no permission to view languages');
    const langs = await q<{
      code: string;
      label: string;
      tagline: string;
      sourceNote: string | null;
      enabled: boolean;
      rtl: boolean;
      updatedAt: Date;
    }>(
      this.db,
      'SELECT language AS code, label, tagline, source_note AS "sourceNote", enabled, rtl, updated_at AS "updatedAt" FROM letter_languages WHERE agency_id=$1 ORDER BY label',
      [this.cfg.agencyId],
    );
    const secs = await q<{language: string; n: number}>(
      this.db,
      'SELECT language, count(*)::int AS n FROM letter_legal_sections WHERE agency_id=$1 AND enabled GROUP BY language',
      [this.cfg.agencyId],
    );
    const n = new Map(secs.map(s => [s.language, s.n]));
    return {
      languages: langs.map(r => ({
        ...r,
        sections: n.get(r.code) ?? 0,
        ready: !!(r.tagline.trim() && (n.get(r.code) ?? 0) > 0),
      })),
      maxGrade: await this.maxGrade(),
    };
  }
  async setLanguage(p: Principal, code: string, input: unknown): Promise<void> {
    if (!this.canManage(p))
      return this.deny(p, 'language.set', 'no permission to change languages');
    const c = LangCode.parse(code);
    const b = LanguageInput.parse(input);
    await this.db.query(
      `INSERT INTO letter_languages (agency_id,language,label,tagline,source_note,enabled,rtl,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (agency_id,language) DO UPDATE SET label=$3, tagline=$4, source_note=$5, enabled=$6, rtl=$7, updated_by=$8, updated_at=now()`,
      [
        this.cfg.agencyId,
        c,
        b.label,
        b.tagline,
        b.sourceNote ?? null,
        b.enabled,
        b.rtl,
        p.id,
      ],
    );
    await this.log(p, 'language.set', c, {
      enabled: b.enabled,
      taglineSet: !!b.tagline,
    });
  }

  // ---- legal wording sections (fair hearing rights and the like), each with a source ----
  async sections(p: Principal, language: string) {
    if (!this.canView(p))
      return this.deny(
        p,
        'language.sections',
        'no permission to view legal wording',
      );
    return q<{
      key: string;
      title: string;
      content: string;
      source: string;
      sortOrder: number;
      enabled: boolean;
      updatedAt: Date;
    }>(
      this.db,
      'SELECT section_key AS key, title, content, source, sort_order AS "sortOrder", enabled, updated_at AS "updatedAt" FROM letter_legal_sections WHERE agency_id=$1 AND language=$2 ORDER BY sort_order, title',
      [this.cfg.agencyId, LangCode.parse(language)],
    );
  }
  async setSection(
    p: Principal,
    language: string,
    key: string,
    input: unknown,
  ): Promise<void> {
    if (!this.canManage(p))
      return this.deny(
        p,
        'language.section.set',
        'no permission to change legal wording',
      );
    const l = LangCode.parse(language);
    const k = SectionKey.parse(key);
    const b = SectionInput.parse(input);
    await this.row(l);
    await this.db.query(
      `INSERT INTO letter_legal_sections (agency_id,language,section_key,title,content,source,sort_order,enabled,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (agency_id,language,section_key) DO UPDATE SET title=$4, content=$5, source=$6, sort_order=$7, enabled=$8, updated_by=$9, updated_at=now()`,
      [
        this.cfg.agencyId,
        l,
        k,
        b.title,
        b.content,
        b.source,
        b.sortOrder,
        b.enabled,
        p.id,
      ],
    );
    await this.log(p, 'language.section.set', `${l}/${k}`, {
      enabled: b.enabled,
    });
  }

  /** A language cannot be used in a letter until the State has entered its tagline and at least one legal wording section. */
  async requireLegalText(language: string) {
    const r = await this.row(language);
    const n = Number(
      (
        await one<{n: number}>(
          this.db,
          'SELECT count(*) AS n FROM letter_legal_sections WHERE agency_id=$1 AND language=$2 AND enabled',
          [this.cfg.agencyId, language],
        )
      )?.n ?? 0,
    );
    const missing = [
      !r.tagline.trim() && 'language-assistance tagline',
      n === 0 && 'fair hearing wording',
    ].filter(Boolean);
    if (missing.length)
      throw new DomainError(
        'LEGAL_TEXT_MISSING',
        `Enter the ${missing.join(' and ')} for ${r.label} under Language access before using ${r.label} letters.`,
        409,
      );
    return r;
  }
  /** The closing block of every letter: the legal sections in the letter's language, then its own tagline, then the other languages' taglines. */
  async footer(language: string): Promise<string> {
    const own = await this.requireLegalText(language);
    const secs = await q<{title: string; content: string}>(
      this.db,
      'SELECT title, content FROM letter_legal_sections WHERE agency_id=$1 AND language=$2 AND enabled ORDER BY sort_order, title',
      [this.cfg.agencyId, language],
    );
    const others = await q<{tagline: string}>(
      this.db,
      "SELECT tagline FROM letter_languages WHERE agency_id=$1 AND enabled AND tagline <> '' AND language <> $2 ORDER BY label",
      [this.cfg.agencyId, language],
    );
    return [
      ...secs.map(s => `${s.title}\n${s.content}`),
      own.tagline,
      ...others.map(r => r.tagline),
    ].join('\n\n');
  }

  // ---- reading limit and word list ----
  async maxGrade(): Promise<number> {
    return Number(
      (
        await one<{max_grade: number}>(
          this.db,
          'SELECT max_grade FROM letter_settings WHERE agency_id=$1',
          [this.cfg.agencyId],
        )
      )?.max_grade ?? 8,
    );
  }
  async setMaxGrade(p: Principal, grade: unknown): Promise<void> {
    if (!this.canManage(p))
      return this.deny(
        p,
        'language.grade.set',
        'no permission to change the reading limit',
      );
    const g = z.number().int().min(3).max(16).parse(grade);
    await this.db.query(
      'INSERT INTO letter_settings (agency_id,max_grade,updated_by) VALUES ($1,$2,$3) ON CONFLICT (agency_id) DO UPDATE SET max_grade=$2, updated_by=$3, updated_at=now()',
      [this.cfg.agencyId, g, p.id],
    );
    await this.log(p, 'language.grade.set', undefined, {maxGrade: g});
  }
  async terms(p: Principal) {
    if (!this.canView(p))
      return this.deny(
        p,
        'language.terms',
        'no permission to view the word list',
      );
    return q<{term: string; plain: string; enabled: boolean}>(
      this.db,
      'SELECT term, plain, enabled FROM plain_language_terms WHERE agency_id=$1 ORDER BY term',
      [this.cfg.agencyId],
    );
  }
  async setTerm(p: Principal, term: string, input: unknown): Promise<void> {
    if (!this.canManage(p))
      return this.deny(
        p,
        'language.term.set',
        'no permission to change the word list',
      );
    const t = z.string().trim().toLowerCase().min(2).max(60).parse(term);
    const b = TermInput.parse(input);
    await this.db.query(
      'INSERT INTO plain_language_terms (agency_id,term,plain,enabled,updated_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (agency_id,term) DO UPDATE SET plain=$3, enabled=$4, updated_by=$5, updated_at=now()',
      [this.cfg.agencyId, t, b.plain, b.enabled, p.id],
    );
    await this.log(p, 'language.term.set', t, {enabled: b.enabled});
  }
  /** Languages the State marked as reading right to left. Print files for these set the page direction. */
  async rtlLanguages(): Promise<Set<string>> {
    return new Set(
      (
        await q<{language: string}>(
          this.db,
          'SELECT language FROM letter_languages WHERE agency_id=$1 AND rtl',
          [this.cfg.agencyId],
        )
      ).map(r => r.language),
    );
  }
  /** English words and phrases from the State's list that appear in the text. */
  async flaggedTerms(text: string): Promise<string[]> {
    const rows = await q<{term: string}>(
      this.db,
      'SELECT term FROM plain_language_terms WHERE agency_id=$1 AND enabled',
      [this.cfg.agencyId],
    );
    return rows
      .map(r => r.term)
      .filter(t => new RegExp(`\\b${esc(t)}\\b`, 'i').test(text))
      .sort();
  }
  /** The reading grade is a warning, not a block. Only English is scored: the measure does not fit other languages, so other languages are checked by human review. */
  async checkText(
    language: string,
    text: string,
  ): Promise<{
    grade: number | null;
    maxGrade: number;
    flagged: string[];
    warnings: string[];
  }> {
    const maxGrade = await this.maxGrade();
    if (language.split('-')[0] !== 'en')
      return {grade: null, maxGrade, flagged: [], warnings: []};
    const grade = gradeLevel(text);
    const flagged = await this.flaggedTerms(text);
    const warnings: string[] = [];
    if (grade !== null && grade > maxGrade)
      warnings.push(
        `This letter reads at grade ${grade}. Your State's limit is grade ${maxGrade}. Use shorter sentences and plainer words.`,
      );
    if (flagged.length)
      warnings.push(`Plainer words are available for: ${flagged.join(', ')}.`);
    return {grade, maxGrade, flagged, warnings};
  }

  // ---- household language choices ----
  async preference(p: Principal, caseId: string) {
    if (!this.canView(p))
      return this.deny(
        p,
        'language.pref.get',
        'no permission to view language choices',
      );
    await this.mustSeeCase(p, caseId, 'language.pref.get', REVIEW);
    const r = await one<{
      spokenLanguage: string | null;
      writtenLanguage: string | null;
      needsInterpreter: boolean;
      source: 'self_reported' | 'state_system' | 'worker_entered';
      updatedAt: Date;
    }>(
      this.db,
      'SELECT spoken_language AS "spokenLanguage", written_language AS "writtenLanguage", needs_interpreter AS "needsInterpreter", source, updated_at AS "updatedAt" FROM language_preferences WHERE agency_id=$1 AND case_id=$2',
      [this.cfg.agencyId, caseId],
    );
    return r ?? null;
  }
  async setPreference(
    p: Principal,
    caseId: string,
    input: unknown,
  ): Promise<void> {
    if (!(
      p.kind === 'human' &&
      (this.policy.has(p, 'letter:send') ||
        this.policy.has(p, 'call:handle') ||
        this.policy.has(p, 'language:manage'))
    ))
      return this.deny(
        p,
        'language.pref.set',
        'no permission to record language choices',
      );
    const b = PrefInput.parse(input);
    await this.mustSeeCase(p, caseId, 'language.pref.set');
    await this.db.query(
      `INSERT INTO language_preferences (agency_id,case_id,spoken_language,written_language,needs_interpreter,source,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (agency_id,case_id) DO UPDATE SET spoken_language=$3, written_language=$4, needs_interpreter=$5, source=$6, updated_by=$7, updated_at=now()`,
      [
        this.cfg.agencyId,
        caseId,
        b.spokenLanguage ?? null,
        b.writtenLanguage ?? null,
        b.needsInterpreter,
        b.source,
        p.id,
      ],
    );
    await this.log(p, 'language.pref.set', caseId, {
      source: b.source,
      needsInterpreter: b.needsInterpreter,
    });
  }
  /** The language to write to a household in: their written choice if the State has it turned on, else English. Returns why, so a worker is never surprised. */
  async languageFor(
    caseId: string,
  ): Promise<{language: string; reason: string}> {
    const pr = await one<{written_language: string | null}>(
      this.db,
      'SELECT written_language FROM language_preferences WHERE agency_id=$1 AND case_id=$2',
      [this.cfg.agencyId, caseId],
    );
    const want = pr?.written_language as string | undefined;
    if (!want)
      return {
        language: 'en',
        reason: 'No written-language choice is recorded, so English is used.',
      };
    const on = await one<{label: string}>(
      this.db,
      'SELECT label FROM letter_languages WHERE agency_id=$1 AND language=$2 AND enabled',
      [this.cfg.agencyId, want],
    );
    if (!on)
      throw new DomainError(
        'LANGUAGE_NOT_SET',
        `This household asked for ${want}, which is not turned on. Turn it on under Language access, or ask the household to choose another language.`,
        409,
      );
    return {language: want, reason: `The household asked for ${on.label}.`};
  }

  // ---- the State's interpreter lists ----
  private async seedOptions(): Promise<void> {
    for (const [kind, rows] of Object.entries(OPTION_SEEDS))
      for (const [i, [code, label]] of rows.entries())
        await this.db.query(
          'INSERT INTO interpreter_options (agency_id,list_kind,code,label,sort_order) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
          [this.cfg.agencyId, kind, code, label, i],
        );
  }
  async options(p: Principal) {
    if (!this.canView(p))
      return this.deny(
        p,
        'language.interpreter.options',
        'no permission to view the interpreter lists',
      );
    await this.seedOptions();
    const rows = await q<{
      list_kind: 'service_type' | 'context' | 'status';
      code: string;
      label: string;
      enabled: boolean;
      sort_order: number;
    }>(
      this.db,
      'SELECT list_kind, code, label, enabled, sort_order FROM interpreter_options WHERE agency_id=$1 ORDER BY sort_order, label',
      [this.cfg.agencyId],
    );
    const pick = (k: string) =>
      rows
        .filter(r => r.list_kind === k)
        .map(r => ({
          code: r.code,
          label: r.label,
          enabled: r.enabled,
          sortOrder: Number(r.sort_order),
          locked: LOCKED.has(`${k}:${r.code}`),
        }));
    return {
      serviceTypes: pick('service_type'),
      contexts: pick('context'),
      statuses: pick('status'),
    };
  }
  /** Add a choice or change its label, order or whether it can be picked. Codes are fixed once made, and nothing is deleted, so old requests always keep a readable label. */
  async setOption(
    p: Principal,
    kind: string,
    code: string,
    input: unknown,
  ): Promise<void> {
    if (!this.canManage(p))
      return this.deny(
        p,
        'language.interpreter.option.set',
        'no permission to change the interpreter lists',
      );
    const k = OptionKind.parse(kind);
    const c = OptionCode.parse(code);
    const b = OptionInput.parse(input);
    if (!b.enabled && LOCKED.has(`${k}:${c}`))
      throw new DomainError(
        'locked',
        'The program relies on this choice, so it can be renamed but not switched off.',
        409,
      );
    await this.seedOptions();
    await this.db.query(
      `INSERT INTO interpreter_options (agency_id,list_kind,code,label,enabled,sort_order,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
      ON CONFLICT (agency_id,list_kind,code) DO UPDATE SET label=$4, enabled=$5, sort_order=$6, updated_by=$7, updated_at=now()`,
      [this.cfg.agencyId, k, c, b.label, b.enabled, b.sortOrder, p.id],
    );
    await this.log(p, 'language.interpreter.option.set', `${k}/${c}`, {
      enabled: b.enabled,
    });
  }
  private async mustBeOn(
    kind: 'service_type' | 'context' | 'status',
    code: string,
    what: string,
  ) {
    await this.seedOptions();
    if (
      !(await one<{x: number}>(
        this.db,
        'SELECT 1 AS x FROM interpreter_options WHERE agency_id=$1 AND list_kind=$2 AND code=$3 AND enabled',
        [this.cfg.agencyId, kind, code],
      ))
    )
      throw new DomainError(
        'not_offered',
        `"${code}" is not one of this State's ${what}. Pick one from the list.`,
        422,
      );
  }

  // ---- interpreter requests (booked through the State's service when one is set) ----
  async createRequest(
    p: Principal,
    input: unknown,
  ): Promise<{id: string; booking: string; bookingReference: string | null}> {
    if (!(
      p.kind === 'human' &&
      (this.policy.has(p, 'letter:send') ||
        this.policy.has(p, 'call:handle') ||
        this.policy.has(p, 'language:manage'))
    ))
      return this.deny(
        p,
        'language.interpreter.create',
        'no permission to request an interpreter',
      );
    const b = RequestInput.parse(input);
    if (b.caseId)
      await this.mustSeeCase(p, b.caseId, 'language.interpreter.create');
    await this.mustBeOn('service_type', b.serviceType, 'types of help');
    await this.mustBeOn('context', b.context, 'places an interpreter is used');
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO interpreter_requests (id,agency_id,case_id,language,service_type,context,needed_on,note,requested_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        id,
        this.cfg.agencyId,
        b.caseId ?? null,
        b.language,
        b.serviceType,
        b.context,
        b.neededOn ?? null,
        b.note ?? null,
        p.id,
      ],
    );
    await this.log(p, 'language.interpreter.create', id, {
      language: b.language,
      context: b.context,
    });
    // The request is saved first, so a booking service that fails can never lose it.
    const r = await this.callBooking(p, id);
    return {id, booking: r.booking, bookingReference: r.reference};
  }
  /** Calls the State's booking service for a saved request, keeps the answer, and writes a line on the case's contact log when the request has a case. A booking confirms the request; a refusal or an outage leaves it open for a person. */
  private async callBooking(
    p: Principal,
    id: string,
  ): Promise<{booking: string; reference: string | null}> {
    const r = await one<{
      id: string;
      case_id: string | null;
      language: string;
      service_type: string;
      context: string;
      needed_on: string;
      status: string;
    }>(
      this.db,
      "SELECT id, case_id, language, service_type, context, to_char(needed_on,'YYYY-MM-DD') AS needed_on, status FROM interpreter_requests WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError('not_found', NO_REQUEST, 404);
    const iv = this.cfg.interpreters;
    const o = await bookInterpreter(
      {
        language: r.language,
        serviceType: r.service_type,
        context: r.context,
        neededOn: r.needed_on ?? null,
      },
      {
        provider: iv?.provider,
        timeoutMs: (iv?.timeoutSeconds ?? 10) * 1000,
        production: this.cfg.environment === 'production',
        outboundHosts: this.cfg.outboundHosts,
      },
    );
    if (o.result === 'not_booked')
      return {booking: 'not_booked', reference: null};
    const ref = o.result === 'booked' ? o.reference : null,
      when = o.result === 'booked' ? o.scheduledFor : null;
    const note =
      o.result === 'declined'
        ? o.reason
        : o.result === 'unavailable'
          ? 'The booking service did not answer'
          : null;
    await this.db.query(
      "UPDATE interpreter_requests SET booking=$3, booking_provider=$4, booking_reference=$5, booked_for=$6, booking_note=$7, booking_at=now(), status=CASE WHEN $3='booked' THEN 'confirmed' ELSE status END, updated_at=now() WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId, o.result, o.provider, ref, when, note],
    );
    if (r.case_id) {
      const what = `${r.language}, ${r.service_type.replace(/_/g, ' ')}, ${r.context}`;
      const outcome =
        o.result === 'booked'
          ? `Interpreter booked: ${what}${when ? `, on ${when}` : ''}. Reference ${ref}.`
          : o.result === 'declined'
            ? `Interpreter not booked: ${what}. ${note}. The request is still open.`
            : `Interpreter not booked yet: ${what}. ${note}. The request is still open; try again or book by hand.`;
      await this.db.query(
        'INSERT INTO contacts (id,agency_id,case_id,kind,outcome,by_user) VALUES ($1,$2,$3,$4,$5,$6)',
        [
          randomUUID(),
          this.cfg.agencyId,
          r.case_id,
          'Interpreter request',
          outcome,
          p.id,
        ],
      );
    }
    await this.log(p, 'language.interpreter.book', id, {
      result: o.result,
      provider: o.provider,
      language: r.language,
    });
    return {booking: o.result, reference: ref};
  }
  /** Tries the booking again for an open request (after an outage or a refusal). */
  async retryBooking(p: Principal, id: string) {
    if (!(
      p.kind === 'human' &&
      (this.policy.has(p, 'call:handle') ||
        this.policy.has(p, 'language:manage'))
    ))
      return this.deny(
        p,
        'language.interpreter.book',
        'no permission to book an interpreter',
      );
    await this.mustSeeRequestCase(p, id, 'language.interpreter.book');
    const r = await one<{
      status: string;
      booking: 'not_booked' | 'booked' | 'declined' | 'unavailable';
    }>(
      this.db,
      'SELECT status, booking FROM interpreter_requests WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError('not_found', NO_REQUEST, 404);
    if (r.booking === 'booked')
      throw new DomainError(
        'wrong_state',
        'This request is already booked',
        409,
      );
    if (r.status !== 'requested')
      throw new DomainError(
        'wrong_state',
        'Only an open request can be booked. Change its step back to Requested first.',
        409,
      );
    if (!this.cfg.interpreters?.provider)
      throw new DomainError(
        'not_set_up',
        'This State has not set up an interpreter booking service. Book the interpreter by hand and mark the request confirmed.',
        409,
      );
    const x = await this.callBooking(p, id);
    return {booking: x.booking, bookingReference: x.reference};
  }
  async requests(p: Principal, status?: string) {
    if (!this.canView(p))
      return this.deny(
        p,
        'language.interpreter.list',
        'no permission to view interpreter requests',
      );
    const s = status ? z.string().max(31).parse(status) : null;
    const rows = await q<{
      id: string;
      caseId: string | null;
      language: string;
      serviceType: string;
      context: string;
      neededOn: Date | null;
      status: string;
      note: string | null;
      booking: 'not_booked' | 'booked' | 'declined' | 'unavailable';
      bookingReference: string | null;
      bookedFor: Date | null;
      bookingNote: string | null;
      requestedBy: string;
      createdAt: Date;
    }>(
      this.db,
      'SELECT id, case_id AS "caseId", language, service_type AS "serviceType", context, needed_on AS "neededOn", status, note, booking, booking_reference AS "bookingReference", booked_for AS "bookedFor", booking_note AS "bookingNote", requested_by AS "requestedBy", created_at AS "createdAt" FROM interpreter_requests WHERE agency_id=$1 AND ($2::text IS NULL OR status=$2) ORDER BY needed_on NULLS LAST, created_at DESC LIMIT 200',
      [this.cfg.agencyId, s],
    );
    return this.visibleRequests(p, rows);
  }
  async setRequestStatus(
    p: Principal,
    id: string,
    status: unknown,
  ): Promise<void> {
    if (!(
      p.kind === 'human' &&
      (this.policy.has(p, 'call:handle') ||
        this.policy.has(p, 'language:manage'))
    ))
      return this.deny(
        p,
        'language.interpreter.status',
        'no permission to update interpreter requests',
      );
    const s = z.string().min(2).max(31).parse(status);
    await this.mustSeeRequestCase(p, id, 'language.interpreter.status');
    await this.mustBeOn('status', s, 'request steps');
    const r = await one<{id: string}>(
      this.db,
      'UPDATE interpreter_requests SET status=$3, updated_at=now() WHERE id=$1 AND agency_id=$2 RETURNING id',
      [id, this.cfg.agencyId, s],
    );
    if (!r) throw new DomainError('not_found', NO_REQUEST, 404);
    await this.log(p, 'language.interpreter.status', id, {status: s});
  }

  // ---- report ----
  async report(p: Principal) {
    if (!this.canView(p))
      return this.deny(
        p,
        'language.report',
        'no permission to view the language report',
      );
    const letters = await q<{language: string; letters: number}>(
      this.db,
      'SELECT language, count(*)::int AS letters FROM letters WHERE agency_id=$1 GROUP BY language ORDER BY language',
      [this.cfg.agencyId],
    );
    const reqs = await q<{language: string; status: string; n: number}>(
      this.db,
      'SELECT language, status, count(*)::int AS n FROM interpreter_requests WHERE agency_id=$1 GROUP BY language, status ORDER BY language',
      [this.cfg.agencyId],
    );
    const prefs = await q<{language: string; households: number}>(
      this.db,
      'SELECT written_language AS language, count(*)::int AS households FROM language_preferences WHERE agency_id=$1 AND written_language IS NOT NULL GROUP BY written_language ORDER BY written_language',
      [this.cfg.agencyId],
    );
    return {letters, interpreterRequests: reqs, households: prefs};
  }
}
