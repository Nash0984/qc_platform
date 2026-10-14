// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Manages letter templates (versioned, approved by someone other than the author) and generates merged letters for cases, print and mail-house files, a contact record entry for each letter, and returned-mail tracking (a returned letter raises an alert to the case owners).
 * @module domain/letters
 * @see DE-4; DE-4.1; DE-4.2; DE-4.3; DE-4.4; DE-4.5; DE-4.6; X-11.1; X-13.1; X-13.2
 * @remarks
 * Data handled: household head name and mailing address are merged into letters and stored as plain text in the letters table; protection is case-visibility checks and the audit log, not encryption here; mail-house CSV cells are neutralised against formula injection.
 * Access: `letter:edit` to write templates; `letter:approve` to approve; `letter:send` to preview, generate, batch and mark returned; each case must be readable by the user.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { one, q } from '../db/client.js';
import type { TenantConfig } from '../config.js';
import type { Audit } from '../audit/chain.js';
import { Policy, type Principal } from '../policy/permissions.js';
import { DomainError } from './errors.js';
import { addDays, nextWorkDay, toYmd } from './deadlines.js';
import { gradeLevel } from './readingLevel.js';
import { LANGUAGE_LIBRARY } from './languageLibrary.js';

/** A date column comes back from the database as a Date; letters and files must show it as YYYY-MM-DD. */
const ymd = (v: unknown): string => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
export const KINDS = ['interview_request', 'verification_request', 'reminder'] as const;
type Kind = (typeof KINDS)[number];
/** The only fields a template may merge. Anything else is refused when the template is saved. */
export const MERGE_FIELDS = ['review_no', 'case_number', 'household_head', 'sample_month', 'sent_on', 'response_due', 'contact_number', 'return_address'] as const;

export const TemplateSchema = z.object({ kind: z.enum(KINDS), language: z.string().trim().min(2).max(10).default('en'), title: z.string().trim().min(3).max(120), summary: z.string().trim().min(10).max(600), body: z.string().trim().min(20).max(8000) }).strict();
const LanguageInput = z.object({ label: z.string().trim().min(2).max(60), tagline: z.string().trim().max(2000), fairHearing: z.string().trim().max(4000), sourceNote: z.string().trim().max(300).optional(), enabled: z.boolean() }).strict();
const LangCode = z.string().regex(/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/, 'Use a language code such as en, es or zh-Hans');

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Spreadsheet programs run cells that start with these characters as formulas. */
const csv = (s: string | null) => `"${(s ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;

export function unknownFields(body: string): string[] {
  return [...new Set([...body.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]))].filter((f) => !(MERGE_FIELDS as readonly string[]).includes(f));
}
export function merge(body: string, v: Record<string, string>): string {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, f) => v[f] ?? '');
}

export class LetterService {
  readonly policy: Policy;
  constructor(private db: Db, private cfg: TenantConfig, private audit: Audit, private alerts?: { raise(t: 'returned_mail', caseId: string, detail: string): Promise<number> }) { this.policy = new Policy(cfg); }

  private async deny(p: Principal, action: string, why: string): Promise<never> {
    await this.audit.append({ actorId: p.id, actorRoles: p.roles, action, resourceType: 'letter', resourceId: undefined, outcome: 'deny', detail: { reason: why } });
    throw new DomainError('forbidden', why, 403);
  }
  private log(p: Principal, action: string, id: string | undefined, detail: Record<string, unknown>) {
    return this.audit.append({ actorId: p.id, actorRoles: p.roles, action, resourceType: 'letter', resourceId: id, outcome: 'success', detail });
  }
  private settings() {
    if (!this.cfg.letters || !this.cfg.notifications) throw new DomainError('LETTERS_NOT_CONFIGURED', 'This state has not configured letters (response days, return address, contact number).', 503);
    return { letters: this.cfg.letters, contactNumber: this.cfg.notifications.contactNumber };
  }

  // ---- templates (DE-4.2) ----
  async createTemplate(p: Principal, input: unknown): Promise<{ id: string; version: number; readingGrade: number | null; warnings: string[] }> {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:edit')) return this.deny(p, 'letter.template.create', 'no permission to edit letter templates');
    const b = TemplateSchema.parse(input);
    const bad = unknownFields(b.summary + ' ' + b.body);
    if (bad.length) throw new DomainError('unknown_field', `Unknown merge field(s): ${bad.join(', ')}. Allowed: ${MERGE_FIELDS.join(', ')}`, 400);
    await this.languageRow(b.language);
    const v = await one<any>(this.db, 'SELECT COALESCE(max(version),0)+1 AS v FROM letter_templates WHERE tenant_id=$1 AND kind=$2 AND language=$3', [this.cfg.tenantId, b.kind, b.language]);
    const id = randomUUID();
    await this.db.query('INSERT INTO letter_templates (id,tenant_id,kind,language,version,title,summary,body,reading_grade,authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [id, this.cfg.tenantId, b.kind, b.language, Number(v.v), b.title, b.summary, b.body, gradeLevel(b.summary + ' ' + b.body), p.id]);
    await this.log(p, 'letter.template.create', id, { kind: b.kind, version: Number(v.v) });
    return { id, version: Number(v.v), readingGrade: gradeLevel(b.summary + ' ' + b.body), warnings: await this.readingWarnings(b.language, gradeLevel(b.summary + ' ' + b.body)) };
  }
  /** A draft can be reworded in place; once approved, only a new version can change the wording. */
  async editDraft(p: Principal, id: string, input: unknown): Promise<void> {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:edit')) return this.deny(p, 'letter.template.edit', 'no permission to edit letter templates');
    const t = await one<any>(this.db, 'SELECT * FROM letter_templates WHERE id=$1 AND tenant_id=$2', [id, this.cfg.tenantId]);
    if (!t) throw new DomainError('not_found', 'Template not found', 404);
    if (t.status !== 'draft') throw new DomainError('wrong_state', 'Only a draft can be edited; create a new version instead', 409);
    const b = TemplateSchema.pick({ title: true, summary: true, body: true }).parse(input);
    const bad = unknownFields(b.summary + ' ' + b.body);
    if (bad.length) throw new DomainError('unknown_field', `Unknown merge field(s): ${bad.join(', ')}`, 400);
    await this.db.query('UPDATE letter_templates SET title=$2, summary=$3, body=$4, reading_grade=$5 WHERE id=$1', [id, b.title, b.summary, b.body, gradeLevel(b.summary + ' ' + b.body)]);
    await this.log(p, 'letter.template.edit', id, {});
  }
  /** Approval is by someone other than the author. */
  async approveTemplate(p: Principal, id: string): Promise<void> {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:approve')) return this.deny(p, 'letter.template.approve', 'no permission to approve letter templates');
    const t = await one<any>(this.db, 'SELECT * FROM letter_templates WHERE id=$1 AND tenant_id=$2', [id, this.cfg.tenantId]);
    if (!t) throw new DomainError('not_found', 'Template not found', 404);
    if (t.status !== 'draft') throw new DomainError('wrong_state', 'Only a draft can be approved', 409);
    if (t.authored_by === p.id) return this.deny(p, 'letter.template.approve', 'the author cannot approve their own template');
    await this.requireLegalText(t.language);
    await this.db.query(`UPDATE letter_templates SET status='retired' WHERE tenant_id=$1 AND kind=$2 AND language=$3 AND status='approved'`, [this.cfg.tenantId, t.kind, t.language]);
    await this.db.query(`UPDATE letter_templates SET status='approved', approved_by=$2, approved_at=now() WHERE id=$1`, [id, p.id]);
    await this.log(p, 'letter.template.approve', id, { kind: t.kind, version: t.version });
  }
  listTemplates(p: Principal) {
    if (p.kind !== 'human' || !(this.policy.has(p, 'letter:edit') || this.policy.has(p, 'letter:send') || this.policy.has(p, 'letter:approve'))) return this.deny(p, 'letter.template.list', 'no permission to view templates');
    return q(this.db, 'SELECT id,kind,language,version,title,summary,reading_grade::float AS "readingGrade",status,authored_by AS "authoredBy",approved_by AS "approvedBy",approved_at AS "approvedAt" FROM letter_templates WHERE tenant_id=$1 ORDER BY kind,language,version DESC', [this.cfg.tenantId]);
  }

  // ---- languages, legal text and reading level (X-11.1, X-13.1, X-13.2) ----
  /** The names a State can pick letter languages from. Names only; the State enters its own legal wording. */
  languageLibrary() { return LANGUAGE_LIBRARY; }

  private async languageRow(language: string) {
    const r = await one<any>(this.db, 'SELECT * FROM letter_languages WHERE tenant_id=$1 AND language=$2 AND enabled', [this.cfg.tenantId, language]);
    if (!r) throw new DomainError('LANGUAGE_NOT_SET', `"${language}" is not one of this State's letter languages. Add it under Languages first.`, 409);
    return r;
  }
  /** A letter in a language cannot be approved or sent until the State has entered that language's tagline and fair hearing text. */
  private async requireLegalText(language: string) {
    const r = await this.languageRow(language);
    const missing = [!r.tagline.trim() && 'language-assistance tagline', !r.fair_hearing.trim() && 'fair hearing text'].filter(Boolean);
    if (missing.length) throw new DomainError('LEGAL_TEXT_MISSING', `Enter the ${missing.join(' and ')} for ${r.label} under Languages before using ${r.label} letters.`, 409);
    return r;
  }
  async maxGrade(): Promise<number> {
    return Number((await one<any>(this.db, 'SELECT max_grade FROM letter_settings WHERE tenant_id=$1', [this.cfg.tenantId]))?.max_grade ?? 8);
  }
  /** The reading grade is a warning, not a block. Only English text is scored: the measure does not fit other languages. */
  private async readingWarnings(language: string, grade: number | null): Promise<string[]> {
    if (grade === null || language.split('-')[0] !== 'en') return [];
    const max = await this.maxGrade();
    return grade > max ? [`This letter reads at grade ${grade}. Your State's limit is grade ${max}. Use shorter sentences and plainer words.`] : [];
  }

  async listLanguages(p: Principal) {
    if (p.kind !== 'human' || !(this.policy.has(p, 'letter:edit') || this.policy.has(p, 'letter:send') || this.policy.has(p, 'letter:approve'))) return this.deny(p, 'letter.language.list', 'no permission to view letter languages');
    const rows = await q<any>(this.db, 'SELECT language AS code, label, tagline, fair_hearing AS "fairHearing", source_note AS "sourceNote", enabled, updated_at AS "updatedAt" FROM letter_languages WHERE tenant_id=$1 ORDER BY label', [this.cfg.tenantId]);
    return { languages: rows.map((r) => ({ ...r, ready: !!(r.tagline.trim() && r.fairHearing.trim()) })), maxGrade: await this.maxGrade() };
  }
  /** Adds or changes a language and its legal text. Changing legal wording needs the approval permission and is logged. */
  async setLanguage(p: Principal, code: string, input: unknown): Promise<void> {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:approve')) return this.deny(p, 'letter.language.set', 'no permission to change letter languages');
    const c = LangCode.parse(code); const b = LanguageInput.parse(input);
    await this.db.query(`INSERT INTO letter_languages (tenant_id,language,label,tagline,fair_hearing,source_note,enabled,updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT (tenant_id,language) DO UPDATE SET label=$3, tagline=$4, fair_hearing=$5, source_note=$6, enabled=$7, updated_by=$8, updated_at=now()`,
      [this.cfg.tenantId, c, b.label, b.tagline, b.fairHearing, b.sourceNote ?? null, b.enabled, p.id]);
    await this.log(p, 'letter.language.set', c, { enabled: b.enabled, taglineSet: !!b.tagline, fairHearingSet: !!b.fairHearing });
  }
  async setMaxGrade(p: Principal, grade: unknown): Promise<void> {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:approve')) return this.deny(p, 'letter.settings.set', 'no permission to change letter settings');
    const g = z.number().int().min(3).max(16).parse(grade);
    await this.db.query('INSERT INTO letter_settings (tenant_id,max_grade,updated_by) VALUES ($1,$2,$3) ON CONFLICT (tenant_id) DO UPDATE SET max_grade=$2, updated_by=$3, updated_at=now()', [this.cfg.tenantId, g, p.id]);
    await this.log(p, 'letter.settings.set', undefined, { maxGrade: g });
  }
  /** The closing block of every letter: the fair hearing text in the letter's language, then the language-assistance tagline in every language the State has turned on, the letter's own first. */
  private async footer(language: string): Promise<string> {
    const own = await this.requireLegalText(language);
    const rows = await q<any>(this.db, `SELECT language, tagline FROM letter_languages WHERE tenant_id=$1 AND enabled AND tagline <> '' AND language <> $2 ORDER BY label`, [this.cfg.tenantId, language]);
    return [own.fair_hearing, own.tagline, ...rows.map((r) => r.tagline)].join('\n\n');
  }

  // ---- generation (DE-4.1, 4.3, 4.5) ----
  private async caseFor(p: Principal, caseId: string) {
    const c = await one<any>(this.db, `SELECT c.*, u.supervisor_id AS reviewer_supervisor_id FROM cases c LEFT JOIN users u ON u.id=c.reviewer_id WHERE c.id=$1 AND c.tenant_id=$2`, [caseId, this.cfg.tenantId]);
    if (!c) throw new DomainError('not_found', 'Case not found', 404);
    const dec = this.policy.canReadCase(p, { id: c.id, reviewer_id: c.reviewer_id, office: c.office, stage: c.stage, cleared_by: c.cleared_by, reviewer_supervisor_id: c.reviewer_supervisor_id });
    if (!dec.allow) return this.deny(p, 'letter.case', dec.reason);
    return { ...c, data: JSON.parse(c.data) };
  }
  /** The response due date counts calendar days from the sending date, then moves to the next work day. The day count is the state's, set in configuration. */
  responseDue(kind: Kind, sentOn: string): string {
    const days = this.settings().letters.responseDays[kind];
    return nextWorkDay(addDays(sentOn, days), new Set(this.cfg.workflow.stateHolidays));
  }
  private async render(tpl: any, c: any, sentOn: string): Promise<{ text: string; due: string }> {
    const s = this.settings();
    const due = this.responseDue(tpl.kind, sentOn);
    const [y, m] = String(c.sample_month).split('-').map(Number);
    const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const text = merge(`${tpl.summary}\n\n${tpl.body}`, { review_no: c.review_no, case_number: c.case_number, household_head: c.data.face.head, sample_month: month, sent_on: sentOn, response_due: due, contact_number: s.contactNumber, return_address: s.letters.returnAddress });
    return { due, text: `${text}\n\n${await this.footer(tpl.language)}` };
  }
  private async approvedTemplate(kind: Kind, language: string) {
    const t = await one<any>(this.db, `SELECT * FROM letter_templates WHERE tenant_id=$1 AND kind=$2 AND language=$3 AND status='approved'`, [this.cfg.tenantId, kind, language]);
    if (!t) throw new DomainError('NO_APPROVED_TEMPLATE', `No approved ${kind.replace('_', ' ')} template in language "${language}". Letters are not sent without one.`, 409);
    return t;
  }

  async preview(p: Principal, caseId: string, kind: Kind, language = 'en', sentOn = toYmd(new Date())) {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:send')) return this.deny(p, 'letter.preview', 'no permission to prepare letters');
    const c = await this.caseFor(p, caseId);
    const tpl = await this.approvedTemplate(kind, language);
    const r = await this.render(tpl, c, sentOn);
    const warnings = [...(c.data.face.address ? [] : ['This case has no mailing address']), ...(await this.readingWarnings(tpl.language, gradeLevel(`${tpl.summary} ${tpl.body}`)))];
    return { text: r.text, responseDue: r.due, templateVersion: tpl.version, address: c.data.face.address ?? null, warnings };
  }

  /** Generate for many cases at once. A case with no address is reported back, never silently dropped. */
  async generate(p: Principal, input: { items: { caseId: string; kind: Kind; language?: string }[]; sentOn?: string }) {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:send')) return this.deny(p, 'letter.generate', 'no permission to prepare letters');
    const sentOn = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default(toYmd(new Date())).parse(input.sentOn);
    z.array(z.object({ caseId: z.string(), kind: z.enum(KINDS) })).min(1).max(500).parse(input.items);
    const made: string[] = [], skipped: { caseId: string; reason: string }[] = [];
    for (const it of input.items) {
      try {
        const c = await this.caseFor(p, it.caseId);
        if (!c.data.face.address) { skipped.push({ caseId: it.caseId, reason: 'no mailing address' }); continue; }
        const tpl = await this.approvedTemplate(it.kind, it.language ?? 'en');
        const r = await this.render(tpl, c, sentOn);
        const id = randomUUID();
        await this.db.query('INSERT INTO letters (id,tenant_id,case_id,template_id,kind,template_version,rendered,address,sent_on,response_due,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
          [id, this.cfg.tenantId, c.id, tpl.id, it.kind, tpl.version, r.text, c.data.face.address, sentOn, r.due, p.id]);
        made.push(id);
      } catch (e) { skipped.push({ caseId: it.caseId, reason: e instanceof DomainError ? e.message : 'could not prepare' }); }
    }
    await this.log(p, 'letter.generate', undefined, { made: made.length, skipped: skipped.length });
    return { letterIds: made, skipped };
  }

  /** Put letters in a batch: records each in the case contact record (DE-4.4) and returns the files. */
  async createBatch(p: Principal, letterIds: string[]) {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:send')) return this.deny(p, 'letter.batch', 'no permission to prepare letters');
    z.array(z.string().uuid()).min(1).max(500).parse(letterIds);
    const rows = await q<any>(this.db, `SELECT * FROM letters WHERE tenant_id=$1 AND id = ANY($2) AND status='generated'`, [this.cfg.tenantId, letterIds]);
    if (rows.length !== letterIds.length) throw new DomainError('wrong_state', 'Some letters are missing or already in a batch', 409);
    const batchId = randomUUID();
    await this.db.query('INSERT INTO letter_batches (id,tenant_id,created_by,letter_count) VALUES ($1,$2,$3,$4)', [batchId, this.cfg.tenantId, p.id, rows.length]);
    for (const l of rows) {
      await this.db.query(`UPDATE letters SET status='batched', batch_id=$2 WHERE id=$1`, [l.id, batchId]);
      await this.db.query('INSERT INTO contacts (id,tenant_id,case_id,kind,outcome,by_user) VALUES ($1,$2,$3,$4,$5,$6)',
        [randomUUID(), this.cfg.tenantId, l.case_id, 'Letter sent', `${l.kind.replace('_', ' ')}, template v${l.template_version}, sent ${ymd(l.sent_on)}, response due ${ymd(l.response_due)}`, p.id]);
    }
    await this.log(p, 'letter.batch', batchId, { count: rows.length });
    return { batchId, ...(await this.files(p, batchId)) };
  }

  /** Print-ready file (one letter per page) and mail-house file (one row per letter). */
  async files(p: Principal, batchId: string) {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:send')) return this.deny(p, 'letter.files', 'no permission to prepare letters');
    const rows = await q<any>(this.db, `SELECT l.*, c.review_no FROM letters l JOIN cases c ON c.id=l.case_id WHERE l.batch_id=$1 AND l.tenant_id=$2 ORDER BY l.created_at`, [batchId, this.cfg.tenantId]);
    if (!rows.length) throw new DomainError('not_found', 'Batch not found', 404);
    const printHtml = `<!doctype html><meta charset="utf-8"><title>Letters ${esc(batchId)}</title><style>.l{page-break-after:always;white-space:pre-wrap;font:12pt serif;margin:1in}</style>` +
      rows.map((r) => `<div class="l"><div>${esc(this.settings().letters.returnAddress)}</div><br><div>${esc(r.address)}</div><br>${esc(r.rendered)}</div>`).join('\n');
    const mailHouseCsv = ['review_no,kind,template_version,address,sent_on,response_due', ...rows.map((r) => [r.review_no, r.kind, r.template_version, r.address, ymd(r.sent_on), ymd(r.response_due)].map((v) => csv(String(v))).join(','))].join('\r\n');
    return { printHtml, mailHouseCsv };
  }

  // ---- returned mail (DE-4.6) ----
  async markReturned(p: Principal, letterId: string, input: { returnedOn: string; reason: string }) {
    if (p.kind !== 'human' || !this.policy.has(p, 'letter:send')) return this.deny(p, 'letter.returned', 'no permission to record returned mail');
    const b = z.object({ returnedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(3).max(200) }).parse(input);
    const l = await one<any>(this.db, 'SELECT * FROM letters WHERE id=$1 AND tenant_id=$2', [letterId, this.cfg.tenantId]);
    if (!l) throw new DomainError('not_found', 'Letter not found', 404);
    if (l.status !== 'batched') throw new DomainError('wrong_state', 'Only a mailed letter can be marked returned', 409);
    await this.db.query(`UPDATE letters SET status='returned', returned_on=$2, return_reason=$3 WHERE id=$1`, [letterId, b.returnedOn, b.reason]);
    await this.db.query('INSERT INTO contacts (id,tenant_id,case_id,kind,outcome,by_user) VALUES ($1,$2,$3,$4,$5,$6)', [randomUUID(), this.cfg.tenantId, l.case_id, 'Letter returned', `${l.kind.replace('_', ' ')} returned ${b.returnedOn}: ${b.reason}`, p.id]);
    await this.log(p, 'letter.returned', letterId, { reason: b.reason });
    // DE-4.6: tell the people who own the case, so the letter is re-sent or the client is reached another way.
    await this.alerts?.raise('returned_mail', l.case_id, `a ${l.kind.replace('_', ' ')} letter came back undelivered (${b.reason}). Check the address and contact the client another way.`);
  }
}
