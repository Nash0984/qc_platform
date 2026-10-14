// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the web application: creates the services at start and hands them to the route modules, the gate in front of them, and the background work.
 * @module app
 * @see docs/ARCHITECTURE.md; docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: none directly; it wires the services that handle case data, client contact details, documents and credentials.
 * Access: none here; the gate (`routes/gate`) checks sign-in, CSRF and completed multi-factor sign-in for every /api route, and each route module or service checks its own permissions.
 */
import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { Audit } from './audit/chain.js';
import { AuthService } from './auth/service.js';
import { Federation } from './auth/federation.js';
import { WebAuthn } from './auth/webauthn.js';
import { BreakGlassService } from './auth/breakGlass.js';
import { loadDataKey } from './auth/crypto.js';
import { CaseService } from './domain/cases.js';
import { QcRules } from './domain/qcRules.js';
import { seedRules } from './rules/store.js';
import { DisputeService } from './domain/disputes.js';
import { AccessSettingsService } from './domain/accessSettings.js';
import { syncWorkflowMarks } from './domain/stages.js';
import { assertDeployment, OpsService } from './domain/ops.js';
import { RuleChangeService } from './domain/ruleChanges.js';
import { PolicyChatService } from './domain/policyChat/service.js';
import { DocumentService } from './domain/documents/service.js';
import { IdentityService } from './domain/identity.js';
import { ReviewerReportService } from './domain/reviewerReports.js';
import { SampleService } from './domain/sampleService.js';
import { OfficialRates } from './domain/officialRates.js';
import { PolicyDocumentService } from './domain/policyDocuments.js';
import { NotificationService } from './domain/notify/service.js';
import { AlertService } from './domain/alerts.js';
import { LetterService } from './domain/letters.js';
import { TrainingService } from './domain/training.js';
import { CallCenterService } from './domain/callcenter.js';
import { CorrectiveActionService } from './domain/correctiveActions.js';
import { StaffService } from './domain/staff.js';
import { SecondLookService } from './domain/secondLookService.js';
import { SecondLookSettingsService } from './domain/secondLookSettings.js';
import { MappingRegistry } from './iee/mappingRegistry.js';
import { IeeExtractStore } from './iee/extractStore.js';
import { IeeRecompute } from './iee/recompute.js';
import { caseKeyFrom } from './iee/loadRun.js';
import { startBackground } from './background.js';
import { installGate } from './routes/gate.js';
import { todayYmd, type Deps, type Hub } from './routes/hub.js';
import { registerAuthRoutes } from './routes/authRoutes.js';
import { registerReferenceRoutes } from './routes/reference.js';
import { registerCaseRoutes } from './routes/cases.js';
import { registerDisputeRoutes } from './routes/disputes.js';
import { registerBreakGlassRoutes } from './routes/breakGlass.js';
import { registerTransmittalRoutes } from './routes/transmittals.js';
import { registerAnalyticsRoutes } from './routes/analytics.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerWebRoutes } from './routes/web.js';
import { registerRuleRoutes } from './routes/rules.js';
import { registerRuleChangeRoutes } from './routes/ruleChanges.js';
import { registerPolicyDocumentRoutes } from './routes/policyDocuments.js';
import { registerPolicyChatRoutes } from './routes/policyChat.js';
import { registerDocumentRoutes } from './routes/documents.js';
import { registerSampleRoutes } from './routes/sample.js';
import { registerIdentityRoutes } from './routes/identity.js';
import { registerReportRoutes } from './routes/reports.js';
import { registerNotificationRoutes } from './routes/notifications.js';
import { registerAlertRoutes } from './routes/alerts.js';
import { registerLetterRoutes } from './routes/letters.js';
import { registerOpsRoutes } from './routes/ops.js';
import { registerAccessRoutes } from './routes/access.js';
import { registerIeeRoutes } from './routes/iee.js';
import { registerSecondLookRoutes } from './routes/secondLook.js';
import { registerCorrectiveActionRoutes } from './routes/correctiveActions.js';
import { registerTrainingRoutes } from './routes/training.js';
import { registerCallCenterRoutes } from './routes/callcenter.js';
import { registerScimRoutes } from './routes/scim.js';
import { registerStaffRoutes } from './routes/staff.js';

export type { Deps };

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
  const secure = d.secureCookies ?? origin.protocol === 'https:';

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  const { ctxOf, setCookie, need, principalOf } = installGate(app, d, auth, secure);
  const hub: Hub = { app, d, audit, auth, svc, qc, disputes, bg, access, fed, wa, principalOf, need, ctxOf, setCookie };

  registerAuthRoutes(hub);
  registerReferenceRoutes(hub);
  registerCaseRoutes(hub);
  registerDisputeRoutes(hub);
  registerBreakGlassRoutes(hub);
  registerTransmittalRoutes(hub);
  registerAnalyticsRoutes(hub);
  registerAdminRoutes(hub);

  const notifySvc = new NotificationService(d.db, d.cfg, audit);
  const alertSvc = new AlertService(d.db, d.cfg, audit, () => svc.officeRates());
  startBackground(app, { cfg: d.cfg, audit, bg, access, notifySvc, alertSvc });

  registerRuleRoutes(app, { db: d.db, need, today: todayYmd });
  registerPolicyDocumentRoutes(app, { svc: new PolicyDocumentService(d.db, d.cfg, audit), principalOf });
  registerNotificationRoutes(app, { svc: notifySvc, principalOf });
  registerAlertRoutes(app, { svc: alertSvc, principalOf });
  registerLetterRoutes(app, { svc: new LetterService(d.db, d.cfg, audit, alertSvc), principalOf });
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
  registerCorrectiveActionRoutes(app, { svc: new CorrectiveActionService(d.db, d.cfg, audit), principalOf });
  await registerWebRoutes(app);
  return { app, audit, auth, svc, qc, disputes, bg, access };
}
