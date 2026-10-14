// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the web application: wires services and routes, session, CSRF and sign-in stage checks, security headers, rate limits and error handling, and registers all API routes.
 * @module app
 * @see docs/ARCHITECTURE.md; docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Handles case data, client contact details, documents and credentials by delegating to the services; session tokens are stored hashed and cookies are HttpOnly and SameSite strict.
 * Access: checks sign-in, CSRF and completed MFA for every /api route. The routes defined here also gate on `coaching:read:unit` (and `coaching:read:state` for the director's statewide view), `ca:read` and `ca:write` (cause-and-analysis), `user:admin`, `config:read`, `audit:read` and `audit:verify`; every other permission is enforced in the services these routes call.
 */
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fstatic from '@fastify/static';
import { z } from 'zod';
import { fileURLToPath } from 'node:url';
import type { Principal } from './policy/permissions.js';
import type { Db } from './db/client.js';
import { one, q } from './db/client.js';
import type { TenantConfig } from './config.js';
import { Audit } from './audit/chain.js';
import { AuthError, AuthService } from './auth/service.js';
import { Federation } from './auth/federation.js';
import { WebAuthn } from './auth/webauthn.js';
import { CaseService, DomainError } from './domain/cases.js';
import { CAUSE, DISC, ELEMS, ELNAME, ELNAT, FIND, NAT, OCC } from './domain/codes.js';
import { QcRules } from './domain/qcRules.js';
import { seedRules } from './rules/store.js';
import { loadRuleRecords, RuleSet, RuleError } from './rules/index.js';
import { utilityStandard } from './domain/utility.js';
import { asOfSampleMonth, type Inputs } from './domain/calc.js';
import { costShare } from './domain/costshare.js';
import { DisputeService } from './domain/disputes.js';
import { registerRuleRoutes } from './routes/rules.js';
import { registerRuleChangeRoutes } from './routes/ruleChanges.js';
import { RuleChangeService } from './domain/ruleChanges.js';
import { registerPolicyDocumentRoutes } from './routes/policyDocuments.js';
import { registerPolicyChatRoutes } from './routes/policyChat.js';
import { PolicyChatService } from './domain/policyChat/service.js';
import { registerDocumentRoutes } from './routes/documents.js';
import { DocumentService } from './domain/documents/service.js';
import { registerSampleRoutes } from './routes/sample.js';
import { registerIdentityRoutes } from './routes/identity.js';
import { IdentityService } from './domain/identity.js';
import { openDecisions } from './domain/deployment.js';
import { registerReportRoutes } from './routes/reports.js';
import { ReviewerReportService } from './domain/reviewerReports.js';
import { SampleService } from './domain/sampleService.js';
import { OfficialRates } from './domain/officialRates.js';
import { PolicyDocumentService } from './domain/policyDocuments.js';
import { registerNotificationRoutes } from './routes/notifications.js';
import { NotificationService } from './domain/notify/service.js';
import { registerAlertRoutes } from './routes/alerts.js';
import { AlertService } from './domain/alerts.js';
import { registerLetterRoutes } from './routes/letters.js';
import { OpsService, assertDeployment } from './domain/ops.js';
import { registerOpsRoutes } from './routes/ops.js';
import { registerAccessRoutes } from './routes/access.js';
import { registerIeeRoutes } from './routes/iee.js';
import { registerSecondLookRoutes } from './routes/secondLook.js';
import { SecondLookService } from './domain/secondLookService.js';
import { SecondLookSettingsService } from './domain/secondLookSettings.js';
import { MappingRegistry } from './iee/mappingRegistry.js';
import { IeeExtractStore } from './iee/extractStore.js';
import { IeeRecompute } from './iee/recompute.js';
import { caseKeyFrom } from './iee/loadRun.js';
import { loadDataKey } from './auth/crypto.js';
import { AccessSettingsService } from './domain/accessSettings.js';
import { BreakGlassService } from './auth/breakGlass.js';
import { RegionalService } from './domain/regional.js';
import { LetterService } from './domain/letters.js';
import { registerTrainingRoutes } from './routes/training.js';
import { TrainingService } from './domain/training.js';
import { registerCallCenterRoutes } from './routes/callcenter.js';
import { CallCenterService } from './domain/callcenter.js';
import { stageMarks, syncWorkflowMarks } from './domain/stages.js';
import { startSecurityExport } from './audit/siem.js';
import { registerScimRoutes } from './routes/scim.js';
import { registerStaffRoutes } from './routes/staff.js';
import { StaffService } from './domain/staff.js';
import { eligibilitySchema } from './domain/eligibility.js';

declare module 'fastify' { interface FastifyRequest { sess?: Awaited<ReturnType<AuthService['getSession']>>; } }

/** Whole cents. */
const cents = z.number().int().min(0);
const todayYmd = () => new Date().toISOString().slice(0, 10);

export interface Deps { db: Db; cfg: TenantConfig; key: Buffer; baseUrl: string; secureCookies?: boolean; rpId?: string; /** IP/CIDR list of the reverse proxies to trust for X-Forwarded-*; unset = trust none (req.ip is the socket peer). */ trustedProxies?: string[]; }

export async function buildApp(d: Deps): Promise<{ app: FastifyInstance; audit: Audit; auth: AuthService; svc: CaseService; qc: QcRules; disputes: DisputeService; bg: BreakGlassService; access: AccessSettingsService }> {
  const app = Fastify({ logger: false, trustProxy: d.trustedProxies?.length ? d.trustedProxies : false });
  const audit = new Audit(d.db, d.cfg.tenantId);
  const auth = new AuthService(d.db, d.cfg, audit, d.key);
  await seedRules(d.db);
  await syncWorkflowMarks(d.db, d.cfg);
  await assertDeployment(d.db, d.cfg);
  const qc = await QcRules.fromDb(d.db, d.cfg.brand.stateCode);
  const svc = new CaseService(d.db, d.cfg, audit, qc);
  const bg = new BreakGlassService(d.db, d.cfg, audit, auth);
  const access = new AccessSettingsService(d.db, d.cfg, audit);
  await access.sweep();
  await access.recompute();
  const disputes = new DisputeService(d.db, d.cfg, audit, qc);
  const fed = new Federation(d.db, d.cfg, audit, auth, d.baseUrl);
  const origin = new URL(d.baseUrl);
  const wa = new WebAuthn(d.db, audit, auth, { id: d.rpId ?? origin.hostname, name: d.cfg.brand.product, origin: origin.origin });
  const cookieName = d.cfg.auth.session.cookie;
  const secure = d.secureCookies ?? origin.protocol === 'https:';

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff').header('X-Frame-Options', 'DENY').header('Referrer-Policy', 'no-referrer');
    // Case data is never cached. The one exception is the built web app, whose static handler sets its own caching below.
    if (!reply.getHeader('cache-control')) reply.header('Cache-Control', 'no-store');
    reply
      .header('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    if (secure) reply.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  });

  app.setErrorHandler((err: any, _req, reply) => {
    if (err instanceof AuthError || err instanceof DomainError) return reply.status(err.status).send({ error: err.code, message: err.message, detail: (err as any).extra });
    if (err instanceof z.ZodError) return reply.status(400).send({ error: 'invalid_input', message: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') });
    if (err.statusCode && err.statusCode < 500) return reply.status(err.statusCode).send({ error: err.code ?? 'bad_request', message: err.message });
    console.error(err);
    return reply.status(500).send({ error: 'server_error', message: 'Something went wrong' });
  });

  const ctxOf = (req: FastifyRequest) => ({ ip: req.ip, ua: String(req.headers['user-agent'] ?? '') });
  const setCookie = (reply: FastifyReply, tok: string) => reply.setCookie(cookieName, tok, { httpOnly: true, sameSite: 'strict', secure, path: '/', maxAge: d.cfg.auth.session.absoluteHours * 3600 });

  // Principals the gate has already resolved from a valid API key, so a route does not look the key up twice.
  const keyed = new WeakMap<object, Principal>();
  // session + CSRF + stage enforcement
  app.addHook('preHandler', async (req, reply) => {
    req.sess = await auth.getSession(req.cookies[cookieName]);
    const url = req.url.split('?')[0];
    if (!url.startsWith('/api/')) return;
    const pub = ['/api/auth/login', '/api/auth/me', '/api/auth/providers', '/api/health', '/api/config/public', '/api/notifications/inbound'].includes(url) || url.startsWith('/scim/v2/') || url.startsWith('/api/auth/oidc/') || url.startsWith('/api/auth/saml/');
    // Service principals use API keys: no cookies, no CSRF, no MFA stage. The key must still be valid here, so a route that
    // forgets to check who is calling cannot be opened by sending any header that merely starts with "Bearer qcp_".
    // The sign-in routes under /api/auth/ are session-only, so a key is not accepted there.
    const authorization = String(req.headers.authorization ?? '');
    if (!pub && authorization.startsWith('Bearer qcp_') && !url.startsWith('/api/auth/')) {
      const p = await auth.principalFromApiKey(authorization.slice(7));
      if (!p) return reply.status(401).send({ error: 'bad_key', message: 'Invalid API key' });
      keyed.set(req, p);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.sess && !url.startsWith('/api/auth/login')) {
      if (req.headers['x-csrf-token'] !== req.sess.csrf) return reply.status(403).send({ error: 'csrf', message: 'Missing or invalid CSRF token' });
    }
    if (pub) return;
    if (!req.sess) return reply.status(401).send({ error: 'unauthenticated', message: 'Sign in required' });
    if (req.sess.stage !== 'full' && !url.startsWith('/api/auth/') ) return reply.status(403).send({ error: 'mfa_required', message: 'Complete multi-factor authentication first', stage: req.sess.stage });
  });

  const need = (req: FastifyRequest) => { if (!req.sess || req.sess.stage !== 'full') throw new AuthError('unauthenticated', 'Sign in required', 401); return req.sess; };
  const principalOf = async (req: FastifyRequest) => {
    const resolved = keyed.get(req); if (resolved) return resolved;
    const h = String(req.headers.authorization ?? '');
    if (h.startsWith('Bearer qcp_')) { const p = await auth.principalFromApiKey(h.slice(7)); if (!p) throw new AuthError('bad_key', 'Invalid API key', 401); return p; }
    return need(req).principal;
  };

  // ---------- public ----------
  app.get('/api/health', async () => ({ ok: true }));
  // What this deployment is and what its State has yet to decide. Needs a full session; holds no secrets.
  app.get('/api/config/deployment', async (req) => { await principalOf(req); return { tenantId: d.cfg.tenantId, brand: d.cfg.brand, environment: d.cfg.environment, roles: Object.keys(d.cfg.roles), stages: d.cfg.workflow.stages, openDecisions: openDecisions(d.cfg) }; });
  app.get('/api/config/public', async () => ({ brand: d.cfg.brand, vocabulary: d.cfg.vocabulary, stageMarks: stageMarks(d.cfg), environment: d.cfg.environment, callCenterEnabled: !!d.cfg.callCenter?.enabled && !!process.env.CALL_HASH_KEY, providers: fed.list(), mfaMethods: d.cfg.auth.mfa.methods }));
  app.get('/api/auth/providers', async () => fed.list());

  // ---------- authentication ----------
  app.post('/api/auth/login', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = z.object({ email: z.string().email(), password: z.string().min(1).max(256) }).parse(req.body);
    await bg.sweep();
    const s = await auth.login(b.email, b.password, ctxOf(req));
    await bg.recordUse(b.email, req.ip);
    setCookie(reply, s.token);
    return { stage: s.stage, csrf: s.csrf };
  });
  app.get('/api/auth/me', async (req) => {
    const s = req.sess; if (!s) return { authenticated: false };
    const p = s.principal;
    const perms = [...auth.policy.permissionsOf(p)];
    return { authenticated: true, stage: s.stage, csrf: s.csrf, user: { id: s.user.id, email: s.user.email, name: s.user.display_name, office: s.user.office, roles: p.roles, kind: p.kind }, aal: p.aal, permissions: perms, stepUpValid: !!(p.mfaAt && Date.now() - p.mfaAt.getTime() <= d.cfg.auth.mfa.stepUpMinutes * 60_000) };
  });
  app.post('/api/auth/logout', async (req, reply) => { if (req.sess) await auth.logout(req.sess.idHash, req.sess.userId); reply.clearCookie(cookieName, { path: '/' }); return { ok: true }; });
  app.post('/api/auth/mfa/totp/enroll/start', async (req) => { const s = req.sess!; return auth.startTotpEnroll(s, s.user.email); });
  app.post('/api/auth/mfa/totp/enroll/confirm', async (req) => { const b = z.object({ code: z.string() }).parse(req.body); return auth.confirmTotpEnroll(req.sess!, b.code, ctxOf(req)); });
  app.post('/api/auth/mfa/verify', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    const b = z.object({ code: z.string().optional(), recoveryCode: z.string().optional() }).parse(req.body);
    if (req.sess!.stage === 'enroll') throw new AuthError('enroll_first', 'Set up an authenticator first', 403);
    if (b.recoveryCode) await auth.verifyRecovery(req.sess!, b.recoveryCode); else await auth.verifyTotp(req.sess!, b.code ?? '', 'login');
    return { ok: true };
  });
  app.post('/api/auth/stepup', { config: { rateLimit: { max: 15, timeWindow: '1 minute' } } }, async (req) => {
    const s = need(req); const b = z.object({ code: z.string() }).parse(req.body);
    await auth.verifyTotp(s, b.code, 'stepup'); return { ok: true };
  });
  app.post('/api/auth/webauthn/register/options', async (req) => wa.registerOptions(req.sess!, req.sess!.user.email));
  app.post('/api/auth/webauthn/register/verify', async (req) => { await wa.registerVerify(req.sess!, (req.body as any).response, (req.body as any).label); return { ok: true }; });
  app.post('/api/auth/webauthn/auth/options', async (req) => wa.authOptions(req.sess!));
  app.post('/api/auth/webauthn/auth/verify', async (req) => { await wa.authVerify(req.sess!, (req.body as any).response, (req.body as any).purpose === 'stepup' ? 'stepup' : 'login'); return { ok: true }; });

  app.get('/api/auth/oidc/:id/start', async (req, reply) => reply.redirect(await fed.oidcStart((req.params as any).id)));
  app.get('/api/auth/oidc/:id/callback', async (req, reply) => {
    const u = new URL(req.url, d.baseUrl);
    const s = await fed.oidcCallback((req.params as any).id, u, ctxOf(req)); setCookie(reply, s.token); return reply.redirect('/');
  });
  app.get('/api/auth/saml/:id/login', async (req, reply) => reply.redirect(await fed.samlStart((req.params as any).id)));
  app.post('/api/auth/saml/:id/acs', async (req, reply) => { const s = await fed.samlAcs((req.params as any).id, req.body as any, ctxOf(req)); setCookie(reply, s.token); return reply.redirect('/'); });

  // ---------- reference data ----------
  app.get('/api/reference', async () => ({ ELEMS, ELNAME, ELNAT, NAT, CAUSE, DISC, OCC, FIND, stages: d.cfg.workflow.stages, dispositionDays: qc.dispositionDays(todayYmd().slice(0, 7)) }));

  // ---------- cases ----------
  const parseIntake = (body: unknown) => {
    const Inp = z.object({ hh: z.number().int().min(1).max(30), ed: z.boolean(), cat: z.boolean(), earned: cents, unearned: cents, medical: cents, depcare: cents, child: cents, rent: cents, util: cents, homeless: z.boolean(), homelessActual: z.boolean().optional(), initial: z.boolean().optional(), elig: eligibilitySchema.optional() });
    return z.object({ reviewNo: z.string(), caseNumber: z.string().min(1).max(10), type: z.enum(['Active', 'Negative']), sampleMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), office: z.string(), ewRef: z.string().max(60).nullish(), face: z.object({ head: z.string(), hh: z.number(), program: z.string(), participation: z.string(), address: z.string().optional() }), ew: Inp }).parse(body)
  };
  app.post('/api/intake', { config: { rateLimit: { max: 600, timeWindow: '1 minute' } } }, async (req) => {
    const p = await principalOf(req);
    const b = parseIntake(req.body);
    return { id: await svc.intake(p, b) };
  });
  app.post('/api/intake/batch', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req) => {
    const p = await principalOf(req);
    const rows = z.object({ records: z.array(z.any()).min(1).max(5000) }).parse(req.body).records;
    const created: string[] = [], rejected: { index: number; reason: string }[] = [];
    for (let k = 0; k < rows.length; k++) {
      try { created.push(await svc.intake(p, parseIntake(rows[k]))); }
      catch (e: any) { if (e?.status === 403) throw e; rejected.push({ index: k, reason: e?.code === 'duplicate' ? 'already loaded' : String(e?.message ?? 'invalid').slice(0, 200) }); }
    }
    return { created: created.length, rejected };
  });
  app.get('/api/findings/mine', async (req) => svc.staffFindings(await principalOf(req)));
  app.get('/api/cases', async (req) => svc.list(await principalOf(req)));
  app.get('/api/cases/:id', async (req) => svc.get(await principalOf(req), (req.params as any).id));
  // The State's utility standard for this case's QC finding, from the rules, next to the amount the reviewer entered. A difference is a flag: the household may use actual costs.
  app.get('/api/cases/:id/utility-check', async (req) => {
    const c: any = await svc.get(await principalOf(req), (req.params as any).id);
    const sq = c.data.sq as Inputs; const state = d.cfg.brand.stateCode;
    if (!state) return { status: 'no_state', reason: 'The State is not configured' };
    if (!sq.uf) return { status: 'facts_missing', reason: 'Record the utility facts first' };
    const asOf = asOfSampleMonth(c.summary.sampleMonth);
    try {
      const r = utilityStandard({ hh: sq.hh, ed: sq.ed, ...sq.uf }, { rules: new RuleSet(await loadRuleRecords(d.db)), scope: { asOf, state } });
      return { ...r, asOf, entered: sq.util, relation: r.amount === null ? 'unknown' : r.amount === sq.util ? 'equals' : 'differs' };
    } catch (e: any) { if (e instanceof RuleError) return { status: 'error', reason: e.message }; throw e; }
  });
  app.post('/api/cases/:id/assign', async (req) => { const b = z.object({ reviewerId: z.string(), reason: z.string().optional() }).parse(req.body); await svc.assign(await principalOf(req), (req.params as any).id, b.reviewerId, b.reason); return { ok: true }; });
  app.patch('/api/cases/:id', async (req) => {
    const b = z.object({ version: z.number().int().nonnegative(), patch: z.record(z.string(), z.any()) }).parse(req.body);
    await svc.update(await principalOf(req), (req.params as any).id, b.patch as any, b.version); return { ok: true };
  });
  app.get('/api/board', async (req) => svc.board(await principalOf(req)));
  app.get('/api/board/stream', async (req, reply) => {
    const p = await principalOf(req);
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.write(': connected\n\n');
    const off = svc.subscribe(p, (e) => res.write(`data: ${JSON.stringify(e)}\n\n`));
    const beat = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.raw.on('close', () => { clearInterval(beat); off(); });
  });
  app.get('/api/cases/:id/events', async (req) => svc.events(await principalOf(req), (req.params as any).id));
  app.post('/api/cases/:id/move-stage', async (req) => { const b = z.object({ toStage: z.number().int(), reason: z.string(), version: z.number().int().nonnegative() }).parse(req.body); await svc.moveStage(await principalOf(req), (req.params as any).id, b.toStage, b.reason, b.version); return { ok: true }; });
  app.post('/api/cases/:id/advance', async (req) => { const b = z.object({ version: z.number().int().nonnegative() }).parse(req.body); await svc.advance(await principalOf(req), (req.params as any).id, b.version); return { ok: true }; });
  app.post('/api/cases/:id/clearance', async (req) => {
    const b = z.object({ decision: z.enum(['cleared', 'returned']), comment: z.string().optional(), amendments: z.array(z.object({ field: z.string(), from: z.any(), to: z.any(), reason: z.string() })).optional() }).parse(req.body);
    await svc.clearance(await principalOf(req), (req.params as any).id, b); return { ok: true };
  });

  app.post('/api/cases/:id/contacts', async (req) => { const b = z.object({ kind: z.string(), outcome: z.string() }).parse(req.body); return { id: await svc.addContact(await principalOf(req), (req.params as any).id, b.kind, b.outcome) }; });
  app.get('/api/cases/:id/record', async (req) => svc.recordPreview(await principalOf(req), (req.params as any).id));
  app.get('/api/cases/:id/letters/:task', async (req) => svc.draftLetter(await principalOf(req), (req.params as any).id, (req.params as any).task));

  // ---------- disputes and arbitration (Handbook 310 chapter 14) ----------
  const D = z.object({ letterReceived: z.string(), finding: z.string(), disposedOn: z.string().optional() });
  app.get('/api/disputes', async (req) => disputes.list(await principalOf(req)));
  app.get('/api/disputes/:id', async (req) => disputes.get(await principalOf(req), (req.params as any).id));
  app.post('/api/cases/:id/disputes', async (req) => ({ id: await disputes.open(await principalOf(req), (req.params as any).id, D.parse(req.body)) }));
  app.post('/api/disputes/:id/revised-letter', async (req) => { await disputes.reviseLetter(await principalOf(req), (req.params as any).id, D.pick({ letterReceived: true, finding: true }).parse(req.body)); return { ok: true }; });
  app.put('/api/disputes/:id/packet', async (req) => { await disputes.setPacket(await principalOf(req), (req.params as any).id, z.record(z.string(), z.boolean()).parse(req.body)); return { ok: true }; });
  app.post('/api/disputes/:id/arbitration-request', async (req) => { await disputes.requestArbitration(await principalOf(req), (req.params as any).id, z.object({ requestDate: z.string(), basis: z.enum(['postmark', 'email received']), regionCopiedOn: z.string(), reason: z.string() }).parse(req.body)); return { ok: true }; });
  app.post('/api/disputes/:id/decision', async (req) => { await disputes.recordDecision(await principalOf(req), (req.params as any).id, z.object({ decision: z.string(), decisionDate: z.string(), note: z.string() }).parse(req.body)); return { ok: true }; });
  app.post('/api/disputes/:id/close', async (req) => { await disputes.close(await principalOf(req), (req.params as any).id, z.object({ reason: z.string() }).parse(req.body).reason); return { ok: true }; });

  // ---------- human-in-the-loop queue ----------
  app.get('/api/hitl', async (req) => svc.hitlQueue(await principalOf(req)));
  app.post('/api/hitl/:id/decide', async (req) => { const b = z.object({ accept: z.boolean(), reason: z.string().default('') }).parse(req.body); await svc.decideSuggestion(await principalOf(req), (req.params as any).id, b.accept, b.reason); return { ok: true }; });
  app.get('/api/how-it-works', async (req) => {
    need(req);
    return { vocabulary: d.cfg.vocabulary, roles: Object.fromEntries(Object.entries(d.cfg.roles).map(([k, r]) => [k, { kind: r.kind, label: d.cfg.vocabulary[k] ?? k, permissions: r.permissions, duties: r.duties, postTransmissionOnly: !!r.postTransmissionOnly, readOnly: !!r.readOnly }])), gates: d.cfg.humanGates, sod: d.cfg.separationOfDuties, exclusions: d.cfg.roleExclusions, auth: { mfa: d.cfg.auth.mfa, session: d.cfg.auth.session, lockout: d.cfg.auth.lockout, passwordMin: d.cfg.auth.password.minLength }, workflow: d.cfg.workflow, params: qc.parametersInForce(todayYmd()) };
  });
  registerRuleRoutes(app, { db: d.db, need, today: todayYmd });
  registerPolicyDocumentRoutes(app, { svc: new PolicyDocumentService(d.db, d.cfg, audit), principalOf });
  if (process.env.SIEM_URL) {
    const stop = startSecurityExport(audit, { url: process.env.SIEM_URL, token: process.env.SIEM_TOKEN });
    app.addHook('onClose', async () => { stop(); });
  }
  const notifySvc = new NotificationService(d.db, d.cfg, audit);
  registerNotificationRoutes(app, { svc: notifySvc, principalOf });
  const alertSvc = new AlertService(d.db, d.cfg, audit);
  registerAlertRoutes(app, { svc: alertSvc, principalOf });
  // Background work runs only when the state has configured notifications, and never in tests unless QCP_SCHEDULER=1.
  if (d.cfg.notifications && process.env.QCP_SCHEDULER === '1') {
    const safe = (label: string, f: () => Promise<unknown>) => () => { f().catch((e) => app.log.error({ err: String(e) }, `${label} failed`)); };
    const timers = [
      setInterval(safe('notifications', () => notifySvc.dispatchDue()), 60_000),
      setInterval(safe('reminders', () => notifySvc.scheduleReminders()), 60 * 60_000),
      setInterval(safe('break-glass expiry', () => bg.sweep()), 60_000),
      setInterval(safe('access changes', () => access.sweep()), 60_000),
      setInterval(safe('alerts', () => alertSvc.evaluate()), 15 * 60_000),
      setInterval(safe('alert digests', async () => { const h = new Date(); if (h.getUTCHours() === 12 && h.getUTCMinutes() < 15) await alertSvc.sendDigests(); }), 15 * 60_000),
    ];
    app.addHook('onClose', async () => { timers.forEach(clearInterval); });
  }
  registerLetterRoutes(app, { svc: new LetterService(d.db, d.cfg, audit, alertSvc), principalOf });
  const regional = new RegionalService(d.db, d.cfg, audit, disputes);
  app.get('/api/cases/:id/regional-outcomes', async (req) => regional.list(await principalOf(req), (req.params as any).id));
  app.post('/api/cases/:id/regional-outcomes', async (req) => regional.record(await principalOf(req), (req.params as any).id, req.body));
  app.get('/api/break-glass', async (req) => bg.list(await principalOf(req)));
  app.post('/api/break-glass/provision', async (req) => bg.provision(await principalOf(req), z.object({ password: z.string() }).parse(req.body).password));
  app.post('/api/break-glass/requests', async (req) => bg.request(await principalOf(req), z.object({ reason: z.string() }).parse(req.body).reason));
  app.post('/api/break-glass/requests/:id/approve', async (req) => bg.approve(await principalOf(req), (req.params as any).id));
  app.post('/api/break-glass/requests/:id/close', async (req) => { await bg.close(await principalOf(req), (req.params as any).id); return { ok: true }; });
  registerAccessRoutes(app, { svc: access, principalOf });
  registerIeeRoutes(app, { registry: new MappingRegistry(d.db, d.cfg, audit), store: new IeeExtractStore(d.db, d.cfg, audit), recompute: new IeeRecompute(d.db, d.cfg, audit), caseKey: () => caseKeyFrom(loadDataKey()), principalOf });
  registerSecondLookRoutes(app, { readCase: (pr, id) => svc.get(pr, id), svc: new SecondLookService(d.db, d.cfg, audit, qc), settings: new SecondLookSettingsService(d.db, d.cfg, audit), principalOf });
  registerOpsRoutes(app, { svc: new OpsService(d.db, d.cfg, audit), db: d.db, cfg: d.cfg, principalOf });
  registerTrainingRoutes(app, { svc: new TrainingService(d.db, d.cfg, audit), principalOf });
  registerCallCenterRoutes(app, { svc: new CallCenterService(d.db, d.cfg, audit), principalOf });
  registerScimRoutes(app, { db: d.db, cfg: d.cfg, audit, auth });
  registerStaffRoutes(app, { svc: new StaffService(d.db, d.cfg, audit), principalOf });
  registerPolicyChatRoutes(app, { svc: new PolicyChatService(d.db, d.cfg, audit, svc, todayYmd), principalOf });
  registerSampleRoutes(app, { svc: new SampleService(d.db, d.cfg, audit, svc, qc, new OfficialRates()), principalOf });
  registerIdentityRoutes(app, { svc: new IdentityService(d.db, d.cfg, audit, svc, d.key), principalOf });
  registerReportRoutes(app, { svc: new ReviewerReportService(d.db, d.cfg, audit), principalOf });
  registerDocumentRoutes(app, { svc: new DocumentService(d.db, d.cfg, audit, todayYmd), principalOf });
  registerRuleChangeRoutes(app, { svc: new RuleChangeService(d.db, d.cfg, audit, qc, todayYmd), principalOf });
  app.get('/api/gates', async () => ({ gates: d.cfg.humanGates, sod: d.cfg.separationOfDuties }));

  // ---------- transmittals ----------
  app.get('/api/transmittals', async (req) => svc.listTransmittals(await principalOf(req)));
  app.post('/api/transmittals', async (req) => { const b = z.object({ fiscalYear: z.number().int() }).parse(req.body); return svc.draftTransmittal(await principalOf(req), b.fiscalYear); });
  app.get('/api/transmittals/:id', async (req) => { const t = await svc.getTransmittal(await principalOf(req), (req.params as any).id); return { id: t.id, status: t.status, count: t.review_count, hash: t.file_hash, file: t.file_text }; });
  app.post('/api/transmittals/:id/approve', async (req) => { await svc.approveTransmittal(await principalOf(req), (req.params as any).id); return { ok: true }; });

  // ---------- analytics, coaching ----------
  app.get('/api/analytics', async (req) => svc.analytics(await principalOf(req)));
  app.get('/api/cost-share', async (req) => {
    const p = await principalOf(req); if (auth.policy.analyticsScope(p) === 'none') throw new AuthError('forbidden', 'Not permitted', 403);
    const b = z.object({ per: z.coerce.number().min(0).max(100), benefitCosts: z.coerce.number().int().min(0), fiscalYear: z.coerce.number().int().min(2000).max(2100).optional() }).parse(req.query);
    // A fiscal year starts on 1 October of the year before its number; without one, today's date decides.
    return costShare(b.per, b.benefitCosts, qc.costShareTiers(b.fiscalYear ? `${b.fiscalYear - 1}-10-01` : todayYmd()));
  });
  app.get('/api/coaching', async (req) => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'coaching:read:unit')) { await audit.append({ actorId: p.id, action: 'coaching.read', outcome: 'deny' }); throw new AuthError('forbidden', 'Not permitted', 403); }
    // Reviewer quality view: workload and rework rates only. Deliberately NOT error counts per reviewer (QC Policy Memo 16-02: metrics must not incentivize undercounting errors). Error types by reviewer exist only as a supervisor-only training report, /api/reports/error-types, labelled not for ranking.
    const statewide = auth.policy.has(p, 'coaching:read:state'); // the director oversees all supervisors; a supervisor sees only their own reviewers
    const rows = await q<any>(d.db, `SELECT u.id, u.display_name, COUNT(c.id) AS cases, SUM(CASE WHEN c.stage>=$2 THEN 1 ELSE 0 END) AS submitted,
      (SELECT COUNT(*) FROM clearances cl WHERE cl.reviewer_id=u.id AND cl.tenant_id=u.tenant_id AND cl.decision='returned') AS returned
      FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role_id='qc_reviewer' LEFT JOIN cases c ON c.reviewer_id=u.id AND c.tenant_id=u.tenant_id WHERE u.tenant_id=$1${statewide ? '' : ' AND u.supervisor_id=$3'} GROUP BY u.id, u.display_name`, statewide ? [d.cfg.tenantId, stageMarks(d.cfg).clearance] : [d.cfg.tenantId, stageMarks(d.cfg).clearance, p.id]);
    return rows.map((r) => ({ id: r.id, name: r.display_name, cases: Number(r.cases), submitted: Number(r.submitted), returned: Number(r.returned) }));
  });

  // ---------- corrective actions (post-transmission roles) ----------
  app.get('/api/corrective-actions', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'ca:read')) throw new AuthError('forbidden', 'Not permitted', 403);
    const scoped = auth.policy.has(p, 'ca:write') ? '' : ' AND office=$2';
    return q(d.db, `SELECT * FROM corrective_actions WHERE tenant_id=$1${scoped} ORDER BY created_at DESC`, scoped ? [d.cfg.tenantId, p.office] : [d.cfg.tenantId]);
  });
  app.post('/api/corrective-actions', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'ca:write')) { await audit.append({ actorId: p.id, action: 'ca.create', outcome: 'deny' }); throw new AuthError('forbidden', 'Not permitted', 403); }
    const b = z.object({ title: z.string().min(3), office: z.string().optional(), element: z.string().optional(), owner: z.string().optional(), due: z.string().optional() }).parse(req.body);
    const id = crypto.randomUUID();
    await d.db.query('INSERT INTO corrective_actions (id, tenant_id, office, element, title, owner, due, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)', [id, d.cfg.tenantId, b.office ?? null, b.element ?? null, b.title, b.owner ?? null, b.due ?? null, p.id]);
    await audit.append({ actorId: p.id, actorRoles: p.roles, action: 'ca.create', resourceType: 'corrective_action', resourceId: id, outcome: 'success' });
    return { id };
  });

  // ---------- administration: accounts, roles, audit (no case access) ----------
  app.get('/api/admin/users', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'user:admin')) throw new AuthError('forbidden', 'Not permitted', 403);
    const rows = await q<any>(d.db, `SELECT u.id, u.email, u.display_name, u.kind, u.status, u.office, u.locked_until,
      (SELECT string_agg(role_id, ',') FROM user_roles WHERE user_id=u.id) AS roles,
      EXISTS(SELECT 1 FROM totp_secrets t WHERE t.user_id=u.id AND t.confirmed_at IS NOT NULL) AS totp,
      (SELECT COUNT(*) FROM webauthn_credentials w WHERE w.user_id=u.id) AS keys FROM users u WHERE u.tenant_id=$1 ORDER BY u.display_name`, [d.cfg.tenantId]);
    return rows.map((r) => ({ ...r, roles: (r.roles ?? '').split(',').filter(Boolean), keys: Number(r.keys) }));
  });
  app.post('/api/admin/users', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'user:admin')) { await audit.append({ actorId: p.id, action: 'user.create', outcome: 'deny' }); throw new AuthError('forbidden', 'Not permitted', 403); }
    const b = z.object({ email: z.string().email(), name: z.string().min(1), password: z.string(), roles: z.array(z.string()).min(1), office: z.string().optional() }).parse(req.body);
    return { id: await auth.createUser({ ...b, mustChange: true, actorId: p.id }) };
  });
  app.post('/api/admin/users/:id/roles', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'user:admin')) throw new AuthError('forbidden', 'Not permitted', 403);
    const b = z.object({ roles: z.array(z.string()).min(1) }).parse(req.body); await auth.setRoles((req.params as any).id, b.roles, p.id); return { ok: true };
  });
  app.post('/api/admin/users/:id/disable', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'user:admin')) throw new AuthError('forbidden', 'Not permitted', 403);
    const id = (req.params as any).id; if (id === p.id) throw new DomainError('self', 'You cannot disable your own account', 400);
    const hit = await q<any>(d.db, "UPDATE users SET status='disabled' WHERE id=$1 AND tenant_id=$2 RETURNING id", [id, d.cfg.tenantId]); if (!hit.length) throw new DomainError('not_found', 'User not found', 404); await auth.revokeSessions(id);
    await audit.append({ actorId: p.id, action: 'user.disable', resourceType: 'user', resourceId: id, outcome: 'success' }); return { ok: true };
  });
  app.post('/api/admin/users/:id/api-key', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'user:admin')) throw new AuthError('forbidden', 'Not permitted', 403);
    const u = await one<any>(d.db, 'SELECT kind FROM users WHERE id=$1 AND tenant_id=$2', [(req.params as any).id, d.cfg.tenantId]); if (u?.kind !== 'service') throw new DomainError('not_service', 'API keys are only for service accounts', 400);
    return { key: await auth.createApiKey((req.params as any).id, 'adapter key', p.id) };
  });
  app.get('/api/admin/config', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'config:read')) throw new AuthError('forbidden', 'Not permitted', 403);
    const { auth: a, ...rest } = d.cfg; return { ...rest, auth: { ...a, oidc: { providers: a.oidc.providers.map((x: any) => ({ id: x.id, label: x.label })) }, saml: { providers: a.saml.providers.map((x: any) => ({ id: x.id, label: x.label })) } } };
  });
  app.get('/api/audit', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'audit:read')) throw new AuthError('forbidden', 'Not permitted', 403);
    return { rows: await audit.recent(300) };
  });
  app.get('/api/audit/verify', async (req) => {
    const p = await principalOf(req); if (!auth.policy.has(p, 'audit:verify')) throw new AuthError('forbidden', 'Not permitted', 403);
    const r = await audit.verify(); await audit.append({ actorId: p.id, action: 'audit.verify', outcome: r.ok ? 'success' : 'failure', detail: r as any }); return r;
  });

  // The built web app. Files are looked up on each request (not listed once at startup), so a new build is served without a restart.
  // Built asset names carry a content hash, so they can be cached for a year; index.html and everything else must be re-checked every time.
  await app.register(fstatic, {
    root: fileURLToPath(new URL('../public/', import.meta.url)),
    dotfiles: 'ignore',
    setHeaders: (reply, filePath) => { reply.header('cache-control', /[\\/]assets[\\/]/.test(filePath) ? 'public, max-age=31536000, immutable' : 'no-cache'); },
  });
  // A missing API path or a missing file (anything with an extension, such as a stale /assets/ name) is a real 404. Only page addresses fall back to the app.
  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0];
    if (path.startsWith('/api/')) return reply.status(404).send({ error: 'not_found', message: 'Not found' });
    if (/\.[A-Za-z0-9]+$/.test(path)) return reply.status(404).type('text/plain').send('Not found');
    return reply.sendFile('index.html');
  });
  return { app, audit, auth, svc, qc, disputes, bg, access };
}
