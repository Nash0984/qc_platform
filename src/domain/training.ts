// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Training library and learner progress: modules and lessons are authored as drafts, verified by someone other than the author, then published; learners take quizzes, supervisors push assignments, and error-finding trends point to modules for each element. Also awards badges.
 * @module domain/training
 * @remarks
 * Data handled: staff names (display names) in progress and assignment views and aggregate finding counts by element; no client personal data is returned; every change is audited.
 * Access: `training:author`, `training:verify` and `training:manage` for authoring, verifying and managing (supervisors only for their own unit unless `user:admin`); `case:read:state` or `user:admin` widens training views to the whole State; `training:progress:team` shows an eligibility supervisor the progress of the people the eligibility system names them manager of; any signed-in person can take modules and see their own progress; trends also need `training:manage`.
 */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { one, q } from '../db/client.js';
import type { TenantConfig } from '../config.js';
import type { Audit } from '../audit/chain.js';
import { Policy, type Principal } from '../policy/permissions.js';
import { DomainError } from './errors.js';
import { stageMarks } from './stages.js';
import { ELNAME } from './codes.js';

const arr = <T extends z.ZodTypeAny>(t: T) => z.array(t).max(100).default([]);
const Question = z.object({ prompt: z.string().trim().min(5).max(500), options: z.array(z.string().trim().min(1).max(300)).min(2).max(8), correct: z.number().int().min(0), explanation: z.string().max(1000).optional() }).strict()
  .refine((q) => q.correct < q.options.length, 'correct must point at one of the options');
export const LessonSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(20).max(20000),
  /** Where the lesson's statements come from (regulation section, handbook paragraph, state policy). */
  citations: arr(z.string().trim().min(3).max(300)),
  keyTerms: arr(z.object({ term: z.string().max(100), meaning: z.string().max(1000) }).strict()),
  scenarios: arr(z.object({ title: z.string().max(200), facts: z.string().max(4000), answer: z.string().max(2000) }).strict()),
  /** Mistakes reviewers find in this area, each with what is correct. */
  commonErrors: arr(z.object({ title: z.string().max(200), explanation: z.string().max(2000) }).strict()),
  questions: arr(Question),
}).strict();
export const ModuleSchema = z.object({
  code: z.string().trim().min(2).max(40), kind: z.enum(['module', 'guide']).default('module'),
  title: z.string().trim().min(3).max(200), description: z.string().max(2000).optional(),
  element: z.number().int().optional(), program: z.string().max(40).optional(), difficulty: z.string().max(30).optional(),
  minutes: z.number().int().min(1).max(2000).optional(),
  objectives: arr(z.string().max(300)), refs: arr(z.string().max(300)), prerequisites: arr(z.string().max(40)),
  required: z.boolean().default(false),
  /** The state sets the pass mark and attempt limit; neither has a default. */
  passScore: z.number().int().min(1).max(100).optional(), maxAttempts: z.number().int().min(1).max(50).optional(),
  lessons: z.array(LessonSchema).max(60).default([]),
}).strict();

const j = (v: unknown) => JSON.stringify(v);
const unj = (s: string) => JSON.parse(s);

export class TrainingService {
  readonly policy: Policy;
  constructor(private db: Db, private cfg: TenantConfig, private audit: Audit) { this.policy = new Policy(cfg); }

  private async deny(p: Principal, action: string, why: string): Promise<never> {
    await this.audit.append({ actorId: p.id, actorRoles: p.roles, action, resourceType: 'training', resourceId: undefined, outcome: 'deny', detail: { reason: why } });
    throw new DomainError('forbidden', why, 403);
  }
  private log(p: Principal, action: string, id: string | undefined, detail: Record<string, unknown> = {}) {
    return this.audit.append({ actorId: p.id, actorRoles: p.roles, action, resourceType: 'training', resourceId: id, outcome: 'success', detail });
  }
  private can(p: Principal, perm: string) { return p.kind === 'human' && this.policy.has(p, perm); }
  private async mod(id: string) {
    const m = await one<any>(this.db, 'SELECT * FROM training_modules WHERE id=$1 AND tenant_id=$2', [id, this.cfg.tenantId]);
    if (!m) throw new DomainError('not_found', 'Module not found', 404);
    return m;
  }

  // ---- library ----
  /** Create a module (and optional lessons) as a draft. Also used to import a bundle of modules. */
  async createModule(p: Principal, input: unknown): Promise<{ id: string }> {
    if (!this.can(p, 'training:author')) return this.deny(p, 'training.module.create', 'no permission to author training');
    const b = ModuleSchema.parse(input);
    if (b.element !== undefined && !Object.hasOwn(ELNAME, String(b.element))) throw new DomainError('bad_element', `Unknown element ${b.element}`, 400);
    if (await one(this.db, 'SELECT 1 FROM training_modules WHERE tenant_id=$1 AND code=$2', [this.cfg.tenantId, b.code])) throw new DomainError('duplicate', 'A module with this code already exists', 409);
    const id = randomUUID();
    await this.db.query(`INSERT INTO training_modules (id,tenant_id,code,kind,title,description,element,program,difficulty,minutes,prerequisites,objectives,refs,required,pass_score,max_attempts,created_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
      [id, this.cfg.tenantId, b.code, b.kind, b.title, b.description ?? null, b.element ?? null, b.program ?? null, b.difficulty ?? null, b.minutes ?? null, j(b.prerequisites), j(b.objectives), j(b.refs), b.required, b.passScore ?? null, b.maxAttempts ?? null, p.id]);
    for (const [i, l] of b.lessons.entries()) await this.insertLesson(p, id, i + 1, l);
    await this.log(p, 'training.module.create', id, { code: b.code, lessons: b.lessons.length });
    return { id };
  }
  private async insertLesson(p: Principal, moduleId: string, seq: number, l: z.infer<typeof LessonSchema>) {
    await this.db.query('INSERT INTO training_lessons (id,module_id,seq,title,body,citations,key_terms,scenarios,common_errors,questions,authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [randomUUID(), moduleId, seq, l.title, l.body, j(l.citations), j(l.keyTerms), j(l.scenarios), j(l.commonErrors), j(l.questions), p.id]);
  }
  async addLesson(p: Principal, moduleId: string, input: unknown): Promise<void> {
    if (!this.can(p, 'training:author')) return this.deny(p, 'training.lesson.add', 'no permission to author training');
    const m = await this.mod(moduleId);
    if (m.status !== 'draft') throw new DomainError('wrong_state', 'Only a draft module can take new lessons', 409);
    const n = await one<any>(this.db, 'SELECT COALESCE(max(seq),0)+1 AS n FROM training_lessons WHERE module_id=$1', [moduleId]);
    await this.insertLesson(p, moduleId, Number(n.n), LessonSchema.parse(input));
    await this.log(p, 'training.lesson.add', moduleId);
  }
  /** Someone other than the author checks the lesson against its cited sources and records what they checked. */
  async verifyLesson(p: Principal, lessonId: string, note: string): Promise<void> {
    if (!this.can(p, 'training:verify')) return this.deny(p, 'training.lesson.verify', 'no permission to verify training content');
    const l = await one<any>(this.db, 'SELECT l.*, m.tenant_id FROM training_lessons l JOIN training_modules m ON m.id=l.module_id WHERE l.id=$1', [lessonId]);
    if (!l || l.tenant_id !== this.cfg.tenantId) throw new DomainError('not_found', 'Lesson not found', 404);
    if (l.authored_by === p.id) return this.deny(p, 'training.lesson.verify', 'the author cannot verify their own lesson');
    if (unj(l.citations).length === 0) throw new DomainError('no_citations', 'A lesson with no cited source cannot be verified', 409);
    const n = z.string().trim().min(10).max(1000).parse(note);
    await this.db.query(`UPDATE training_lessons SET verification='verified', verified_by=$2, verified_at=now(), verified_note=$3 WHERE id=$1`, [lessonId, p.id, n]);
    await this.log(p, 'training.lesson.verify', lessonId);
  }
  async publish(p: Principal, id: string): Promise<void> {
    if (!this.can(p, 'training:manage')) return this.deny(p, 'training.module.publish', 'no permission to publish training');
    const m = await this.mod(id);
    if (m.status !== 'draft') throw new DomainError('wrong_state', 'Only a draft can be published', 409);
    const ls = await q<any>(this.db, 'SELECT verification FROM training_lessons WHERE module_id=$1', [id]);
    if (!ls.length) throw new DomainError('no_lessons', 'A module needs at least one lesson', 409);
    if (ls.some((l) => l.verification !== 'verified')) throw new DomainError('unverified', 'Every lesson must be verified before publishing', 409);
    const quizzed = (await q<any>(this.db, 'SELECT questions FROM training_lessons WHERE module_id=$1', [id])).some((l) => unj(l.questions).length > 0);
    if (quizzed && (m.pass_score === null || m.max_attempts === null)) throw new DomainError('no_pass_mark', 'This state has not set a pass score and attempt limit for this module', 409);
    await this.db.query(`UPDATE training_modules SET status='published', published_by=$2, published_at=now() WHERE id=$1`, [id, p.id]);
    await this.log(p, 'training.module.publish', id);
  }
  async retire(p: Principal, id: string): Promise<void> {
    if (!this.can(p, 'training:manage')) return this.deny(p, 'training.module.retire', 'no permission to retire training');
    await this.mod(id);
    await this.db.query(`UPDATE training_modules SET status='retired' WHERE id=$1`, [id]);
    await this.log(p, 'training.module.retire', id);
  }
  async list(p: Principal, filter: { element?: number; status?: string } = {}) {
    if (p.kind !== 'human') return this.deny(p, 'training.list', 'sign in as a person');
    const author = this.can(p, 'training:author') || this.can(p, 'training:manage') || this.can(p, 'training:verify');
    const rows = await q<any>(this.db, `SELECT m.id, m.code, m.kind, m.title, m.description, m.element, m.program, m.difficulty, m.minutes, m.required, m.status,
        (SELECT count(*)::int FROM training_lessons WHERE module_id=m.id) AS lessons,
        c.status AS "myStatus", c.best_score AS "myScore"
      FROM training_modules m LEFT JOIN training_completions c ON c.module_id=m.id AND c.user_id=$2
      WHERE m.tenant_id=$1 AND ($3::int IS NULL OR m.element=$3) AND ($4::text IS NULL OR m.status=$4) AND ($5 OR m.status='published')
      ORDER BY m.code`, [this.cfg.tenantId, p.id, filter.element ?? null, filter.status ?? null, author]);
    return rows;
  }
  /** Lesson text for learning. Correct answers and explanations are not sent; they are returned when an attempt is scored. */
  async get(p: Principal, id: string) {
    if (p.kind !== 'human') return this.deny(p, 'training.get', 'sign in as a person');
    const m = await this.mod(id);
    const author = this.can(p, 'training:author') || this.can(p, 'training:manage') || this.can(p, 'training:verify');
    if (m.status !== 'published' && !author) throw new DomainError('not_found', 'Module not found', 404);
    const ls = await q<any>(this.db, 'SELECT * FROM training_lessons WHERE module_id=$1 ORDER BY seq', [id]);
    return {
      id: m.id, code: m.code, kind: m.kind, title: m.title, description: m.description, element: m.element, status: m.status, passScore: m.pass_score, maxAttempts: m.max_attempts,
      objectives: unj(m.objectives), refs: unj(m.refs), prerequisites: unj(m.prerequisites),
      lessons: ls.map((l) => ({
        id: l.id, seq: l.seq, title: l.title, body: l.body, citations: unj(l.citations), keyTerms: unj(l.key_terms), scenarios: unj(l.scenarios), commonErrors: unj(l.common_errors), verification: l.verification,
        questions: unj(l.questions).map((x: any) => author ? x : { prompt: x.prompt, options: x.options }),
      })),
    };
  }

  // ---- taking a module ----
  /** Score one attempt. `answers` maps lesson id to the chosen option index for each question, in order. */
  async attempt(p: Principal, moduleId: string, answers: Record<string, number[]>) {
    if (p.kind !== 'human') return this.deny(p, 'training.attempt', 'sign in as a person');
    const m = await this.mod(moduleId);
    if (m.status !== 'published') throw new DomainError('not_found', 'Module not found', 404);
    for (const pre of unj(m.prerequisites) as string[]) {
      const ok = await one(this.db, `SELECT 1 FROM training_completions c JOIN training_modules m ON m.id=c.module_id WHERE m.tenant_id=$1 AND m.code=$2 AND c.user_id=$3 AND c.status='passed'`, [this.cfg.tenantId, pre, p.id]);
      if (!ok) throw new DomainError('prerequisite', `Complete ${pre} first`, 409);
    }
    const ls = await q<any>(this.db, 'SELECT id, questions FROM training_lessons WHERE module_id=$1 ORDER BY seq', [moduleId]);
    const qs = ls.flatMap((l) => (unj(l.questions) as any[]).map((x, i) => ({ lesson: l.id, i, x })));
    if (!qs.length) throw new DomainError('no_quiz', 'This module has no questions; mark it complete instead', 409);
    const prev = await one<any>(this.db, 'SELECT * FROM training_completions WHERE module_id=$1 AND user_id=$2', [moduleId, p.id]);
    if (prev?.status === 'passed') throw new DomainError('already_passed', 'Already passed', 409);
    if (prev && prev.attempts >= m.max_attempts) throw new DomainError('no_attempts', 'No attempts left. Ask your supervisor to reset it.', 409);
    const right = qs.filter((s) => (answers[s.lesson] ?? [])[s.i] === s.x.correct).length;
    const score = Math.round((100 * right) / qs.length);
    const passed = score >= m.pass_score;
    const id = prev?.id ?? randomUUID();
    if (prev) await this.db.query(`UPDATE training_completions SET attempts=attempts+1, best_score=GREATEST(COALESCE(best_score,0),$2), status=$3, completed_at=CASE WHEN $3='passed' THEN now() ELSE NULL END WHERE id=$1`, [id, score, passed ? 'passed' : 'failed']);
    else await this.db.query(`INSERT INTO training_completions (id,tenant_id,module_id,user_id,status,best_score,attempts,completed_at) VALUES ($1,$2,$3,$4,$5,$6,1,$7)`, [id, this.cfg.tenantId, moduleId, p.id, passed ? 'passed' : 'failed', score, passed ? new Date().toISOString() : null]);
    await this.log(p, 'training.attempt', moduleId, { score, passed });
    const badges = passed ? await this.awardBadges(p.id) : [];
    return { score, passed, passScore: m.pass_score, review: qs.map((s) => ({ lesson: s.lesson, i: s.i, correct: s.x.correct, explanation: s.x.explanation ?? null })), badges };
  }
  /** For a guide or module with no quiz: the learner records that they have read it. */
  async markRead(p: Principal, moduleId: string): Promise<void> {
    if (p.kind !== 'human') return this.deny(p, 'training.read', 'sign in as a person');
    const m = await this.mod(moduleId);
    if (m.status !== 'published') throw new DomainError('not_found', 'Module not found', 404);
    const quiz = await one<any>(this.db, `SELECT 1 FROM training_lessons WHERE module_id=$1 AND questions <> '[]'`, [moduleId]);
    if (quiz) throw new DomainError('has_quiz', 'This module is completed by passing its questions', 409);
    await this.db.query(`INSERT INTO training_completions (id,tenant_id,module_id,user_id,status,attempts,completed_at) VALUES ($1,$2,$3,$4,'passed',1,now()) ON CONFLICT (module_id,user_id) DO NOTHING`, [randomUUID(), this.cfg.tenantId, moduleId, p.id]);
    await this.log(p, 'training.read', moduleId);
    await this.awardBadges(p.id);
  }
  /** A supervisor or manager lets someone try again. */
  async resetAttempts(p: Principal, moduleId: string, userId: string): Promise<void> {
    await this.assertMayManage(p, userId, 'training.reset');
    await this.db.query(`UPDATE training_completions SET attempts=0, status='in_progress' WHERE module_id=$1 AND user_id=$2 AND status<>'passed'`, [moduleId, userId]);
    await this.log(p, 'training.reset', moduleId, { userId });
  }

  // ---- push to team ----
  private async assertMayManage(p: Principal, userId: string, action: string) {
    if (!this.can(p, 'training:manage')) return this.deny(p, action, 'no permission to manage training');
    const u = await one<any>(this.db, `SELECT supervisor_id FROM users WHERE id=$1 AND tenant_id=$2 AND status='active'`, [userId, this.cfg.tenantId]);
    if (!u) throw new DomainError('not_found', 'User not found', 404);
    if (!this.can(p, 'user:admin') && u.supervisor_id !== p.id) return this.deny(p, action, 'this person is not in your unit');
  }
  /** Assign a published module to people in the supervisor's unit, with a reason and optional due date. Nothing is assigned twice. */
  async push(p: Principal, moduleId: string, input: unknown) {
    const b = z.object({ userIds: z.array(z.string()).min(1).max(500), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), reason: z.string().trim().min(3).max(300) }).strict().parse(input);
    const m = await this.mod(moduleId);
    if (m.status !== 'published') throw new DomainError('wrong_state', 'Only a published module can be assigned', 409);
    const added: string[] = [], skipped: { userId: string; reason: string }[] = [];
    for (const uid of b.userIds) {
      await this.assertMayManage(p, uid, 'training.push');
      const done = await one(this.db, `SELECT 1 FROM training_completions WHERE module_id=$1 AND user_id=$2 AND status='passed'`, [moduleId, uid]);
      if (done) { skipped.push({ userId: uid, reason: 'already passed' }); continue; }
      const r = await this.db.query(`INSERT INTO training_assignments (id,tenant_id,module_id,user_id,assigned_by,due,reason) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (module_id,user_id) DO NOTHING RETURNING id`, [randomUUID(), this.cfg.tenantId, moduleId, uid, p.id, b.due ?? null, b.reason]);
      if (r.rows.length) added.push(uid); else skipped.push({ userId: uid, reason: 'already assigned' });
    }
    await this.log(p, 'training.push', moduleId, { added: added.length, skipped: skipped.length });
    return { added, skipped };
  }
  async pushLog(p: Principal, moduleId: string) {
    if (!this.can(p, 'training:manage')) return this.deny(p, 'training.pushlog', 'no permission to manage training');
    await this.mod(moduleId);
    return q(this.db, `SELECT a.user_id AS "userId", u.display_name AS name, a.due, a.reason, a.created_at AS "assignedAt", c.status AS "status", c.best_score AS score
      FROM training_assignments a JOIN users u ON u.id=a.user_id LEFT JOIN training_completions c ON c.module_id=a.module_id AND c.user_id=a.user_id
      WHERE a.module_id=$1 ORDER BY a.created_at DESC`, [moduleId]);
  }
  /** My assigned and required modules not yet passed. */
  async mine(p: Principal) {
    if (p.kind !== 'human') return this.deny(p, 'training.mine', 'sign in as a person');
    return q(this.db, `SELECT m.id, m.code, m.title, a.due, a.reason, (a.due IS NOT NULL AND a.due < current_date) AS overdue FROM training_assignments a JOIN training_modules m ON m.id=a.module_id
      WHERE a.user_id=$1 AND m.status='published' AND NOT EXISTS (SELECT 1 FROM training_completions c WHERE c.module_id=a.module_id AND c.user_id=a.user_id AND c.status='passed') ORDER BY a.due NULLS LAST`, [p.id]);
  }
  /** Who in my unit has passed what. */
  async progress(p: Principal) {
    // An IEE supervisor sees training progress for the people the eligibility system names them as manager of, and no one else.
    if (this.can(p, 'training:progress:team') && !this.can(p, 'training:manage')) {
      if (!p.staffRef) throw new DomainError('no_staff_ref', 'Your sign-in did not carry your staff id from the eligibility system.', 409);
      return q(this.db, `SELECT u.id AS "userId", u.display_name AS name, u.grade,
        (SELECT count(*)::int FROM training_completions c WHERE c.user_id=u.id AND c.status='passed') AS passed,
        (SELECT count(*)::int FROM training_assignments a JOIN training_modules m ON m.id=a.module_id WHERE a.user_id=u.id AND m.status='published'
           AND NOT EXISTS (SELECT 1 FROM training_completions c WHERE c.module_id=a.module_id AND c.user_id=u.id AND c.status='passed')) AS outstanding
        FROM users u WHERE u.tenant_id=$1 AND u.status='active' AND u.staff_manager_ref=$2 ORDER BY u.display_name`, [this.cfg.tenantId, p.staffRef]);
    }
    if (!this.can(p, 'training:manage')) return this.deny(p, 'training.progress', 'no permission to manage training');
    const all = this.can(p, 'user:admin');
    return q(this.db, `SELECT u.id AS "userId", u.display_name AS name, u.grade,
        (SELECT count(*)::int FROM training_completions c WHERE c.user_id=u.id AND c.status='passed') AS passed,
        (SELECT count(*)::int FROM training_assignments a JOIN training_modules m ON m.id=a.module_id WHERE a.user_id=u.id AND m.status='published'
           AND NOT EXISTS (SELECT 1 FROM training_completions c WHERE c.module_id=a.module_id AND c.user_id=u.id AND c.status='passed')) AS outstanding
      FROM users u WHERE u.tenant_id=$1 AND u.status='active' AND ($2 OR u.supervisor_id=$3) ORDER BY u.display_name`, [this.cfg.tenantId, all, p.id]);
  }

  // ---- error trends ----
  /** Findings by element in the latest `months` of cleared sample months against the `months` before, with the modules that target each element. */
  async errorTrends(p: Principal, endMonth: string, months: number) {
    if (!this.can(p, 'training:manage')) return this.deny(p, 'training.trends', 'no permission to manage training');
    const b = z.object({ endMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), months: z.number().int().min(1).max(24) }).parse({ endMonth, months });
    const shift = (ym: string, n: number) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
    const curFrom = shift(b.endMonth, -(b.months - 1)), prevFrom = shift(b.endMonth, -(2 * b.months - 1));
    const all = this.can(p, 'user:admin') || this.can(p, 'case:read:state');
    const rows = await q<any>(this.db, `SELECT c.sample_month, c.data FROM cases c WHERE c.tenant_id=$1 AND c.stage>=$2 AND c.sample_month BETWEEN $3 AND $4 AND ($5 OR c.reviewer_id IN (SELECT id FROM users WHERE supervisor_id=$6))`,
      [this.cfg.tenantId, stageMarks(this.cfg).cleared, prevFrom, b.endMonth, all, p.id]);
    const cnt: Record<string, { cur: number; prev: number }> = {};
    for (const r of rows) for (const f of JSON.parse(r.data).findings ?? []) { const e = (cnt[f.elem] ??= { cur: 0, prev: 0 }); if (r.sample_month >= curFrom) e.cur++; else e.prev++; }
    const mods = await q<any>(this.db, `SELECT element, code, title FROM training_modules WHERE tenant_id=$1 AND status='published' AND element IS NOT NULL`, [this.cfg.tenantId]);
    const out = Object.entries(cnt).map(([elem, c]) => ({
      element: Number(elem), name: (ELNAME as Record<string, string>)[elem] ?? `Element ${elem}`, current: c.cur, previous: c.prev,
      trend: c.cur > c.prev ? 'up' : c.cur < c.prev ? 'down' : 'steady',
      modules: mods.filter((m) => m.element === Number(elem)).map((m) => ({ code: m.code, title: m.title })),
    })).sort((a, z) => z.current - a.current);
    await this.log(p, 'training.trends', undefined, { endMonth: b.endMonth, months: b.months });
    return { window: { current: [curFrom, b.endMonth], previous: [prevFrom, shift(b.endMonth, -b.months)] }, elements: out, uncovered: out.filter((o) => o.current > 0 && o.modules.length === 0).map((o) => o.element) };
  }

  // ---- badges ----
  async createBadge(p: Principal, input: unknown): Promise<{ id: string }> {
    if (!this.can(p, 'training:manage')) return this.deny(p, 'training.badge.create', 'no permission to manage training');
    const b = z.object({ code: z.string().trim().min(2).max(40), title: z.string().trim().min(2).max(100), moduleId: z.string().optional(), modulesNeeded: z.number().int().min(1).max(500).optional() }).strict()
      .refine((x) => (x.moduleId === undefined) !== (x.modulesNeeded === undefined), 'give either a module or a number of modules, not both').parse(input);
    if (b.moduleId) await this.mod(b.moduleId);
    const id = randomUUID();
    await this.db.query('INSERT INTO training_badges (id,tenant_id,code,title,module_id,modules_needed) VALUES ($1,$2,$3,$4,$5,$6)', [id, this.cfg.tenantId, b.code, b.title, b.moduleId ?? null, b.modulesNeeded ?? null]);
    await this.log(p, 'training.badge.create', id, { code: b.code });
    return { id };
  }
  private async awardBadges(userId: string): Promise<string[]> {
    const passed = Number((await one<any>(this.db, `SELECT count(*)::int AS n FROM training_completions WHERE user_id=$1 AND status='passed'`, [userId]))!.n);
    const rows = await q<any>(this.db, `SELECT b.id, b.title FROM training_badges b WHERE b.tenant_id=$1 AND NOT EXISTS (SELECT 1 FROM training_badge_awards a WHERE a.badge_id=b.id AND a.user_id=$2)
      AND ((b.module_id IS NOT NULL AND EXISTS (SELECT 1 FROM training_completions c WHERE c.module_id=b.module_id AND c.user_id=$2 AND c.status='passed')) OR (b.modules_needed IS NOT NULL AND $3 >= b.modules_needed))`, [this.cfg.tenantId, userId, passed]);
    for (const r of rows) await this.db.query('INSERT INTO training_badge_awards (badge_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [r.id, userId]);
    return rows.map((r) => r.title);
  }
  async myBadges(p: Principal) {
    if (p.kind !== 'human') return this.deny(p, 'training.badges', 'sign in as a person');
    return q(this.db, `SELECT b.code, b.title, a.awarded_at AS "awardedAt" FROM training_badge_awards a JOIN training_badges b ON b.id=a.badge_id WHERE a.user_id=$1 ORDER BY a.awarded_at`, [p.id]);
  }
}
