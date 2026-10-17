// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the web application: creates the services at start and hands them to the route modules, the gate in front of them, and the background work.
 * @module app
 * @see docs/ARCHITECTURE.md; docs/AUTH_DESIGN.md; X-21.1 (extract loads call out only to outboundHosts)
 * @remarks
 * Data handled: none directly; it wires the services that handle case data, client contact details, documents and credentials.
 * Access: none here; the gate (`routes/gate`) checks sign-in, CSRF and completed multi-factor sign-in for every /api route, and each route module or service checks its own permissions.
 */
import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
} from "@fastify/type-provider-zod";
import { documentHead, withContractDefaults } from "./api/openapi.js";
import { registerApiDocsRoutes } from "./routes/apiDocs.js";
import { Audit } from "./audit/chain.js";
import { AuthService } from "./auth/service.js";
import { Federation } from "./auth/federation.js";
import { WebAuthn } from "./auth/webauthn.js";
import { BreakGlassService } from "./auth/breakGlass.js";
import { loadDataKey } from "./auth/crypto.js";
import { CaseService } from "./domain/cases.js";
import { QcRules } from "./domain/qcRules.js";
import { seedRules } from "./rules/store.js";
import { bindAgency } from "./db/agency.js";
import { DisputeService } from "./domain/disputes.js";
import { AccessSettingsService } from "./domain/accessSettings.js";
import { syncWorkflowMarks } from "./domain/stages.js";
import { assertDeployment, OpsService } from "./domain/ops.js";
import { SecurityReviewService } from "./domain/securityReview.js";
import { RuleChangeService } from "./domain/ruleChanges.js";
import { PolicyChatService } from "./domain/policyChat/service.js";
import { ManualService } from "./domain/manual.js";
import { registerManualRoutes } from "./routes/manual.js";
import { QaSamplingService } from "./domain/qaSampling.js";
import { registerQaRoutes } from "./routes/qa.js";
import { QaReviewService } from "./domain/qaReviews.js";
import { QaErrorService } from "./domain/qaErrors.js";
import { QaReportService } from "./domain/qaReports.js";
import { QaFlagService } from "./domain/qaFlags.js";
import { PreApprovalService } from "./domain/preApproval.js";
import { registerQaFollowUpRoutes } from "./routes/qaFollowUp.js";
import { QaAuditService } from "./domain/qaAudits.js";
import { registerQaAuditRoutes } from "./routes/qaAudits.js";
import { DocumentService } from "./domain/documents/service.js";
import { IdentityService } from "./domain/identity.js";
import { ReviewerReportService } from "./domain/reviewerReports.js";
import { SampleService } from "./domain/sampleService.js";
import { OfficialRates } from "./domain/officialRates.js";
import { PolicyDocumentService } from "./domain/policyDocuments.js";
import { ModelSourceService } from "./domain/modelSources.js";
import { DataDictionaryService } from "./domain/dataDictionary.js";
import { AssuranceService } from "./domain/assurance.js";
import { NotificationService } from "./domain/notify/service.js";
import { AlertService } from "./domain/alerts.js";
import { ModelMonitoringService } from "./domain/modelMonitoring.js";
import { LanguageAccessService } from "./domain/languageAccess.js";
import { registerLanguageAccessRoutes } from "./routes/languageAccess.js";
import { NoticeClockService } from "./domain/noticeClocks.js";
import { HearingService } from "./domain/hearings.js";
import { registerHearingRoutes } from "./routes/hearings.js";
import { LetterService } from "./domain/letters.js";
import { TrainingService } from "./domain/training.js";
import { CallCenterService } from "./domain/callcenter.js";
import { CorrectiveActionService } from "./domain/correctiveActions.js";
import { StaffService } from "./domain/staff.js";
import { SecondLookService } from "./domain/secondLookService.js";
import { SecondLookSettingsService } from "./domain/secondLookSettings.js";
import { MappingRegistry } from "./iee/mappingRegistry.js";
import { IeeExtractStore } from "./iee/extractStore.js";
import { IeeRecompute } from "./iee/recompute.js";
import { caseKeyFrom } from "./iee/loadRun.js";
import { startBackground } from "./background.js";
import { installGate } from "./routes/gate.js";
import { todayYmd, type Deps, type Hub } from "./routes/hub.js";
import { registerAuthRoutes } from "./routes/authRoutes.js";
import { registerReferenceRoutes } from "./routes/reference.js";
import { registerCaseRoutes } from "./routes/cases.js";
import { registerDisputeRoutes } from "./routes/disputes.js";
import { registerBreakGlassRoutes } from "./routes/breakGlass.js";
import { registerTransmittalRoutes } from "./routes/transmittals.js";
import { registerAnalyticsRoutes } from "./routes/analytics.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerWebRoutes } from "./routes/web.js";
import { registerRuleRoutes } from "./routes/rules.js";
import { registerRuleChangeRoutes } from "./routes/ruleChanges.js";
import { registerPolicyDocumentRoutes } from "./routes/policyDocuments.js";
import { registerModelSourceRoutes } from "./routes/modelSources.js";
import { registerDataDictionaryRoutes } from "./routes/dataDictionary.js";
import { registerAssuranceRoutes } from "./routes/assurance.js";
import { registerPolicyChatRoutes } from "./routes/policyChat.js";
import { registerDocumentRoutes } from "./routes/documents.js";
import { DocumentScreeningService } from "./domain/documents/screening.js";
import { registerScreeningRoutes } from "./routes/screening.js";
import { IncomeService } from "./domain/income.js";
import { registerIncomeRoutes } from "./routes/income.js";
import { EmployerVerificationService } from "./domain/employerVerification.js";
import { registerEmployerVerificationRoutes } from "./routes/employerVerification.js";
import { WageDataService } from "./domain/wageData.js";
import { registerWageDataRoutes } from "./routes/wageData.js";
import { registerCaseFileRoutes } from "./routes/caseFile.js";
import { CaseFileService } from "./domain/caseFile.js";
import { ReviewerTaskService } from "./domain/reviewerTasks.js";
import { registerReviewerTaskRoutes } from "./routes/reviewerTasks.js";
import { CaseChatFactService } from "./domain/caseChatFacts.js";
import { registerCaseChatFactRoutes } from "./routes/caseChatFacts.js";
import { registerSampleRoutes } from "./routes/sample.js";
import { registerIdentityRoutes } from "./routes/identity.js";
import { registerReportRoutes } from "./routes/reports.js";
import { registerNotificationRoutes } from "./routes/notifications.js";
import { registerAlertRoutes } from "./routes/alerts.js";
import { registerAccountWatchRoutes } from "./routes/accountWatch.js";
import { AccountWatch } from "./domain/accountWatch.js";
import { registerLetterRoutes } from "./routes/letters.js";
import { registerOpsRoutes } from "./routes/ops.js";
import { registerAccessRoutes } from "./routes/access.js";
import { registerHelpRoutes } from "./routes/help.js";
import { HelpContentService } from "./domain/helpContent.js";
import { registerIeeRoutes } from "./routes/iee.js";
import { IeeScheduleService, scheduleEnvFromProcess } from "./iee/schedule.js";
import type { FetchLike } from "./iee/connector.js";
import { guardFetch } from "./outbound.js";
import { registerSecondLookRoutes } from "./routes/secondLook.js";
import { registerPreApprovalRoutes } from "./routes/preApproval.js";
import { registerCorrectiveActionRoutes } from "./routes/correctiveActions.js";
import { registerTrainingRoutes } from "./routes/training.js";
import { DeskAidService } from "./domain/deskAids.js";
import { ChatRecordKeepingService } from "./domain/policyChat/retention.js";
import { registerCallCenterRoutes } from "./routes/callcenter.js";
import { registerScimRoutes } from "./routes/scim.js";
import { ScimService } from "./auth/scim.js";
import { Provisioning } from "./auth/provisioning.js";
import { registerStaffRoutes } from "./routes/staff.js";

export type { Deps };

export async function buildApp(d: Deps): Promise<{
  app: FastifyInstance;
  audit: Audit;
  auth: AuthService;
  svc: CaseService;
  qc: QcRules;
  disputes: DisputeService;
  bg: BreakGlassService;
  access: AccessSettingsService;
  watch: AccountWatch;
}> {
  const app = Fastify({
    logger: false,
    trustProxy: d.trustedProxies?.length ? d.trustedProxies : false,
  });
  // Identity providers post HTML forms: the SAML response (SAML 2.0 HTTP-POST binding) and the OIDC back-channel logout token.
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string", bodyLimit: 256 * 1024 },
    (_req, body, done) =>
      done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );
  const audit = new Audit(d.db, d.cfg.agencyId);
  const auth = new AuthService(d.db, d.cfg, audit, d.key);
  await bindAgency(d.db, d.cfg.agencyId, {
    allowOwner: process.env.NODE_ENV !== "production",
  });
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
  // One account model for sign-in and SCIM (NIST SP 800-63C-4 sec. 4.6.3).
  const prov = new Provisioning(d.db, d.cfg, audit, auth);
  const fed = new Federation(d.db, d.cfg, audit, auth, d.baseUrl, prov);
  const origin = new URL(d.baseUrl);
  const wa = new WebAuthn(d.db, audit, auth, {
    id: d.rpId ?? origin.hostname,
    name: d.cfg.brand.product,
    origin: origin.origin,
  });
  const secure = d.secureCookies ?? origin.protocol === "https:";

  await app.register(cookie);
  await app.register(rateLimit, { global: false });
  // Route schemas are zod: they validate each request and reply and build the OpenAPI contract (NIST SP 800-228 REC-API-3, REC-API-13).
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await app.register(swagger, {
    openapi: documentHead(d.cfg, d.baseUrl) as any,
    exposeHeadRoutes: false,
    transform: withContractDefaults(jsonSchemaTransform),
    transformObject: jsonSchemaTransformObject,
  });

  const { ctxOf, setCookie, need, principalOf, openStream } = installGate(
    app,
    d,
    auth,
    secure,
  );
  const hub: Hub = {
    app,
    d,
    audit,
    auth,
    svc,
    qc,
    disputes,
    bg,
    access,
    fed,
    wa,
    principalOf,
    need,
    ctxOf,
    setCookie,
    openStream,
  };

  registerAuthRoutes(hub);
  registerReferenceRoutes(hub);
  registerCaseRoutes(hub);
  registerDisputeRoutes(hub);
  registerBreakGlassRoutes(hub);
  registerTransmittalRoutes(hub);
  registerAnalyticsRoutes(hub);
  registerAdminRoutes(hub);

  const notifySvc = new NotificationService(d.db, d.cfg, audit);
  const alertSvc = new AlertService(d.db, d.cfg, audit, () =>
    svc.officeRates(),
  );
  const qaFlags = new QaFlagService(
    d.db,
    d.cfg,
    audit,
    () => caseKeyFrom(loadDataKey()),
    (listId, date, n) => alertSvc.announceFlagList(listId, date, n),
  );
  const trainingSvc = new TrainingService(d.db, d.cfg, audit, alertSvc);
  const preApproval = new PreApprovalService(d.db, d.cfg, audit, () =>
    caseKeyFrom(loadDataKey()),
  );
  const watch = new AccountWatch(d.db, d.cfg, audit, auth, d.key);
  registerAccountWatchRoutes(app, { watch, principalOf });
  startBackground(app, {
    cfg: d.cfg,
    audit,
    watch,
    bg,
    access,
    notifySvc,
    alertSvc,
    qaFlags,
    trainingSvc,
    preApproval,
  });

  registerRuleRoutes(app, { db: d.db, need, today: todayYmd });
  registerPolicyDocumentRoutes(app, {
    svc: new PolicyDocumentService(d.db, d.cfg, audit, alertSvc),
    principalOf,
  });
  const dictSvc = new DataDictionaryService(d.db, d.cfg, audit);
  registerAssuranceRoutes(app, {
    svc: new AssuranceService(d.db, d.cfg, audit, todayYmd),
    principalOf,
  });
  registerDataDictionaryRoutes(app, { svc: dictSvc, principalOf });
  registerModelSourceRoutes(app, {
    svc: new ModelSourceService(d.db, d.cfg, audit),
    principalOf,
  });
  registerNotificationRoutes(app, { svc: notifySvc, principalOf });
  registerAlertRoutes(app, { svc: alertSvc, principalOf });
  const langSvc = new LanguageAccessService(d.db, d.cfg, audit);
  registerLanguageAccessRoutes(app, { svc: langSvc, principalOf });
  const clockSvc = new NoticeClockService(d.db, d.cfg, audit);
  registerHearingRoutes(app, {
    svc: new HearingService(d.db, d.cfg, audit, clockSvc, langSvc),
    clocks: clockSvc,
    principalOf,
  });
  registerLetterRoutes(app, {
    svc: new LetterService(d.db, d.cfg, audit, langSvc, clockSvc, alertSvc),
    principalOf,
  });
  registerAccessRoutes(app, { svc: access, principalOf });
  registerHelpRoutes(app, {
    svc: new HelpContentService(d.db, d.cfg, audit),
    principalOf,
  });
  const ieeRegistry = new MappingRegistry(d.db, d.cfg, audit),
    ieeStore = new IeeExtractStore(d.db, d.cfg, audit);
  const ieeSchedules = new IeeScheduleService(
    d.db,
    d.cfg,
    audit,
    ieeRegistry,
    ieeStore,
    () => caseKeyFrom(loadDataKey()),
    () => scheduleEnvFromProcess(),
    // The outbound call is injected here so no file under src/iee names it. X-21.1: it refuses a host not on outboundHosts.
    ((u: string, i: unknown) =>
      guardFetch(d.cfg.outboundHosts)(
        u,
        i as RequestInit,
      )) as unknown as FetchLike,
  );
  // X-4.4: scheduled extract loads. Like the other timers, they run only when QCP_SCHEDULER=1, never in tests.
  if (process.env.QCP_SCHEDULER === "1") {
    const t = setInterval(() => {
      ieeSchedules
        .runDue()
        .catch((e) =>
          app.log.error({ err: String(e) }, "scheduled extract load failed"),
        );
    }, 5 * 60_000);
    app.addHook("onClose", async () => {
      clearInterval(t);
    });
  }
  registerIeeRoutes(app, {
    registry: ieeRegistry,
    store: ieeStore,
    recompute: new IeeRecompute(d.db, d.cfg, audit),
    schedules: ieeSchedules,
    caseKey: () => caseKeyFrom(loadDataKey()),
    principalOf,
  });
  registerSecondLookRoutes(app, {
    readCase: (pr, id) => svc.get(pr, id),
    svc: new SecondLookService(d.db, d.cfg, audit, qc),
    settings: new SecondLookSettingsService(d.db, d.cfg, audit),
    monitoring: new ModelMonitoringService(d.db, d.cfg, audit, alertSvc),
    principalOf,
  });
  registerPreApprovalRoutes(app, { svc: preApproval, principalOf });
  const opsSvc = new OpsService(d.db, d.cfg, audit);
  registerOpsRoutes(app, {
    svc: opsSvc,
    review: new SecurityReviewService(d.db, d.cfg, audit, opsSvc),
    db: d.db,
    cfg: d.cfg,
    principalOf,
  });
  const deskAidSvc = new DeskAidService(d.db, d.cfg, audit, todayYmd);
  registerTrainingRoutes(app, {
    svc: trainingSvc,
    deskAids: deskAidSvc,
    principalOf,
  });
  registerCallCenterRoutes(app, {
    svc: new CallCenterService(d.db, d.cfg, audit),
    principalOf,
    openStream,
  });
  registerScimRoutes(app, {
    cfg: d.cfg,
    svc: new ScimService(
      d.db,
      d.cfg,
      audit,
      auth,
      prov,
      `${d.baseUrl}/scim/v2`,
    ),
  });
  registerStaffRoutes(app, {
    svc: new StaffService(d.db, d.cfg, audit),
    principalOf,
  });
  const manualSvc = new ManualService(d.db, d.cfg, audit, alertSvc);
  registerManualRoutes(app, { svc: manualSvc, principalOf });
  registerQaFollowUpRoutes(app, {
    errors: new QaErrorService(d.db, d.cfg, audit),
    reports: new QaReportService(d.db, d.cfg, audit),
    flags: qaFlags,
    principalOf,
  });
  registerQaAuditRoutes(app, {
    audits: new QaAuditService(d.db, d.cfg, audit),
    principalOf,
  });
  registerQaRoutes(app, {
    svc: new QaSamplingService(d.db, d.cfg, audit, () =>
      caseKeyFrom(loadDataKey()),
    ),
    reviewsSvc: new QaReviewService(d.db, d.cfg, audit, svc, () =>
      caseKeyFrom(loadDataKey()),
    ),
    principalOf,
  });
  registerPolicyChatRoutes(app, {
    retention: new ChatRecordKeepingService(d.db, d.cfg, audit, todayYmd),
    svc: new PolicyChatService(
      d.db,
      d.cfg,
      audit,
      svc,
      todayYmd,
      {},
      manualSvc,
    ),
    principalOf,
  });
  registerSampleRoutes(app, {
    svc: new SampleService(
      d.db,
      d.cfg,
      audit,
      svc,
      qc,
      new OfficialRates(),
      dictSvc,
    ),
    principalOf,
  });
  registerIdentityRoutes(app, {
    svc: new IdentityService(d.db, d.cfg, audit, svc, d.key),
    principalOf,
  });
  registerReportRoutes(app, {
    svc: new ReviewerReportService(d.db, d.cfg, audit),
    principalOf,
  });
  const docSvc = new DocumentService(d.db, d.cfg, audit, todayYmd);
  registerDocumentRoutes(app, { svc: docSvc, principalOf });
  const screening = new DocumentScreeningService(
    d.db,
    d.cfg,
    audit,
    docSvc,
    todayYmd,
  );
  docSvc.afterUpload = (pr, docId, code) =>
    screening.afterUpload(pr, docId, code);
  registerScreeningRoutes(app, { svc: screening, principalOf });
  const incomeSvc = new IncomeService(
    d.db,
    d.cfg,
    audit,
    docSvc,
    todayYmd,
    () => caseKeyFrom(loadDataKey()),
  );
  registerIncomeRoutes(app, { svc: incomeSvc, principalOf });
  registerEmployerVerificationRoutes(app, {
    svc: new EmployerVerificationService(d.db, d.cfg, audit, docSvc, todayYmd),
    principalOf,
  });
  registerWageDataRoutes(app, {
    svc: new WageDataService(d.db, d.cfg, audit, docSvc, incomeSvc, todayYmd),
    principalOf,
  });
  registerCaseChatFactRoutes(app, {
    svc: new CaseChatFactService(d.db, d.cfg, audit, svc),
    principalOf,
  });
  registerReviewerTaskRoutes(app, {
    svc: new ReviewerTaskService(d.db, d.cfg, audit),
    principalOf,
  });
  registerCaseFileRoutes(app, {
    svc: new CaseFileService(d.db, d.cfg, audit, svc, docSvc),
    principalOf,
  });
  registerRuleChangeRoutes(app, {
    svc: new RuleChangeService(
      d.db,
      d.cfg,
      audit,
      qc,
      todayYmd,
      (ruleId, actorId) => deskAidSvc.ruleChanged(ruleId, actorId),
    ),
    principalOf,
  });
  registerCorrectiveActionRoutes(app, {
    svc: new CorrectiveActionService(d.db, d.cfg, audit),
    principalOf,
  });
  await registerApiDocsRoutes(app, d.cfg, d.baseUrl);
  await registerWebRoutes(app, d.webRoot);
  return { app, audit, auth, svc, qc, disputes, bg, access, watch };
}
