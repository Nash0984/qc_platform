# `api/` — Express Server Directory

This directory contains the entire Express + Node.js delivery and platform backend for the JAWN platform. It is organized into routes, capability-owned services, infrastructure services, background jobs, database seeding, and shared utilities. The server entry point is `index.ts`; the Express app is assembled in `app.ts`.

---

## Top-level files

| File                     | What it does                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `index.ts`               | Server entry point: imports `app.ts`, starts the HTTP listener, and registers shutdown hooks.                    |
| `app.ts`                 | Express app factory: registers global middleware, loads all route groups, and attaches the global error handler. |
| `routes.ts`              | Top-level route aggregator: imports all `routes/groups/*.ts` bundles and mounts them onto the Express app.       |
| `db.ts`                  | Drizzle ORM client singleton exported for use across all services.                                               |
| `dbConnectionHelpers.ts` | Helper functions for testing database connectivity and handling connection errors with structured logging.       |
| `objectStorage.ts`       | Object-storage client (Replit Object Storage) for document and export file persistence.                          |
| `vite.ts`                | Vite dev-server middleware integration for serving the React frontend during development.                        |
| `README.md`              | Package-local developer and command guidance.                                                                    |

---

## Subdirectories

| Directory                              | Purpose                                                                 |
| -------------------------------------- | ----------------------------------------------------------------------- |
| [`routes/`](#routes)                   | Express route handlers, organized by domain                             |
| [`routes/groups/`](#routesgroups)      | Route-group bundles that mount related routes together                  |
| [`middleware/`](#middleware)           | Express middleware (auth, rate limiting, PII, uploads, etc.)            |
| [`jobs/`](#jobs)                       | Background job scheduler, worker, and job handler functions             |
| [`admin/`](#admin)                     | Admin-owned handlers and services                                       |
| [`platform-health/`](#platform-health) | Environment, database, integration, and runtime health services         |
| [`help/`](#help)                       | Contextual help retrieval                                               |
| [`infrastructure/`](#infrastructure)   | Infrastructure services (AI, cache, KMS, health, metrics, etc.)         |
| [`db/`](#db)                           | Database setup: seeds, RLS policies, triggers, and index scripts        |
| [`config/`](#config)                   | Configuration constants (FPL tables, session, EITC limits, timeouts)    |
| [`repositories/`](#repositories)       | Domain-agnostic data-access repositories                                |
| [`shared/`](#shared)                   | Shared utilities: audit logging, domain events, base repository         |
| [`utils/`](#utils)                     | General-purpose utility functions                                       |
| [`types/`](#types)                     | TypeScript type declarations (Express extensions, module augmentations) |

---

## `routes/`

Express route handlers. Each file corresponds to one functional domain and is mounted via a route-group bundle. Route files export one or more Express `Router` instances.

### Admin routes

| File                                     | What it does                                                                                                                                                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin.routes.ts`                        | Core admin routes: platform configuration, user management, and ops controls.                                                                                                                                                                              |
| `adminBranding.routes.ts`                | Routes for tenant branding: logo upload, color-theme config, and preview.                                                                                                                                                                                  |
| `adminBurden.routes.ts`                  | Admin routes for Paperwork Reduction Act burden-reduction reporting and data entry.                                                                                                                                                                        |
| `adminChipIncomeLimits.routes.ts`        | CRUD routes for CHIP income limit tables by state and household size.                                                                                                                                                                                      |
| `adminDbHealth.routes.ts`                | Database health and diagnostics routes for admin dashboards.                                                                                                                                                                                               |
| `adminDocumentRequirements.routes.ts`    | Routes for configuring which documents are required per program and household type.                                                                                                                                                                        |
| `adminEfile.routes.ts`                   | Routes for monitoring IRS e-file transmission status and error rates.                                                                                                                                                                                      |
| `adminEnvHealth.routes.ts`               | Routes for environment health check results and crash log review.                                                                                                                                                                                          |
| `adminIntegrationHealth.routes.ts`       | Routes for checking the connection status of all registered external integrations.                                                                                                                                                                         |
| `adminNoticeTranslationStatus.routes.ts` | Routes for tracking the translation completion status of outbound notices by language.                                                                                                                                                                     |
| `adminSecurityPosture.routes.ts`         | Routes for the NIST 800-53 / IRS 1075 security posture assessment view.                                                                                                                                                                                    |
| `adminSkipDecisions.routes.ts`           | Routes for reviewing and auditing Z3-skip decisions (cases that bypassed formal verification).                                                                                                                                                             |
| `adminVitaCache.routes.ts`               | Routes for managing the VITA knowledge-base embedding cache (invalidation, status).                                                                                                                                                                        |
| `adminZ3CacheSweep.routes.ts`            | Admin sweep endpoint (`POST /api/admin/z3-cache/sweep`) that evicts all orphaned `z3:eligible:*` Redis entries for every active jurisdiction. Run after Redis failover or snapshot restore. Auth: `platform_admin`.                                        |
| `adminZ3ProofExport.routes.ts`           | Proof-export pipeline (`GET /api/admin/z3-proof-export/:runId`) and axiom review queue (`GET/PATCH /api/admin/axiom-review/…`). Auth: `platform_admin`.                                                                                                    |
| `adminAutoEvaluateMetrics.routes.ts`     | Routes for triggering auto-evaluation of model accuracy metrics on admin demand.                                                                                                                                                                           |
| `abawdVerifications.routes.ts`           | Routes for ABAWD work-requirement verification records and exemption adjudication.                                                                                                                                                                         |
| `adminControlCoverage.routes.ts`         | Routes for the compliance control-annotation coverage report: scans high-risk TypeScript files and returns how many have `@control` or `@control-exempt` annotations vs. how many are still grandfathered. Results are cached for 5 minutes.               |
| `adminPiiNullCheck.routes.ts`            | Routes for the encrypted-PII null-check report: verifies that every encrypted-PII and blind-index column in the four PII-bearing tables is fully populated per IRS Pub 1075, HIPAA 45 CFR § 164.312, and CMS MARS-E 2.2. Results are cached for 5 minutes. |
| `featureFlags.routes.ts`                 | Routes for reading and toggling feature flags.                                                                                                                                                                                                             |
| `gamification.routes.ts`                 | Routes for navigator badge awards, leaderboard, and KPI tracking.                                                                                                                                                                                          |
| `manualSections.routes.ts`               | Routes for CRUD on policy manual sections.                                                                                                                                                                                                                 |
| `policyAnalogParams.routes.ts`           | Routes for the JAWN policy parameter format — read and write program parameter trees.                                                                                                                                                                      |
| `policyParams.routes.ts`                 | Routes for policy parameter value management (FPL percentages, income limit multipliers).                                                                                                                                                                  |
| `policyVariables.routes.ts`              | Routes for CRUD on named policy variables (reusable constants in the rule engine).                                                                                                                                                                         |
| `programScope.routes.ts`                 | Routes for enabling/disabling programs per jurisdiction.                                                                                                                                                                                                   |
| `provisionMappings.routes.ts`            | Routes for mapping regulatory provisions to JAWN rule objects.                                                                                                                                                                                             |
| `scheduler.routes.ts`                    | Routes for triggering and inspecting scheduled batch jobs.                                                                                                                                                                                                 |
| `securityExceptions.routes.ts`           | Routes for creating and expiring security policy exception records.                                                                                                                                                                                        |
| `stateConfiguration.routes.ts`           | Routes for reading and writing state-level configuration objects.                                                                                                                                                                                          |
| `system.routes.ts`                       | Routes for low-level platform diagnostics (environment info, uptime, version).                                                                                                                                                                             |
| `thesisEvaluation.routes.ts`             | Routes for the thesis / evaluation-framework assessment submissions.                                                                                                                                                                                       |
| `zenRuleEngine.routes.ts`                | Routes for the experimental Zen rule engine integration.                                                                                                                                                                                                   |
| `documentationExport.routes.ts`          | Routes for exporting canonical platform documentation as PDF or ZIP.                                                                                                                                                                                       |
| `platformConfig.routes.ts`               | Routes for tenant and platform configuration (tenantRouter, platformRouter).                                                                                                                                                                               |
| `platformDocumentation.routes.ts`        | Routes for serving embedded platform documentation pages.                                                                                                                                                                                                  |

### Eligibility and casework routes

| File                                  | What it does                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `eligibility.routes.ts`               | Core eligibility determination routes: run, retrieve, and override determinations.                                |
| `eligibilityDeterminations.routes.ts` | Routes for listing and querying the `eligibility_determinations` table directly.                                  |
| `eligibilityProgramCatalog.ts`        | Route serving the program catalog — all programs with their eligibility criteria summaries.                       |
| `casework.routes.ts`                  | EligibilityWorker routes: case CRUD (casesRouter), household management, case notes, and HITL queue (hitlRouter). |
| `changeReport.routes.ts`              | Routes for submitting and processing mid-certification change reports.                                            |
| `claimEstablishment.routes.ts`        | Routes for establishing overpayment or underpayment claims.                                                       |
| `ebtTheftClaim.routes.ts`             | Routes for EBT skimming/theft claim submission, status, and benefit replacement.                                  |
| `automation.routes.ts`                | Routes for auto-population (autoPopulateRouter), gated workflows, and RPA no-touch (rpaRouter).                   |
| `certificationDocket.routes.ts`       | Routes for the certification renewal docket: listing, triggering, and managing renewal batches.                   |
| `exParteRenewal.routes.ts`            | Routes for ex parte (agency-initiated) renewal processing and status.                                             |
| `digitalTwin.routes.ts`               | Routes for digital-twin snapshots, policy scenario simulation, and case analysis.                                 |
| `caseloadTwin.routes.ts`              | Routes for caseload-level digital-twin analytics.                                                                 |
| `workRequirement.routes.ts`           | Routes for ABAWD / Medicaid work-requirement evaluation, hour tracking, and exemption status.                     |
| `workRequirementNotices.routes.ts`    | Routes for generating and retrieving work-requirement notices.                                                    |
| `jurisdictionWaiver.routes.ts`        | Routes for CMS-approved Medicaid demonstration waiver records (Section 1115 / 1902(e)(14)(A)).                    |
| `screener.routes.ts`                  | Routes for the eligibility-worker-facing eligibility screener.                                                    |
| `publicScreener.routes.ts`            | Routes for the public (unauthenticated) benefits screener.                                                        |
| `publicScreening.routes.ts`           | Additional public screening routes (alternate flow).                                                              |
| `magi.routes.ts`                      | Routes for Medicaid MAGI (Modified Adjusted Gross Income) calculations.                                           |
| `immigrationEligibility.routes.ts`    | Routes for immigration-status-based eligibility screening.                                                        |
| `crossEnrollment.routes.ts`           | Routes for cross-program enrollment records and dual-enrollment alerts.                                           |
| `crossEnrollmentEngine.routes.ts`     | Routes for triggering the cross-enrollment engine on a submitted application.                                     |
| `crossEnrollmentTrigger.routes.ts`    | Routes for MAGI-based cross-enrollment triggers.                                                                  |
| `crossProgramQC.routes.ts`            | Routes for cross-program quality-control check results.                                                           |
| `householdProfiles.routes.ts`         | Routes for household profiler sessions and structured household data.                                             |
| `lifecycleFamilies.routes.ts`         | Routes for lifecycle family seed data used in demo and testing contexts.                                          |
| `lapseRisk.routes.ts`                 | Routes for benefit-lapse risk scores and at-risk household lists.                                                 |
| `proactiveProfiling.routes.ts`        | Routes for proactive outreach profiling records and targeting lists.                                              |
| `proApplicantGate.routes.ts`          | Routes for verifying pro-applicant (eligibility-worker-on-behalf-of-client) authorization.                        |
| `myPolicyImpacts.routes.ts`           | Routes returning the policy changes that affect a specific applicant's benefits.                                  |
| `benefitPrograms.routes.ts`           | Routes for the benefit program catalog and individual program metadata.                                           |
| `benefitsPlanning.routes.ts`          | Routes for benefits planning calculations (cliff analysis, scenario modelling).                                   |

### QC and compliance routes

| File                             | What it does                                                                               |
| -------------------------------- | ------------------------------------------------------------------------------------------ |
| `per.routes.ts`                  | Payment Error Rate routes: PER queue management, nudge actions, and QC data.               |
| `perAuditor.routes.ts`           | Routes for the PER auditor tool: structured review submission and outcome recording.       |
| `qcReview.routes.ts`             | Routes for QC case review records: read, create, and update review findings.               |
| `qcCap.routes.ts`                | Routes for Corrective Action Plan (CAP) CRUD and status tracking.                          |
| `qcRiskGate.routes.ts`           | Routes for the QC risk-gate: check whether a case must be held for QC before finalization. |
| `qcStatisticalReport.routes.ts`  | Routes for FNS QC statistical reports (FNS-810 / FNS-811 equivalents).                     |
| `churnTracking.routes.ts`        | Routes for tracking benefit-program churn (exits and re-entries) over time.                |
| `complianceAssessment.routes.ts` | Routes for compliance assessment runs and their Z3 proof evidence results.                 |
| `complianceHealth.routes.ts`     | Routes for the compliance health dashboard: open findings, remediation status.             |
| `compliance.routes.ts`           | Core compliance routes: rule compliance checks and compliance event logging.               |
| `audit.routes.ts`                | Routes for querying the immutable audit log.                                               |
| `adaCompliance.routes.ts`        | Routes for ADA compliance tracking: WCAG findings, remediation tasks, and grievance log.   |
| `gdpr.routes.ts`                 | Routes for GDPR data-subject rights: erasure, portability, and breach notification.        |
| `hipaa.routes.ts`                | Routes for HIPAA security rule compliance: PHI access logs and security control status.    |
| `fnsStateOptions.routes.ts`      | Routes for FNS state option election records.                                              |
| `fnsErrorReports.routes.ts`      | Routes for FNS SNAP quality control error report upload and reconciliation.                |
| `fns310Elements.routes.ts`       | Routes for FNS-310 data elements used in federal SNAP reporting.                           |
| `aptReporting.routes.ts`         | Routes for APT (Application Processing Timeliness) federal reporting.                      |
| `tanfFederalReporting.routes.ts` | Routes for TANF ACF-199 and ACF-196R federal reporting extract generation.                 |
| `mesCertification.routes.ts`     | Routes for Medicaid Enterprise System (MES) certification artifact management.             |
| `legalDisclosures.routes.ts`     | Routes for legal disclosure pages and required notice retrieval.                           |
| `legalOntology.routes.ts`        | Routes for the legal ontology graph: browse statutory concepts and their relationships.    |
| `ontology.routes.ts`             | Routes for the general JAWN knowledge-graph ontology.                                      |
| `transparency.routes.ts`         | Routes for the algorithmic transparency registry: model cards and decision explanations.   |

### Document routes

| File                                          | What it does                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `documents/documents.routes.ts`               | Core document CRUD routes: list, retrieve, delete.                                                  |
| `documents/applicantDocuments.routes.ts`      | Routes for documents uploaded by an applicant (self-service context).                               |
| `documents/caseDocuments.routes.ts`           | Routes for attaching and listing documents on a specific case.                                      |
| `documents/upload.routes.ts`                  | Routes for initiating a document upload (generates a pre-signed URL or handles direct upload).      |
| `documents/intelligentUpload.routes.ts`       | Routes for the intelligent upload flow: trigger OCR + extraction immediately after upload.          |
| `documents/verifyDocument.routes.ts`          | Routes for submitting and retrieving document verification results from the AI pipeline.            |
| `documents/documentReviews.routes.ts`         | Routes for eligibility worker document review actions (accept, reject, request re-upload).          |
| `documents/documentState.routes.ts`           | Routes for reading and updating document state transitions (received → reviewed → verified).        |
| `documents/documentPreview.routes.ts`         | Routes for generating secure signed URLs for document preview in the eligibility worker interface.  |
| `documents/analyzeDocumentDetailed.routes.ts` | Routes for the detailed AI analysis pass (field-level extraction confidence, fraud signals).        |
| `documents/documentTraining.routes.ts`        | Routes for submitting document feedback to the AI training pipeline.                                |
| `documents/evidence.routes.ts`                | Routes for managing documents as evidence attached to a specific eligibility factor.                |
| `documents/snapIntelligence.routes.ts`        | Routes for the SNAP intelligence document analysis (cost-share, participation data).                |
| `documents/publicDocuments.routes.ts`         | Public (unauthenticated) routes for document upload (work verification, general upload).            |
| `documents/helpers.ts`                        | Shared helper functions for document route handlers (MIME type validation, virus scan integration). |
| `documents/index.ts`                          | Barrel export and router mounting for all document sub-routes.                                      |
| `extractionJobs.routes.ts`                    | Routes for background document extraction job status and results.                                   |
| `historicalIngestion.routes.ts`               | Routes for ingesting historical case document batches.                                              |
| `mailroom.routes.ts`                          | Routes for the digital mailroom: inbound scanned mail, fax, and email assignment.                   |

### Auth, consent, and notice routes

| File                         | What it does                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `auth.routes.ts`             | Authentication routes: login, signup, logout, MFA enrollment and challenge, WebAuthn/passkey. |
| `consent.routes.ts`          | Routes for recording and retrieving PII consent records.                                      |
| `noticeVault.routes.ts`      | Routes for the legal notice vault: active notice retrieval and acknowledgement recording.     |
| `noticeGeneration.routes.ts` | Routes for generating eligibility, denial, and renewal notices.                               |
| `plainLanguage.routes.ts`    | Routes for plain-language processing: readability scoring and rewrite suggestions.            |
| `pushSubscription.routes.ts` | Routes for managing browser push-notification subscriptions.                                  |
| `smsWebhook.routes.ts`       | Inbound Twilio SMS webhook route: receives status-update texts from clients.                  |
| `cspReport.routes.ts`        | Inbound CSP violation report endpoint.                                                        |

### Policy and rules routes

| File                          | What it does                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| `policyAuthoring.routes.ts`   | Routes for the policy authoring workspace: draft, version, and publish rule changes.              |
| `policyChanges.routes.ts`     | Routes for the policy change log: pending and published changes with effective dates.             |
| `policyEmbeddings.routes.ts`  | Routes for managing the vector embedding index of policy manual sections (semantic search).       |
| `policyManual.routes.ts`      | Routes for reading policy manual sections (staff and public).                                     |
| `policyMonitor.routes.ts`     | Routes for the policy health monitor: failing rules and expiring parameter values.                |
| `policySources.routes.ts`     | Routes for managing authoritative policy source documents (CFR, federal memos, state directives). |
| `jurisdictionRules.routes.ts` | Routes for jurisdiction-specific rule calculations (SNAP, Medicaid, TANF, etc.).                  |
| `legislative.routes.ts`       | Routes for legislative session windows and pending statutory changes.                             |
| `config.routes.ts`            | Routes for reading runtime configuration flags exposed to the frontend.                           |

### Analytics and reporting routes

| File                                | What it does                                                                                         |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `analytics.routes.ts`               | Caseload analytics routes: application volume, processing times, program breakdowns.                 |
| `analyticsOverview.routes.ts`       | Summary analytics overview routes for the staff analytics landing page.                              |
| `evaluation.routes.ts`              | Routes for model evaluation framework runs and benchmark results.                                    |
| `aiMonitoring.routes.ts`            | Routes for AI model monitoring: confidence distributions, drift alerts, accuracy trends.             |
| `mlPipeline.routes.ts`              | Routes for the ML pipeline: trigger retraining, check training status, retrieve model versions.      |
| `mlPipeline.modelCards.ts`          | Routes serving model card JSON for the AI transparency registry.                                     |
| `ml.routes.ts`                      | General ML routes: prediction serving, feature importance, and model metadata.                       |
| `fairness.routes.ts`                | Routes for AI fairness metrics: demographic parity, equalized odds, and disparity reports.           |
| `kpiTracking.routes.ts`             | Routes for KPI metric storage and retrieval.                                                         |
| `alerts.routes.ts`                  | Routes for system alert management (create, acknowledge, resolve).                                   |
| `competitiveIntelligence.routes.ts` | Routes for competitive landscape data (peer IES platform comparisons).                               |
| `workforceIntelligence.routes.ts`   | Routes for workforce intelligence signals: attrition risk, performance trends, and staffing metrics. |

### Tax and VITA routes

| File                                     | What it does                                                                            |
| ---------------------------------------- | --------------------------------------------------------------------------------------- |
| `vita.routes.ts`                         | Core VITA routes: intake, case management, volunteer assignments, and site info.        |
| `vitaAttribution.routes.ts`              | Routes for tracking VITA benefit attribution (EITC/CTC discovered during tax prep).     |
| `vitaConsent.routes.ts`                  | Routes for VITA-to-benefits data-sharing consent records.                               |
| `vitaTopics.routes.ts`                   | Routes for the VITA knowledge base topic index.                                         |
| `tax.routes.ts`                          | General tax routes: EITC/CTC calculation, state tax bracket lookup.                     |
| `taxFiling.routes.ts`                    | Routes for VITA return filing: create return, update status, retrieve transcript.       |
| `taxReturns.routes.ts`                   | Routes for the taxpayer's filed-returns history and transcript access.                  |
| `taxCrossEnrollment.routes.ts`           | Routes for detecting benefit program eligibility discovered during the VITA tax intake. |
| `taxpayer.routes.ts`                     | Routes for the taxpayer self-service portal: documents, messages, signature status.     |
| `taxpayerBenefitOpportunities.routes.ts` | Routes for benefit opportunities surfaced to a taxpayer based on their tax return data. |
| `publicTax.routes.ts`                    | Unauthenticated tax information routes: free-file resources, VITA site locator.         |
| `form8879.routes.ts`                     | Routes for Form 8879 e-signature records: create, status, and completion.               |
| `efileQueue.routes.ts`                   | Routes for the IRS MeF e-file queue: submission status, drain, and retry.               |

### Intake and eligibility-worker-support routes

| File                                      | What it does                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `intakeCopilot.routes.ts`                 | Routes for the intake copilot AI assistant: session management and hint generation.  |
| `contextualHelp.routes.ts`                | Routes for loading contextual help content for a given page or field.                |
| `eligibilityCheck.routes.ts`              | Routes for applicant-facing eligibility checks before a full determination.          |
| `eligibilityCheckHints.routes.ts`         | Routes for plain-language eligibility hints about data gaps before determination.    |
| `appointments.routes.ts`                  | Routes for scheduling, retrieving, and managing eligibility worker appointments.     |
| `delegations.routes.ts`                   | Routes for case delegation records (temporary authority transfer between workers).   |
| `supervisorReview.routes.ts`              | Routes for the supervisor review queue: submission, approval, and rejection.         |
| `callCenter.routes.ts`                    | Routes for call center event logging, queue status, and CTI integration.             |
| `deskAid.routes.ts`                       | Routes for desk aid content retrieval (quick-reference rule cards).                  |
| `eligibilityWorkerJurisdiction.routes.ts` | Routes for resolving the active jurisdiction rules context for a eligibility-worker. |
| `omnichannelConfig.routes.ts`             | Routes for omnichannel configuration: chat, SMS, and voice channel settings.         |
| `phoneCti.routes.ts`                      | Routes for the phone CTI (computer telephony integration) event log.                 |
| `phone.routes.ts`                         | General phone channel routes: inbound call records and callback scheduling.          |
| `search.routes.ts`                        | Unified search routes: cross-entity search across cases, households, and documents.  |
| `master.routes.ts`                        | Master data routes: program-agency mappings, program parameters, and lookup tables.  |

### Interpreter and hearing routes

| File                           | What it does                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------- |
| `interpreter.routes.ts`        | Routes for interpreter service requests, assignments, and availability.                |
| `interpreterBooking.routes.ts` | Routes for booking an interpreter for a specific hearing or appointment.               |
| `fairHearing.routes.ts`        | Routes for fair hearing records: intake, aid-paid-pending, decision, and outcome.      |
| `phlFairHearing.routes.ts`     | Routes for Philadelphia-specific fair hearing workflows.                               |
| `hearingConfig.routes.ts`      | Routes for configuring fair hearing settings (deadlines, procedures) per jurisdiction. |

### Partner and integration routes

| File                                      | What it does                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `navigator.routes.ts`                     | Routes for navigator accounts: CRUD, assignment, client lists, and performance data.             |
| `communityReferrals.routes.ts`            | Routes for community resource referral records.                                                  |
| `communityResources.routes.ts`            | Routes for the community resource directory (food banks, housing, health clinics).               |
| `communityPartnerCertification.routes.ts` | Routes for CBO partner certification status and renewal.                                         |
| `outreach.routes.ts`                      | Routes for client outreach (clientRouter), document reprocessing, and supervisor queues.         |
| `integration.routes.ts`                   | Routes for managing external integration connections (state legacy systems, third-party APIs).   |
| `integrations.routes.ts`                  | Routes for the integration health registry and adapter status checks.                            |
| `externalIntegration.routes.ts`           | Routes for triggering and monitoring external data pulls (SVES, SOLQI, employer verification).   |
| `externalDataSources.routes.ts`           | Routes for managing available external data source configurations.                               |
| `partnerApi.routes.ts`                    | Routes for the partner API: batch certification submission and referral tracking.                |
| `propelPartner.routes.ts`                 | Routes for the Propel EBT balance integration.                                                   |
| `publicApi.routes.ts`                     | Routes for the public API (unauthenticated external-developer endpoints).                        |
| `publicCaseCounts.routes.ts`              | Route serving anonymized public case-count statistics.                                           |
| `publicJurisdictions.routes.ts`           | Route serving the list of active JAWN jurisdictions for the public portal.                       |
| `publicPlatformScorecard.routes.ts`       | Route serving the public platform performance scorecard.                                         |
| `stateLegacySystem.routes.ts`             | Routes for state legacy system adapter status and manual sync triggers.                          |
| `vaLighthouse.routes.ts`                  | Routes for VA Lighthouse veteran-status verification calls.                                      |
| `mcoEncounter.routes.ts`                  | Routes for Medicaid MCO encounter data: submission, acceptance status, and 820/834 transactions. |
| `planChoice.routes.ts`                    | Routes for managed-care plan selection records.                                                  |
| `ievs.routes.ts`                          | Routes for IEVS (Income and Eligibility Verification System) discrepancy records.                |
| `healthExchangeLogs.routes.ts`            | Routes for ACA Health Exchange account verification logs.                                        |

### Miscellaneous routes

| File                             | What it does                                                                                                                                                             |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `chat.routes.ts`                 | Routes for the AI benefits chat assistant: session, message streaming, and history.                                                                                      |
| `health.routes.ts`               | Health check routes: `/health` and `/ready` used by load balancers and uptime monitors.                                                                                  |
| `offices.routes.ts`              | Routes for local benefit office information (hours, contact, capacity).                                                                                                  |
| `localOffices.routes.ts`         | Routes for the office locator map data.                                                                                                                                  |
| `dbOutageIncidents.routes.ts`    | Routes for database outage incident log records.                                                                                                                         |
| `aive.routes.ts`                 | Routes for the AI Verification & Evidence (AIVE) human-in-the-loop accuracy review.                                                                                      |
| `apiDocs.routes.ts`              | Routes serving the API documentation data (endpoint definitions, category metadata).                                                                                     |
| `misc.routes.ts`                 | Miscellaneous utility routes that don't fit a dedicated domain file.                                                                                                     |
| `researchPatterns.routes.ts`     | Routes for research pattern data: case events, wizard flows, SNAP test, and MeF pool (mounts caseEventsRouter, wizardFlowRouter, multiProgramTestRouter, mefPoolRouter). |
| `research.routes.ts`             | Routes for the research data access portal (DSA-gated de-identified data).                                                                                               |
| `training.routes.ts`             | Routes for the training library: course catalog, completion records, and certificate status.                                                                             |
| `unifiedIntake.routes.ts`        | Routes for the unified multi-benefit intake flow: session management and step persistence.                                                                               |
| `signature.routes.ts`            | Routes for e-signature workflows: initiate, complete, and status.                                                                                                        |
| `programAgencyMapping.routes.ts` | Routes for program-to-agency mapping records.                                                                                                                            |
| `dataGovernance.routes.ts`       | Routes for the data governance catalog (data assets, processing purposes).                                                                                               |
| `etPrograms.routes.ts`           | Routes for employment and training program directory.                                                                                                                    |
| `ccdf.routes.ts`                 | Routes for CCDF (childcare subsidy) eligibility and benefit data.                                                                                                        |
| `lifelineApplication.routes.ts`  | Routes for Lifeline phone/internet subsidy applications.                                                                                                                 |

## `routes/groups/`

Route-group bundles that aggregate related route files and mount them onto the Express app in `routes.ts`. Each file imports and registers a logical slice of the API.

| File                   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `adminRoutes.ts`       | Admin group: compliance health, branding, CHIP limits, document requirements, e-file, feature flags, ABAWD, VA Lighthouse, integration health, DB health, env health, VITA cache, notice translation, policy sources, params, program scope, master data, platform config, security exceptions, system, skip decisions, security posture, historical ingestion, auto-evaluate metrics, documentation export, policy analog params, and Zen rule engine routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `analyticsRoutes.ts`   | Analytics group: analytics overview, analytics detail, competitive intelligence, AI monitoring, ML pipeline, fairness, evaluation, and churn tracking routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `caseworkRoutes.ts`    | Casework group: cases, households, case notes, HITL, digital twin, caseload twin, scenario, automation (RPA, gated workflows, auto-populate), EBT theft claims, change reports, claims establishment, cross-enrollment triggers, research patterns, certification dockets, state waivers, MAGI, navigator, call center, outreach, supervisor/user/customer management, delegation, helpdesk tickets, screener, QC reviews, CAP, risk gate, PER, PER auditor, household profiler, missing docs, appointments, deskaid, IEVS, MCO encounters, supervisor review, interpreter booking, fair hearings, PHL fair hearings, hearing config, community partner certification, eligibility determination, state rules, SNAP work requirements, QC statistical reports, certification expiry, proactive profiling, lapse risk, ACA referral demo, plan choice, health exchange logs, pro-applicant gate, cross-enrollment engine, eligibility check, and contextual help routes. |
| `complianceRoutes.ts`  | Compliance group: DSA, HIPAA, GDPR, consent, audit, ADA compliance, FNS state options, FNS error reports, FNS-310, APT reporting, TANF federal reporting, MES certification, plain language, notice vault, notice generation, data governance, QC statistical reports, cross-program QC, and compliance assessment routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `eligibilityRoutes.ts` | Eligibility group: core eligibility, public screener, public screening, cross-enrollment, cross-enrollment engine, CCDF, NSLP, Lifeline, Section 8, WIC, SSI, CHIP, TANF, Summer EBT, and immigration eligibility routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `publicRoutes.ts`      | Public (unauthenticated) group: public tax, public case counts, public jurisdictions, public platform scorecard, public API, public documents, life events webhook, and omnichannel config routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `taxRoutes.ts`         | Tax group: VITA, VITA attribution, VITA consent, VITA topics, tax, tax filing, tax returns, tax cross-enrollment, taxpayer portal, taxpayer benefit opportunities, Form 8879, e-file queue, and VITA admin cache routes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

---

## `middleware/`

Express middleware applied globally or to specific route groups.

| File                          | What it does                                                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `auth.ts`                     | JWT authentication middleware: verifies the session token and attaches `req.user` (role, userId, jurisdiction). |
| `apiKeyAuth.ts`               | API-key authentication middleware for the partner API and external integrations.                                |
| `apiVersioning.ts`            | Adds the `X-API-Version` header and routes requests to version-specific handlers when applicable.               |
| `acceptLanguage.ts`           | Parses the `Accept-Language` header and attaches `req.locale` for i18n-aware responses.                         |
| `adminApplicantFallback.ts`   | Fallback that allows an admin user to impersonate an applicant role for support purposes.                       |
| `adverseActionNoticeAlert.ts` | Fires an alert when a route response will trigger an adverse-action notice, for compliance logging.             |
| `avScan.ts`                   | Antivirus scan middleware: forwards uploaded files to ClamAV before storing them.                               |
| `avScanCircuitBreaker.ts`     | Circuit breaker around the ClamAV scan; degrades to a warning flag if ClamAV is unavailable.                    |
| `corsConfig.ts`               | CORS configuration: allows Replit preview domains and tenant-configured origins; blocks all others.             |
| `csrfProtection.ts`           | CSRF token validation for all state-mutating requests (POST, PUT, PATCH, DELETE).                               |
| `databaseUnavailableAlert.ts` | Middleware that returns a 503 with a structured error when the database connection pool is exhausted.           |
| `enhancedRateLimiting.ts`     | Per-route rate limiting with Redis-backed counters and dynamic thresholds by role and endpoint.                 |
| `errorHandler.ts`             | Domain-specific error handler: maps known error classes to HTTP status codes with structured JSON.              |
| `executionContext.ts`         | Attaches a per-request execution context (requestId, traceId, startTime) to `req.ctx`.                          |
| `fileUploadSecurity.ts`       | Validates file uploads: MIME type allowlist, size limits, and filename sanitization.                            |
| `globalErrorHandler.ts`       | Final Express error handler: catches unhandled errors, logs them, and returns a safe 500 response.              |
| `gracefulShutdown.ts`         | SIGTERM / SIGINT handler: drains in-flight requests before closing the HTTP server and DB pool.                 |
| `healthCheck.ts`              | Lightweight inline health check middleware mounted at `/health` (no auth required).                             |
| `hearingGrant.ts`             | Middleware that validates a hearing-officer access grant token for fair hearing routes.                         |
| `lowBandwidth.middleware.ts`  | Sets `req.lowBandwidth = true` based on the `X-Low-Bandwidth` header for lightweight responses.                 |
| `navigatorAccess.ts`          | Validates that a navigator has the CBO organization scope to access the requested case.                         |
| `pagination.ts`               | Parses and validates `page` and `limit` query params and attaches pagination metadata to `req`.                 |
| `piiAccessLogger.ts`          | Logs every access to a PII-bearing route to the `fti_access_logs` table (IRS 1075 § 4.5.2).                     |
| `piiRedaction.middleware.ts`  | Strips PII from outgoing error response bodies before they leave the server.                                    |
| `programAccess.ts`            | Validates that the requesting user's jurisdiction has the requested program enabled.                            |
| `requestLogger.ts`            | Structured HTTP request logger: method, path, status, duration, and request ID.                                 |
| `securityHeaders.ts`          | Sets OWASP-recommended security headers (CSP, HSTS, X-Frame-Options, etc.) on all responses.                    |
| `tenantMiddleware.ts`         | Resolves the tenant from the request host or header and attaches `req.tenant` for downstream use.               |
| `turnstile.ts`                | Validates Cloudflare Turnstile CAPTCHA tokens on public form submission routes.                                 |
| `twilioWebhook.ts`            | Validates Twilio webhook signatures on the SMS inbound route.                                                   |
| `upload.ts`                   | Multer configuration for single and multi-file upload endpoints.                                                |
| `uploadStorage.ts`            | Storage-engine configuration for Multer: routes to disk (temp) or object storage.                               |
| `validateBody.ts`             | Zod schema validation middleware factory: validates `req.body` against a schema and returns 422 on failure.     |
| `vitaSoD.ts`                  | Separation-of-duties middleware for VITA: blocks a preparer from reviewing their own return.                    |
| `xssSanitization.ts`          | Sanitizes string fields in `req.body` to strip XSS payloads before they reach the service layer.                |

---

## `jobs/`

Background job system: a Node.js scheduler that runs handlers at configurable intervals.

| File           | What it does                                                                                              |
| -------------- | --------------------------------------------------------------------------------------------------------- |
| `scheduler.ts` | Job scheduler: reads schedule configuration from the database and enqueues jobs on their cron expression. |
| `worker.ts`    | Job worker: dequeues jobs from the queue and dispatches them to the appropriate handler function.         |
| `index.ts`     | Starts the scheduler and worker when the server boots; exports the job registry.                          |

### `jobs/handlers/`

Individual job handler functions, each implementing one background task.

| File                                        | What it does                                                                                                     |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `acaReferralSweep.handler.ts`               | Sweeps cases for households in the ACA coverage gap and generates Marketplace referral notices.                  |
| `auditLogArchival.handler.ts`               | Archives audit log entries older than the retention window to cold storage.                                      |
| `blindIndexIntegrityCheck.handler.ts`       | Verifies that encrypted-field blind index entries are consistent with the current encryption keys.               |
| `certificationExpirySweep.handler.ts`       | Finds certifications expiring within the rolling window and triggers renewal docket entries and ex parte sweeps. |
| `exParteRenewalBatch.handler.ts`            | Runs the ex parte renewal batch for households that qualify for agency-initiated renewal without a new form.     |
| `fairnessAutoRun.handler.ts`                | Automatically runs fairness metric calculations on a schedule and stores results.                                |
| `fplDriftCheck.handler.ts`                  | Checks whether the stored FPL (Federal Poverty Level) tables have drifted from the published HHS values.         |
| `ftiLogArchival.handler.ts`                 | Archives FTI access log entries per the 7-year IRS retention requirement.                                        |
| `hearingComplianceDeadlineCheck.handler.ts` | Flags hearings approaching or exceeding state-mandated decision deadlines.                                       |
| `hsdsSyncJob.handler.ts`                    | Syncs the community resource directory from an HSDS-compliant external source.                                   |
| `incomeVerificationSweep.handler.ts`        | Sweeps cases for stale income verifications and re-queues them for SVES/SOLQI clearance.                         |
| `liheapCapDriftCheck.handler.ts`            | Checks LIHEAP benefit cap values for drift against published state program limits.                               |
| `mefQueueDrain.handler.ts`                  | Drains the IRS MeF e-file queue: retries failed submissions and updates return statuses.                         |
| `mlDriftCheck.handler.ts`                   | Detects statistical drift in ML model predictions vs. ground-truth outcomes and triggers alerts.                 |
| `policySourceHealthCheck.handler.ts`        | Checks that all registered policy source URLs are reachable and returns a health report.                         |
| `qcOutcomeLabeling.handler.ts`              | Labels QC case outcomes and writes them to the ML training feedback table.                                       |
| `sectionStalenessCheck.handler.ts`          | Checks policy manual sections for citations that may have been superseded by newer regulations.                  |
| `smiDriftCheck.handler.ts`                  | Monitors SMI (State Median Income) threshold tables for drift from HHS published values.                         |

---

## Capability-owned services

These services intentionally live beside the capability or platform boundary they
own rather than in a generic application bucket.

| Directory/file                                         | What it does                                                               |
| ------------------------------------------------------ | -------------------------------------------------------------------------- |
| `admin/admin.service.ts`                               | Admin user, analytics, e-file, and review orchestration.                   |
| `help/contextualHelp.service.ts`                       | Contextual help retrieval for page and field identifiers.                  |
| `platform-health/`                                     | Database, environment, integration, outage-SLA, and runtime health checks. |
| `../cases/intake/intakeCopilot.service.ts`             | Intake copilot session, extraction, and eligibility-preview behavior.      |
| `../community/gamification/badgeAwardSweep.service.ts` | Navigator badge-award safety sweep.                                        |
| `../engine/hybrid/digitalTwin.service.ts`              | Digital-twin eligibility and policy-simulation orchestration.              |
| `../engine/policy/configLookup.service.ts`             | SNAP FNS-per benchmark configuration lookup.                               |
| `../engine/policy/parameters/`                         | Versioned policy parameter source data used by focused seed tests.         |
| `../engine/validation/aive.service.ts`                 | AI validation and evidence evaluation.                                     |

---

## `infrastructure/`

Low-level infrastructure services: AI providers, caching, KMS, health checks, and platform utilities.

| File                                  | What it does                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `adminConfig.service.ts`              | Reads and writes platform-level admin configuration flags (stored in the database).                        |
| `aiProvider.service.ts`               | AI provider abstraction: selects between Gemini, fallback stubs, and future provider options.              |
| `apiKey.service.ts`                   | CRUD for API keys: generation (HMAC-SHA256), hashing, and revocation.                                      |
| `cache.service.ts`                    | In-memory LRU cache service for short-TTL data (jurisdiction config, policy params).                       |
| `dashboardConfig.service.ts`          | Loads and caches tenant-specific dashboard layout configuration.                                           |
| `databaseBackup.service.ts`           | Triggers and monitors point-in-time database backup jobs.                                                  |
| `database.ts`                         | Database connection pool factory: configures Drizzle with connection limits, SSL, and logging.             |
| `envConfig.service.ts`                | Validates and exposes required environment variables; throws on startup if any are missing.                |
| `geminiClass.service.ts`              | Class-based Gemini AI client with retry logic, quota tracking, and response caching.                       |
| `gemini.service.ts`                   | Functional Gemini AI wrapper: simpler helper functions for common AI task patterns (OCR, extraction, Q&A). |
| `healthCheck.service.ts`              | Aggregates health check results from DB, Redis, AI, and object storage for the `/health` endpoint.         |
| `kms.service.ts`                      | Key Management Service (KMS) abstraction: wraps encryption key rotation and field-level key derivation.    |
| `kpiTracking.service.ts`              | Records and queries platform KPI metrics for the supervisor and admin dashboards.                          |
| `metrics.service.ts`                  | Prometheus-style metrics collection: counters, histograms, and gauges for server performance.              |
| `platformDiagnostics.service.ts`      | Assembles a full platform diagnostics report for the admin command center.                                 |
| `promptUtils.ts`                      | Utility functions for constructing AI prompts: template rendering, context injection, truncation.          |
| `publicContent.service.ts`            | Serves public-facing content (notices, FAQs) without authentication.                                       |
| `redisCache.service.ts`               | Redis-backed distributed cache for session state, rate-limit counters, and longer-TTL data.                |
| `resilience.primitives.ts`            | Resilience primitives: circuit breaker, retry with exponential backoff, and bulkhead pattern.              |
| `stateConfig.repository.ts`           | Data-access layer for state-level configuration records.                                                   |
| `training.service.ts`                 | Manages training module content, completion records, and certificate generation.                           |
| `security/testBypassToken.ts`         | Generates and validates one-time test bypass tokens for authenticated e2e tests.                           |
| `security/virtualAuthenticator.ts`    | Virtual WebAuthn authenticator for integration testing without a physical security key.                    |
| `storage/researchPatterns.storage.ts` | Object-storage adapter for research pattern data exports.                                                  |

---

## `db/`

Database setup, seeding, and schema management.

### Setup files

| File                             | What it does                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `applyRlsPolicies.ts`            | Applies Row-Level Security (RLS) policies to all PII-bearing tables.                                         |
| `applyTriggers.ts`               | Creates PostgreSQL triggers for audit-log writes, `updated_at` auto-updates, and soft-delete enforcement.    |
| `create-indexes.sql`             | SQL script creating all performance and compliance indexes not defined in Drizzle migrations.                |
| `rls-policies.sql`               | Raw SQL defining all PostgreSQL RLS policies for multi-tenant row isolation.                                 |

### `db/seeds/`

Some historical seed files are now source-only indexes, not database writers.
Do not run historical rule seeds to update approved policy. Rule changes require
versioned drafts, authenticated review, and separate publication; schema changes
use the versioned database migration path.

| File                                        | What it does                                                                                     |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `seedZ3Axioms.ts`                           | Source-only index for base jurisdiction Z3 rule candidates.                                      |
| `seedAllAxioms.ts`                          | Source-only index for the Rules-as-Code registry and historical HIGH-gap candidates.             |
| `seedCaNyPaWaZ3Axioms.ts`                   | Z3 axioms for CA, NY, PA, and WA state-specific program rules.                                   |
| `seedTxFlOhIlZ3Axioms.ts`                   | Z3 axioms for TX, FL, OH, and IL.                                                                |
| `seedGaWaCoNjDeMaNcTnAzZ3Axioms.ts`         | Z3 axioms for GA, WA, CO, NJ, DE, MA, NC, TN, and AZ.                                            |
| `seedMnWiOrWvKyMoLaScAlArZ3Axioms.ts`       | Z3 axioms for MN, WI, OR, WV, KY, MO, LA, SC, AL, and AR.                                        |
| `seedMtIdWyNdSdVtNhMeAkHiRiZ3Axioms.ts`     | Z3 axioms for MT, ID, WY, ND, SD, VT, NH, ME, AK, HI, and RI.                                    |
| `seedMdPaZ3Axioms.ts`                       | Z3 axioms for MD and PA supplemental rules.                                                      |
| `seedNyZ3Axioms.ts`                         | Z3 axioms for NY supplemental rules.                                                             |
| `seedLiheapCcdfZ3Axioms.ts`                 | Z3 axioms for LIHEAP and CCDF.                                                                   |
| `seedVitaCertZ3Rules.ts`                    | Z3 rules for VITA volunteer certification eligibility.                                           |
| `seedFederalBenefitParams.ts`               | FY2026 federal benefit parameters: SNAP allotments, Medicaid FMAP, TANF block grant amounts.     |

Typed formal-rule authoring data is maintained under
`db/authority/sources/`; approved database publications, not source modules or
seed commands, are runtime authority.
| `seedFY2026FederalParams.ts`                | FY2026 federal parameter update bundle (FPL, SMI, SNAP income limits).                           |
| `seedFederalTaxBrackets.ts`                 | Federal income tax bracket tables used in EITC and net-income calculations.                      |
| `seedStateEitcRates.ts`                     | State EITC rate tables: refundability, percentage of federal credit, and qualifying criteria.    |
| `seedEitcCtcTables.ts`                      | EITC and CTC credit tables by filing status, number of children, and income range.               |
| `seedStateTaxBrackets.ts`                   | State income tax bracket tables for the VITA tax pipeline.                                       |
| `seedProgramParameters.ts`                  | Program parameter values (income limit multipliers, asset thresholds) for all programs.          |
| `seedProgramEnrollments.ts`                 | Demo enrollment records for household profiles used in QC and demo scenarios.                    |
| `seedQcPolicyParameters.ts`                 | QC-specific policy parameters (sampling rates, error thresholds by program).                     |
| `seedQcStateRiskCoefficients.ts`            | State-level QC risk coefficients used in the payment-error-rate prediction model.                |
| `seedSMIThresholds.ts`                      | State Median Income (SMI) tables for CCDF and LIHEAP income eligibility.                         |
| `seedSnapNoticeTemplates.ts`                | SNAP eligibility and denial notice templates in English.                                         |
| `seedSpanishNoticeTemplates.ts`             | SNAP and Medicaid notice templates in Spanish.                                                   |
| `seedPublicNoticeTemplates.ts`              | Public-facing notice templates for all programs.                                                 |
| `seedPhlFairHearingNoticeTemplates.ts`      | Philadelphia-specific fair hearing notice templates.                                             |
| `seedAcaTransferNoticeTemplate.ts`          | ACA Marketplace referral notice template.                                                        |
| `seedPolicyVariables.ts`                    | Named policy variables (constants referenced in rules).                                          |
| `seedCategoricalRules.ts`                   | Categorical eligibility rule configurations by state.                                            |
| `seedStateSnapOptions.ts`                   | Additional state SNAP option configurations.                                                     |
| `seedStateWaivers.ts`                       | ABAWD waiver records by state and county.                                                        |
| `seedHouseholdProfiles.ts`                  | Realistic household profile records used in demo and QC scenarios.                               |
| `seedLifecycleFamilies.ts`                  | Fictional lifecycle-family records tracing a household from initial application through renewal. |
| `seedCrossEnrollmentTriggers.ts`            | Cross-enrollment trigger configuration records.                                                  |
| `seedCrossEnrollmentOutcomes.ts`            | Cross-enrollment outcome records used in analytics and demo scenarios.                           |
| `seedAdminBurden.ts`                        | Administrative burden component records for PRA reporting.                                       |
| `seedAdaDemoData.ts`                        | ADA accessibility demo data: WCAG findings and remediation tasks.                                |
| `seedNavigatorBadgeDefinitions.ts`          | Badge definitions for the navigator gamification system.                                         |
| `seedNavigatorKpis.ts`                      | Navigator KPI metric definitions and baselines.                                                  |
| `seedOutreachContacts.ts`                   | Outreach contact records for community resource referral.                                        |
| `seedPhaWaitingList.ts`                     | Public housing authority waiting list records (Philadelphia).                                    |
| `seedPhiladelphiaPrograms.ts`               | Philadelphia-specific program records (city-funded programs, local waivers).                     |
| `seedMdPrograms.ts`                         | Maryland-specific program records.                                                               |
| `seedChipPrograms.ts`                       | CHIP program records and income limits.                                                          |
| `seedChipIncomeLimits.ts`                   | CHIP income limit tables by state and household size.                                            |
| `seedWicStateIncomeLimits.ts`               | WIC income limit tables by state and household size.                                             |
| `seedLiheapBenefitCaps.ts`                  | LIHEAP benefit cap amounts by state and fuel type.                                               |
| `seedSection8IncomeSchedule.ts`             | Section 8 income and rent schedule tables by area median income percentage.                      |
| `seedSebtProgramLimits.ts`                  | Summer EBT program limits and benefit amounts.                                                   |
| `seedMissingBenefitPrograms.ts`             | Fills in any benefit program records missing from the canonical program table.                   |
| `seedProgramAgencyMappings.ts`              | Maps each program code to the administering agency and regulatory citation.                      |
| `seedTerritoryJurisdictions.ts`             | Jurisdiction records for US territories (Puerto Rico, Guam, USVI, American Samoa).               |
| `seedTier2Jurisdictions.ts`                 | Tier-2 jurisdiction records for counties, cities, and tribal nations.                            |
| `seedGaWaCoNjDeMaNcTnAzTanfIncomeLimits.ts` | TANF income limit tables for GA, WA, CO, NJ, DE, MA, NC, TN, and AZ.                             |
| `seedStateTanfBenefitAmounts.ts`            | State TANF maximum benefit amounts by family size.                                               |
| `seedMarylandTenantParams.ts`               | Maryland-specific tenant parameter overrides.                                                    |
| `seedTxFlOhIlStateConfigs.ts`               | State configuration records for TX, FL, OH, and IL.                                              |
| `seedBarReviews.ts`                         | Benefit Accuracy Review (BAR) demo records.                                                      |
| `seedHearingProgramConfig.ts`               | Hearing program configuration defaults by program.                                               |
| `seedPhlHearingProgramConfig.ts`            | Philadelphia-specific hearing program configuration.                                             |
| `seedCorrectiveActionPlans.ts`              | Demo CAP records for the QC workspace.                                                           |
| `seedDeskAidErrorTrends.ts`                 | Desk aid error trend data for the supervisor cockpit.                                            |
| `seedComplianceDemoData.ts`                 | Compliance demo records: compliance events, rule violations, and remediation tasks.              |
| `seedLapseRiskDemo.ts`                      | Demo lapse-risk scores for the predictive analytics dashboard.                                   |
| `seedPredictionHistory.ts`                  | Historical ML prediction records for model performance evaluation.                               |
| `seedModelVersionsMonitoring.ts`            | Model version metadata and drift-monitoring baselines.                                           |
| `seedCaseNotes.ts`                          | Demo case notes for the QC and eligibility worker demo scenarios.                                |
| `seedOpsSettings.ts`                        | Platform operations settings records (maintenance mode, feature flags, contact info).            |
| `seedDocumentRequirementTemplates.ts`       | Document requirement templates: which documents are required per program and household type.     |
| `seedTraining.ts`                           | Training module and course records for the training library.                                     |
| `seedLanguageCodes.ts`                      | Supported language codes and display names for the language selector.                            |
| `seedLegislatureSessionWindows.ts`          | Legislative session window records for tracking state law changes.                               |
| `backfillVitaPreparerId.ts`                 | One-time backfill: adds `preparerId` to VITA return records that pre-date the column.            |
| `activateNycJurisdiction.ts`                | One-time activation: sets NYC as a live jurisdiction (separate from NY state).                   |
| `seedMdPaZ3Axioms.ts`                       | _(Also listed under Z3 seeds)_ — MD and PA axiom seed.                                           |
| `plainLanguageDictionary.seed.ts`           | Plain-language dictionary: plain-English replacements for common government jargon.              |
| `plainLanguagePolicyCatalog.seed.ts`        | Catalog of policy passages that have been rewritten in plain language.                           |
| `snapPolicyRegistry.ts`                     | Registry of SNAP policy parameters and their CFR citations, used by the policy manual.           |
| `spanishNoticeTemplateText.ts`              | Raw Spanish notice template text imported by the Spanish notice seed.                            |
| `seedEducationCreditConfig.ts`              | Education credit configuration for the EITC due-diligence pipeline.                              |
| `seedUtils.ts`                              | Utility functions shared by all seed scripts (upsert helpers, batch insert, conflict handling).  |

---

## `config/`

Static configuration constants loaded at server startup.

| File                       | What it does                                                                                          |
| -------------------------- | ----------------------------------------------------------------------------------------------------- |
| `eitcLimits.ts`            | EITC income and credit limit tables by filing year and number of qualifying children.                 |
| `federalBenefitTables.ts`  | Master federal benefit tables: SNAP allotments, TANF block grant amounts, and WIC food package costs. |
| `ftiConsentPolicy.ts`      | FTI data-use consent policy strings and version identifiers required by IRS Publication 1075.         |
| `jurisdictionContacts.ts`  | Contact information (phone, address, website) for each active JAWN jurisdiction.                      |
| `riskProfiles.ts`          | Risk-scoring profile constants: fraud risk weights, error-rate baselines, and lapse-risk thresholds.  |
| `sessionCookieConfig.ts`   | Express session cookie configuration: `sameSite`, `secure`, `httpOnly`, and `maxAge` values.          |
| `smiThresholds.ts`         | State Median Income (SMI) threshold constants for CCDF and LIHEAP eligibility.                        |
| `snapFallbackConstants.ts` | SNAP fallback constants used when live parameter lookup fails: FPL percentages and allotment values.  |
| `stateEitcTables.ts`       | State EITC rate tables embedded as static constants (mirrored from the DB seed for fast lookup).      |
| `timeouts.ts`              | HTTP request timeout values by route category (AI routes: 60 s, uploads: 120 s, default: 30 s).       |

---

## `repositories/`

Data-access repositories shared across multiple domains.

| File                            | What it does                                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------------------------- |
| `cases.repository.ts`           | Repository for the `cases` table: typed read/write operations used by case-management services. |
| `cases.repository.test.ts`      | Unit tests for the cases repository (mocked DB).                                                |
| `households.repository.ts`      | Repository for the `households` and `household_members` tables.                                 |
| `households.repository.test.ts` | Unit tests for the households repository.                                                       |
| `fnsReporting.repository.ts`    | Repository for FNS reporting tables: FNS-810, FNS-811, and APT record storage.                  |
| `policy.repository.ts`          | Repository for policy parameter and policy-source tables used by the rule engine.               |

---

## `shared/`

Shared utilities, domain events, and the base repository pattern.

| File                                       | What it does                                                                                          |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `compliance/audit/auditLog.service.ts`     | Canonical audit-log writer for the `audit_logs` table.                                                |
| `compliance/audit/auditLogs.repository.ts` | Data-access layer for the canonical audit capability.                                                 |
| `base.repository.ts`                       | Abstract base repository class: common find-by-id, list, upsert, and soft-delete methods.             |
| `base.repository.test.ts`                  | Unit tests for the base repository.                                                                   |
| `dbConnectivityError.ts`                   | Typed error class thrown when a service cannot reach the database, enabling structured 503 responses. |
| `logger.service.ts`                        | Structured JSON logger (pino-based): log level by environment, request context, and PII redaction.    |
| `events/DomainEventBus.ts`                 | In-process domain event bus: publish/subscribe for loose coupling between domain services.            |
| `events/DomainEvents.ts`                   | Typed domain event definitions: `CaseDetermined`, `DocumentVerified`, `HouseholdChanged`, etc.        |

---

## `utils/`

General-purpose utility functions used across the server.

| File | What it does |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `apiResponse.ts` | Standardized API response builders: `success(data)`, `error(message, code)`, `paginated(data, meta)`. |
| `apiStandardization.ts` | Enforces consistent request/response envelope shapes across all route handlers. |
| `appUrl.ts` | Resolves the public application URL from `REPLIT_DEV_DOMAIN` or the production host. |
| `castTo.ts` | Type-safe cast helpers for coercing unknown values to typed domain objects. |
| `errorHelpers.ts` | Utility functions for normalizing error objects and extracting safe error messages. |
| `headerStr.ts` | Parses a single-value header string from Express `req.headers` (handles string | string[] union). |
| `piiMasking.ts` | Functions for masking PII fields (SSN → `***-**-1234`, DOB → `****-**-DD`) in log output. |
| `pooledAllSettled.ts` | Concurrency-limited `Promise.allSettled` that processes an array of tasks in batches. |
| `safeErrorMessage.ts` | Extracts a safe, non-PII-bearing error message from any thrown value. |
| `secureExcelParser.ts` | Parses XLSX files with formula-injection prevention and size limits. |
| `secureId.ts` | Generates cryptographically random IDs for API keys, session tokens, and case numbers. |
| `programs/vita/tax/taxCalculations2025.ts` | 2025 federal and state tax calculation functions (bracket lookup, EITC credit math, CTC phaseout). |
| `typeUtils.ts` | TypeScript utility types and type-narrowing guards used across the server. |
| `programs/vita/privacy/vitaSsnHash.ts` | Generates a deterministic HMAC hash of a taxpayer's SSN for VITA duplicate-detection without storing plaintext SSNs. |

---

## `types/`

TypeScript type declarations for the server environment.

| File                    | What it does                                                                                                              |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `express.d.ts`          | Augments the Express `Request` interface: adds `req.user`, `req.tenant`, `req.ctx`, `req.locale`, and `req.lowBandwidth`. |
| `modules.d.ts`          | Module declaration stubs for packages that lack TypeScript types (e.g., `text-readability`).                              |
| `pdf-parse.d.ts`        | Type declarations for the `pdf-parse` package.                                                                            |
| `text-readability.d.ts` | Type declarations for the `text-readability` readability-scoring package.                                                 |
