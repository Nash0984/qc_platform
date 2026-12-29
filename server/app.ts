// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the web application: creates the services at start and hands them to the route modules, the gate in front of them, and the background work.
 * @module app
 * @see docs/ARCHITECTURE.md; docs/AUTH_DESIGN.md; X-21.1 (extract loads call out only to outboundHosts)
 * @remarks
 * Data handled: the client network address, read through the proxy setting (network.proxyHops or TRUSTED_PROXIES) so sign-in tries are counted per address; otherwise none directly, it wires the services that handle case data, client contact details, documents and credentials. When the caller turns logging on, Fastify's Pino logger writes errors and scheduled-job failures, with their stack, to standard output, replaces a database error's message with "database error <code>" in the message and the stack (keeping the code, constraint and table names), and removes the row values, hint, context, query, parameters and query options a node-postgres or PGlite error carries; it writes no line per request.
 * Access: the gate (`routes/gate`) checks sign-in, CSRF and completed multi-factor sign-in for every protected /api route, and each route module or service checks its own permissions. The portfolio source inventory additionally requires config:read.
 */
import Fastify, { LogController, type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import pino from "pino";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
} from "@fastify/type-provider-zod";
import {
  documentHead,
  withContractDefaults,
  withContractReplies,
} from "./api/openapi.js";
import { registerApiDocsRoutes } from "./routes/api_docs.js";
import { Audit, auditKeyFromEnv } from "./audit/chain.js";
import { AuthService } from "./auth/service.js";
import { DomainError } from "./domain/errors.js";
import { Federation } from "./auth/federation.js";
import { WebAuthn } from "./auth/webauthn.js";
import { BreakGlassService } from "./auth/break_glass.js";
import { loadDataKey } from "./auth/crypto.js";
import { CaseService } from "./domain/cases.js";
import { QcRules } from "./domain/qc_rules.js";
import { loadJurisdictionTree } from "./rules/store.js";
import { useJurisdictions } from "./rules/jurisdictions.js";
import { bindAgency } from "./db/agency.js";
import { DisputeService } from "./domain/disputes.js";
import { AccessSettingsService } from "./domain/access_settings.js";
import { assertWorkflowMarksConfigured } from "./domain/stages.js";
import { assertDeployment, OpsService } from "./domain/ops.js";
import { SecurityReviewService } from "./domain/security_review.js";
import { RuleChangeService } from "./domain/rule_changes.js";
import { PolicyChatService } from "./domain/policy_chat/service.js";
import { ManualService } from "./domain/manual.js";
import { registerManualRoutes } from "./routes/manual.js";
import { QaSamplingService } from "./domain/qa_sampling.js";
import { registerQaRoutes } from "./routes/qa.js";
import { QaReviewService } from "./domain/qa_reviews.js";
import { QaErrorService } from "./domain/qa_errors.js";
import { QaReportService } from "./domain/qa_reports.js";
import { QaFlagService } from "./domain/qa_flags.js";
import { PreApprovalService } from "./domain/pre_approval.js";
import { registerQaFollowUpRoutes } from "./routes/qa_follow_up.js";
import { QaAuditService } from "./domain/qa_audits.js";
import { registerQaAuditRoutes } from "./routes/qa_audits.js";
import { DocumentService } from "./domain/documents/service.js";
import { DocumentRequirementService } from "./domain/documents/requirements.js";
import { DocumentRetentionService } from "./domain/documents/retention.js";
import { IdentityService } from "./domain/identity.js";
import { ReviewerReportService } from "./domain/reviewer_reports.js";
import { SampleService } from "./domain/sample_service.js";
import { OfficialRates } from "./domain/official_rates.js";
import { PolicyDocumentService } from "./domain/policy_documents.js";
import { WhiteLabelService } from "./domain/white_label.js";
import { ModelSourceService } from "./domain/model_sources.js";
import { DataDictionaryService } from "./domain/data_dictionary.js";
import { AssuranceService } from "./domain/assurance.js";
import { NotificationService } from "./domain/notify/service.js";
import { AlertService } from "./domain/alerts.js";
import { ModelMonitoringService } from "./domain/model_monitoring.js";
import { PilotImpactService } from "./domain/pilot_impact.js";
import { AiGovernanceService } from "./domain/ai_governance.js";
import { registerAiGovernanceRoutes } from "./routes/ai_governance.js";
import { LanguageAccessService } from "./domain/language_access.js";
import { registerLanguageAccessRoutes } from "./routes/language_access.js";
import { PublicGlossaryService } from "./domain/public_glossary.js";
import { registerStaffPublicGlossaryRoutes } from "./routes/staff_public_glossary.js";
import { NoticeClockService } from "./domain/notice_clocks.js";
import { HearingService } from "./domain/hearings.js";
import { registerHearingRoutes } from "./routes/hearings.js";
import { LetterService } from "./domain/letters.js";
import { closePdfBrowser } from "./domain/letters_pdf.js";
import { TrainingService } from "./domain/training.js";
import { CallCenterService } from "./domain/callcenter.js";
import { CorrectiveActionService } from "./domain/corrective_actions.js";
import { StaffService } from "./domain/staff.js";
import { SecondLookService } from "./domain/second_look_service.js";
import { SecondLookSettingsService } from "./domain/second_look_settings.js";
import { SecondLookTrainingService } from "./domain/second_look_training.js";
import { agencySecondLookDir } from "./domain/second_look_rules.js";
import { MappingRegistry } from "./iee/field_mapping_approvals.js";
import { IeeExtractStore } from "./iee/saved_extracts.js";
import { IeeRecompute } from "./iee/recompute.js";
import { caseKeyFrom } from "./iee/load_extract.js";
import { startBackground } from "./background.js";
import { installGate } from "./routes/gate.js";
import { type Deps, type Hub } from "./routes/hub.js";
import { todayYmd } from "./domain/deadlines.js";
import { registerAuthRoutes } from "./routes/auth_routes.js";
import { registerPracticeRegistration } from "./practice/registration.js";
import { registerPracticeWorkspace } from "./practice/workspace.js";
import { registerDesignSystemRoutes } from "./routes/design_system.js";
import { registerWhiteLabelRoutes } from "./routes/white_label.js";
import { registerPasswordMinimumRoutes } from "./routes/password_minimum.js";
import { registerReferenceRoutes } from "./routes/reference.js";
import { registerPolicyPackageRoutes } from "./routes/policy_package.js";
import { registerCaseRoutes } from "./routes/cases.js";
import { registerDisputeRoutes } from "./routes/disputes.js";
import { registerSecondPartyReviewRoutes } from "./routes/second_party_review.js";
import { registerBreakGlassRoutes } from "./routes/break_glass.js";
import { registerTransmittalRoutes } from "./routes/transmittals.js";
import { registerAnalyticsRoutes } from "./routes/analytics.js";
import { registerQcCalibrationDigestRoutes } from "./routes/qc_calibration_digest.js";
import { registerAdminRoutes } from "./routes/admin.js";
import { registerWebRoutes } from "./routes/web.js";
import { registerRuleRoutes } from "./routes/rules.js";
import { registerPublicPolicyGlossary } from "./routes/public_policy_glossary.js";
import { registerRenewalReviewRoutes } from "./routes/renewal_review.js";
import { registerRuleChangeRoutes } from "./routes/rule_changes.js";
import { registerPolicyDocumentRoutes } from "./routes/policy_documents.js";
import { registerModelSourceRoutes } from "./routes/model_sources.js";
import { registerDataDictionaryRoutes } from "./routes/data_dictionary.js";
import { registerAssuranceRoutes } from "./routes/assurance.js";
import { registerPolicyChatRoutes } from "./routes/policy_chat.js";
import { registerDocumentRoutes } from "./routes/documents.js";
import { CaseEvidenceService } from "./domain/documents/evidence_review.js";
import { registerMailroomRoutes } from "./routes/mailroom.js";
import { MailroomService } from "./domain/mailroom/service.js";
import { DocumentScreeningService } from "./domain/documents/screening.js";
import { registerScreeningRoutes } from "./routes/screening.js";
import { IncomeService } from "./domain/income.js";
import { registerIncomeRoutes } from "./routes/income.js";
import { EmployerVerificationService } from "./domain/employer_verification.js";
import { registerEmployerVerificationRoutes } from "./routes/employer_verification.js";
import { WageDataService } from "./domain/wage_data.js";
import { registerWageDataRoutes } from "./routes/wage_data.js";
import { registerCaseFileRoutes } from "./routes/case_file.js";
import { CaseFileService } from "./domain/case_file.js";
import { ReviewerTaskService } from "./domain/reviewer_tasks.js";
import { registerReviewerTaskRoutes } from "./routes/reviewer_tasks.js";
import { CaseChatFactService } from "./domain/case_chat_facts.js";
import { registerCaseChatFactRoutes } from "./routes/case_chat_facts.js";
import { registerSampleRoutes } from "./routes/sample.js";
import { registerIdentityRoutes } from "./routes/identity.js";
import { registerReportRoutes } from "./routes/reports.js";
import { registerNotificationRoutes } from "./routes/notifications.js";
import { registerAlertRoutes } from "./routes/alerts.js";
import { registerAccountWatchRoutes } from "./routes/account_watch.js";
import { AccountWatch } from "./domain/account_watch.js";
import { registerLetterRoutes } from "./routes/letters.js";
import { registerOpsRoutes } from "./routes/ops.js";
import { registerAccessRoutes } from "./routes/access.js";
import { registerHelpRoutes } from "./routes/help.js";
import { HelpContentService } from "./domain/help_content.js";
import { registerIeeRoutes } from "./routes/iee.js";
import { IeeScheduleService, scheduleEnvFromProcess } from "./iee/schedule.js";
import { guardFetch, onOutboundRefused } from "./outbound.js";
import { registerSecondLookRoutes } from "./routes/second_look.js";
import { registerPreApprovalRoutes } from "./routes/pre_approval.js";
import { registerCorrectiveActionRoutes } from "./routes/corrective_actions.js";
import { registerTrainingRoutes } from "./routes/training.js";
import { DeskAidService } from "./domain/desk_aids.js";
import { ChatRecordKeepingService } from "./domain/policy_chat/retention.js";
import { registerCallCenterRoutes } from "./routes/callcenter.js";
import { registerScimRoutes } from "./routes/scim.js";
import { ScimService } from "./auth/scim.js";
import { Provisioning } from "./auth/provisioning.js";
import { registerStaffRoutes } from "./routes/staff.js";
import { installPrimaryHostRedirect } from "./http/primary_host_redirect.js";
import { activePracticeAgencyId } from "./practice/sandbox_context.js";

export type { Deps };

/**
 * Error fields a database driver sets that can hold a row value, a query or its parameters. node-postgres (pg-protocol 1.16 DatabaseError, filled from the Postgres ErrorResponse fields D, H, W, q) sets `detail` (for example "Key (email)=(a@b.example) already exists"), `hint`, `where` and `internalQuery`. PGlite 0.5 adds `query`, `params` and `queryOptions` to the same error (dist/chunk-INORSRB2.js). The other fields (code, severity, schema, table, column, constraint, position, file, line, routine) name places, not values, and stay.
 */
const DB_ERROR_VALUE_FIELDS = [
  "detail",
  "hint",
  "where",
  "internalQuery",
  "query",
  "params",
  "queryOptions",
] as const;

/** A Postgres SQLSTATE: five digits or upper-case letters (PostgreSQL 18 Appendix A). */
const SQLSTATE = /^[0-9A-Z]{5}$/;

/** A database error from node-postgres or PGlite: both drivers throw pg-protocol's DatabaseError, which carries the SQLSTATE in `code` and the Postgres severity. The severity keeps out Node's own five-letter codes such as EPIPE. */
type DbError = Error & { code: string };
const field = (e: Error, k: string): unknown =>
  (e as unknown as Record<string, unknown>)[k];
const isDbError = (e: unknown): e is DbError => {
  if (!(e instanceof Error)) return false;
  const code = field(e, "code");
  return (
    typeof code === "string" &&
    SQLSTATE.test(code) &&
    typeof field(e, "severity") === "string"
  );
};

/**
 * Pino's error serializer (pino.stdSerializers.err, pino-std-serializers 7) with every database error's message replaced by "database error <code>". Postgres puts row values in the message too (for example 22P02 "invalid input syntax for type integer: \"abc\""). The serializer copies the message of the error and of each cause into `message` and `stack`, the stack's first line included, so the original text is replaced in both. The code, constraint, table and other place names stay; DB_ERROR_VALUE_FIELDS are removed by `redact`. Other errors keep their message. Pino passes whatever is logged under `err`; a value that is not an error comes back unchanged.
 */
function logErr(err: Error): pino.SerializedError {
  const out = pino.stdSerializers.err(err);
  if (!(err instanceof Error) || typeof out !== "object" || !out) return out;
  for (
    let e: unknown = err, n = 0;
    e instanceof Error && n < 20;
    e = e.cause, n++
  ) {
    if (!isDbError(e) || !e.message) continue;
    const plain = `database error ${e.code}`;
    if (typeof out.message === "string")
      out.message = out.message.split(e.message).join(plain);
    if (typeof out.stack === "string")
      out.stack = out.stack.split(e.message).join(plain);
  }
  if (isDbError(err) && typeof out.stack === "string") {
    // The first line is "<name>: <message>"; a message the driver changed after the stack was taken would not match above.
    const at = out.stack.indexOf("\n    at ");
    out.stack = `${err.name}: database error ${err.code}${at === -1 ? "" : out.stack.slice(at)}`;
  }
  return out;
}

/**
 * Pino options when logging is on. The log keeps a database error's code, constraint and table names and stack, replaces its message with "database error <code>" (logErr), and replaces every field in DB_ERROR_VALUE_FIELDS (AU-3, SI-11).
 * Pino's own serializers and redact options do this (pino 10 "serializers" and "redact"). pino-std-serializers 7 copies a cause only into the message and stack, so only `err.<field>` needs a path. Requests are not logged at all (see logController below).
 */
const LOGGER = {
  serializers: { err: logErr },
  redact: {
    paths: DB_ERROR_VALUE_FIELDS.map((f) => `err.${f}`),
    censor: "[removed]",
  },
};

/** What Fastify trusts in X-Forwarded-For: an address list wins; otherwise the first cfg.network.proxyHops steps from the socket, so the client is the address just beyond the last proxy; 0 trusts none. Fastify 5 types accept a function here but not the number form its documentation also allows. */
function proxyTrust(
  d: Deps,
): string[] | ((address: string, hop: number) => boolean) | false {
  if (d.trustedProxies?.length) return d.trustedProxies;
  const hops = d.cfg.network.proxyHops;
  return hops > 0 ? (_address, hop) => hop < hops : false;
}

/** Builds the Fastify instance, loads configured rules, makes the core services, installs the plugins and the gate, registers the core routes and starts the background jobs. Returns what the feature routes and the caller need. */
async function createCoreServices(d: Deps) {
  const baseAgencyId = d.cfg.agencyId;
  Object.defineProperty(d.cfg, "agencyId", {
    enumerable: true,
    configurable: true,
    get: () => activePracticeAgencyId() ?? baseAgencyId,
  });
  const app = Fastify({
    logger: d.logger
      ? { ...LOGGER, ...(d.logger === true ? {} : d.logger) }
      : false,
    // One line per request would put addresses such as /api/persons/:no in the log. Errors and the scheduled jobs log; requests do not.
    // Fastify 5.12 takes this through logController; the top-level disableRequestLogging option is deprecated (FSTDEP023).
    logController: new LogController({ disableRequestLogging: true }),
    trustProxy: proxyTrust(d),
  });
  installPrimaryHostRedirect(app, d.baseUrl, d.redirectHosts ?? []);
  // Identity providers post HTML forms: the SAML response (SAML 2.0 HTTP-POST binding) and the OIDC back-channel logout token.
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string", bodyLimit: 256 * 1024 },
    (_req, body, done) =>
      done(null, Object.fromEntries(new URLSearchParams(body as string))),
  );
  // The PDF browser for letters starts on first use; closing the app closes it, so no Chromium process is left running.
  app.addHook("onClose", closePdfBrowser);
  if (d.cfg.audit.requireKey && !auditKeyFromEnv())
    throw new Error(
      "This agency requires a keyed audit log. Set QCP_AUDIT_KEY (64 hex characters) from your secret store, or turn off audit.requireKey in your settings.",
    );
  const audit = new Audit(
    d.db,
    d.cfg.agencyId,
    d.cfg.softwareOwnership.soloApproval,
    (err, entry) =>
      app.log.error({ err, entry }, "audit export listener failed"),
  );
  d.db.onRollbackFailure = (err) =>
    app.log.error({ err }, "database rollback failed after another error");
  await new WhiteLabelService(d.db, d.cfg, audit).applySavedSettings();
  // Every refused outbound call made with this app's outboundHosts list is audited (NIST AU-2, AU-12, SC-7), from a request or a scheduled job alike. Another app in the same process audits its own.
  const stopOutboundAudit = onOutboundRefused(
    d.cfg.outboundHosts,
    ({ host }) => {
      audit
        .append({
          action: "outbound.blocked",
          outcome: "deny",
          resourceType: "host",
          resourceId: host ?? "not an address",
        })
        .catch((e) =>
          app.log.error({ err: e }, "outbound.blocked audit failed"),
        );
    },
  );
  app.addHook("onClose", (_instance, done) => {
    stopOutboundAudit();
    done();
  });
  /** Today in the agency's time zone; every service that needs today's date gets this one. */
  const today = () => todayYmd(d.cfg.accountManagement.workHours.timeZone);
  const auth = new AuthService(d.db, d.cfg, audit, d.key);
  const isProduction =
    d.cfg.environment === "production" || process.env.NODE_ENV === "production";
  await bindAgency(d.db, d.cfg.agencyId, {
    allowMigrationLogin: !isProduction,
  });
  useJurisdictions(await loadJurisdictionTree(d.db));
  await assertWorkflowMarksConfigured(d.db, d.cfg);
  await assertDeployment(d.db, d.cfg);
  const qc = await QcRules.fromDb(
    d.db,
    d.cfg.brand.jurisdictionId,
    d.cfg.solverTimeoutMs,
  );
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
    openapi: documentHead(d.cfg, d.baseUrl),
    exposeHeadRoutes: false,
    transform: withContractDefaults(jsonSchemaTransform),
    transformObject: withContractReplies(jsonSchemaTransformObject),
  });

  const { ctxOf, setCookie, need, principalOf, openStream } = await installGate(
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
  registerPracticeRegistration(hub);
  registerPracticeWorkspace(hub);
  registerDesignSystemRoutes(hub);
  registerWhiteLabelRoutes(hub);
  registerPasswordMinimumRoutes(hub);
  registerReferenceRoutes(hub);
  registerPolicyPackageRoutes(hub);
  registerCaseRoutes(hub);
  registerDisputeRoutes(hub);
  registerSecondPartyReviewRoutes(hub);
  registerBreakGlassRoutes(hub);
  registerTransmittalRoutes(hub);
  registerAnalyticsRoutes(hub);
  registerQcCalibrationDigestRoutes(hub);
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
  const secondLookDir = d.secondLookDir ?? agencySecondLookDir(d.cfg.agencyId);
  const secondLookMonitoring = new ModelMonitoringService(
    d.db,
    d.cfg,
    audit,
    alertSvc,
    secondLookDir,
  );
  const aiGovernance = new AiGovernanceService(
    d.db,
    d.cfg,
    audit,
    secondLookMonitoring,
  );
  const preApproval = new PreApprovalService(
    d.db,
    d.cfg,
    audit,
    () => caseKeyFrom(loadDataKey()),
    secondLookDir,
  );
  const watch = new AccountWatch(d.db, d.cfg, audit, auth, d.key);
  const docSvc = new DocumentService(
    d.db,
    d.cfg,
    audit,
    today,
    d.documentScanner,
  );
  await new DocumentRequirementService(d.db, d.cfg, docSvc).seedDefaults();
  registerAccountWatchRoutes(app, { watch, principalOf });
  startBackground(app, {
    db: d.db,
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
    aiGovernance,
    modelMonitoring: secondLookMonitoring,
    documentScans: () => docSvc.processPendingScans(),
  });

  registerPublicPolicyGlossary(
    app,
    () => {
      const {
        agency,
        product,
        accent,
        logoUrl,
        legalFooter,
        helpPhone,
        helpEmail,
        languageAccessNotice,
        accessibilityUrl,
        privacyUrl,
        webAddress,
      } = d.cfg.brand;
      return {
        agency,
        product,
        accent,
        logoUrl,
        legalFooter,
        helpPhone,
        helpEmail,
        languageAccessNotice,
        accessibilityUrl,
        privacyUrl,
        webAddress,
      };
    },
    {
      db: d.db,
      agencyId: d.cfg.agencyId,
      jurisdiction: d.cfg.brand.jurisdictionId,
    },
  );
  registerRuleRoutes(app, {
    db: d.db,
    need,
    today,
    needInventory: async (req) => {
      const p = await principalOf(req);
      if (!auth.policy.has(p, "config:read"))
        throw new DomainError(
          "forbidden",
          "Configuration access is required for the portfolio source inventory.",
          403,
        );
      return {
        jurisdictionId: d.cfg.brand.jurisdictionId,
        portfolioOwner: auth.policy.isSoftwareOwner(p),
      };
    },
  });
  registerPolicyDocumentRoutes(app, {
    svc: new PolicyDocumentService(d.db, d.cfg, audit, alertSvc),
    principalOf,
  });
  const dictSvc = new DataDictionaryService(d.db, d.cfg, audit);
  registerAssuranceRoutes(app, {
    svc: new AssuranceService(d.db, d.cfg, audit, today),
    principalOf,
  });
  registerDataDictionaryRoutes(app, { svc: dictSvc, principalOf });
  registerModelSourceRoutes(app, {
    svc: new ModelSourceService(d.db, d.cfg, audit),
    principalOf,
  });
  registerAiGovernanceRoutes(app, { svc: aiGovernance, principalOf });
  registerNotificationRoutes(app, { svc: notifySvc, principalOf });
  registerAlertRoutes(app, { svc: alertSvc, principalOf });
  const langSvc = new LanguageAccessService(d.db, d.cfg, audit);
  registerLanguageAccessRoutes(app, { svc: langSvc, principalOf });
  registerStaffPublicGlossaryRoutes(app, {
    svc: new PublicGlossaryService(d.db, d.cfg, audit),
    principalOf,
  });
  const clockSvc = new NoticeClockService(d.db, d.cfg, audit);
  registerHearingRoutes(app, {
    svc: new HearingService(d.db, d.cfg, audit, clockSvc, langSvc, qc),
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
  return {
    app,
    audit,
    today,
    auth,
    svc,
    qc,
    disputes,
    bg,
    access,
    prov,
    principalOf,
    openStream,
    alertSvc,
    qaFlags,
    trainingSvc,
    preApproval,
    aiGovernance,
    secondLookMonitoring,
    secondLookDir,
    watch,
    dictSvc,
    docSvc,
  };
}

/** Makes the feature services, registers their routes in a fixed order and starts the scheduled extract loads. */
function registerFeatureRoutes(
  d: Deps,
  c: Awaited<ReturnType<typeof createCoreServices>>,
): void {
  const {
    app,
    audit,
    today,
    svc,
    qc,
    principalOf,
    alertSvc,
    qaFlags,
    secondLookDir,
    secondLookMonitoring,
    docSvc,
  } = c;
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
    // The outbound call is injected here so no file under server/iee names it. X-21.1: it refuses a host not on outboundHosts.
    (u: string, i: unknown) =>
      guardFetch(d.cfg.outboundHosts)(u, i as RequestInit),
  );
  // X-4.4: scheduled extract loads. Like the other timers, they run only when QCP_SCHEDULER=1, never in tests.
  if (process.env.QCP_SCHEDULER === "1") {
    const t = setInterval(() => {
      ieeSchedules
        .runDue()
        .catch((e) =>
          app.log.error({ err: e }, "scheduled extract load failed"),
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
  registerRenewalReviewRoutes(app, {
    db: d.db,
    config: d.cfg,
    audit,
    principalOf,
  });
  const secondLookSettings = new SecondLookSettingsService(
    d.db,
    d.cfg,
    audit,
    secondLookDir,
  );
  registerSecondLookRoutes(app, {
    readCase: (pr, id) => svc.get(pr, id),
    svc: new SecondLookService(d.db, d.cfg, audit, qc, secondLookDir),
    settings: secondLookSettings,
    training: new SecondLookTrainingService(
      d.db,
      d.cfg,
      audit,
      qc,
      secondLookSettings,
      secondLookDir,
    ),
    listDir: secondLookDir,
    monitoring: secondLookMonitoring,
    impact: new PilotImpactService(d.db, d.cfg, audit, secondLookMonitoring),
    principalOf,
  });
  registerPreApprovalRoutes(app, { svc: c.preApproval, principalOf });
  const opsSvc = new OpsService(d.db, d.cfg, audit);
  registerOpsRoutes(app, {
    svc: opsSvc,
    review: new SecurityReviewService(d.db, d.cfg, audit, opsSvc),
    db: d.db,
    cfg: d.cfg,
    principalOf,
  });
  const deskAidSvc = new DeskAidService(d.db, d.cfg, audit, today);
  registerTrainingRoutes(app, {
    svc: c.trainingSvc,
    deskAids: deskAidSvc,
    principalOf,
  });
  registerCallCenterRoutes(app, {
    svc: new CallCenterService(d.db, d.cfg, audit),
    principalOf,
    openStream: c.openStream,
  });
  registerScimRoutes(app, {
    cfg: d.cfg,
    svc: new ScimService(
      d.db,
      d.cfg,
      audit,
      c.auth,
      c.prov,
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
    today,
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
    retention: new ChatRecordKeepingService(d.db, d.cfg, audit, today),
    svc: new PolicyChatService(d.db, d.cfg, audit, svc, today, {}, manualSvc),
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
      c.dictSvc,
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
  registerMailroomRoutes(
    app,
    new MailroomService(d.db, d.cfg, audit, docSvc),
    principalOf,
    docSvc.uploadBodyLimit(),
  );
  registerDocumentRoutes(app, {
    svc: docSvc,
    cases: svc,
    evidence: new CaseEvidenceService(d.db, d.cfg, audit, docSvc, svc),
    requirements: new DocumentRequirementService(d.db, d.cfg, docSvc),
    retention: new DocumentRetentionService(d.db, d.cfg, docSvc, today),
    principalOf,
  });
  const screening = new DocumentScreeningService(
    d.db,
    d.cfg,
    audit,
    docSvc,
    today,
  );
  docSvc.afterUpload = (pr, docId, code) =>
    screening.afterUpload(pr, docId, code);
  registerScreeningRoutes(app, { svc: screening, principalOf });
  const incomeSvc = new IncomeService(d.db, d.cfg, audit, docSvc, today, () =>
    caseKeyFrom(loadDataKey()),
  );
  registerIncomeRoutes(app, { svc: incomeSvc, principalOf });
  registerEmployerVerificationRoutes(app, {
    svc: new EmployerVerificationService(d.db, d.cfg, audit, docSvc, today),
    principalOf,
  });
  registerWageDataRoutes(app, {
    svc: new WageDataService(d.db, d.cfg, audit, docSvc, incomeSvc, today),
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
      today,
      (ruleId, actorId) => deskAidSvc.ruleChanged(ruleId, actorId),
    ),
    principalOf,
  });
  registerCorrectiveActionRoutes(app, {
    svc: new CorrectiveActionService(d.db, d.cfg, audit, qc),
    principalOf,
  });
}

export async function buildApp(d: Deps): Promise<{
  app: FastifyInstance;
  audit: Audit;
  auth: AuthService;
  svc: CaseService;
  qc: QcRules;
  disputes: DisputeService;
  bg: BreakGlassService;
  access: AccessSettingsService;
  aiGovernance: AiGovernanceService;
  watch: AccountWatch;
  docSvc: DocumentService;
}> {
  const core = await createCoreServices(d);
  registerFeatureRoutes(d, core);
  const {
    app,
    audit,
    auth,
    svc,
    qc,
    disputes,
    bg,
    access,
    aiGovernance,
    watch,
    docSvc,
  } = core;
  await registerApiDocsRoutes(app, d.cfg, d.baseUrl);
  await registerWebRoutes(app, d.webRoot);
  return {
    app,
    audit,
    auth,
    svc,
    qc,
    disputes,
    bg,
    access,
    aiGovernance,
    watch,
    docSvc,
  };
}
