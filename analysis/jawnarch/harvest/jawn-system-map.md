<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN system map (jawnarch b75fbe6cf, main, read 2026-11-04)

Every path below is relative to `/home/user/jawnarch`. Counts come from `git ls-files`, `wc -l`, `git grep` and `git log`. They count .ts/.tsx/.js/.mjs/.cjs/.py/.sql lines only.

### 1. Repository facts

- 2,458 commits across all refs. 2,435 are on main.
- 15 remote branches plus main.
- First commit 2026-01-21, last 2026-10-27 (on the circleci branch).
- Commits by month: 186 in 2026-01, then none from 2026-02 to 2026-06, then 896 in 07, 305 in 08, 909 in 09 and 139 in 10. The 5-month gap suggests that history before July 2026 was squashed or imported (inferred).
- `pnpm-workspace.yaml` lists 6 artifacts plus `lib/*`, `lib/integrations/*` and `scripts`. `jawn-architecture-review` and `jawn-canvas` are not workspace members (`pnpm-workspace.yaml:1-9`).
- Top-level docs: `AGENTS.md` (5 lines, points to `replit.md`), `README.md` (100), `replit.md` (253), `threat_model.md` (167).
- Owner rules in the code base:
  - JAWN is not deployed on Replit (`replit.md:39`).
  - `jawn_iee` plus `jawn_portal` is one product with one database (`replit.md:47-52`).
  - The first release is iee+portal and jawn_qc (`replit.md:137-145`).
  - The capability catalog is the build floor (`replit.md:87`, `replit.md:117`).
- The 389-capability claim in `replit.md:87` does not match the file. `governance/jawn-capability-catalog.json` holds 388 entries across 41 groups and sections A to U. Their statuses: 328 `partial_runtime`, 31 `unassessed`, 27 `declared_only`, 2 `historical_only`.
  - The catalog has 477 evidence paths. 2 of them are missing on disk.
  - 31 entries have no evidence path at all.

### 2. Product and library inventory

| Package (product id)                                    | Files | Code lines | Test files | Tables                                      | Stack                                                        | Role in `governance/jawn-product-topology.json` |
| ------------------------------------------------------- | ----- | ---------- | ---------- | ------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------- |
| `artifacts/jawn-iee` (`jawn_iee`)                       | 1,984 | 666,419    | 132        | 516 created in `migrations/`; 108 `pgTable` | Express 4, Drizzle, pg, Z3, Zen, xstate, CASL                | flagship backend, master database               |
| `artifacts/jawn-benefits-portal` (`jawn_portal`)        | 1,298 | 513,360    | 45         | 0 (uses the IEE API)                        | React 19, Vite, Tailwind, shadcn/ui, CASL, Playwright        | flagship browser client                         |
| `artifacts/jawn-quality-control` (`jawn_qc`)            | 286   | 83,307     | 79         | 14 (`migrations/0000` to `0015`)            | Express, Drizzle, Z3, React console, Vitest                  | standalone candidate                            |
| `artifacts/jawn-vita-efile-diy` (`jawn_vita_efile_diy`) | 211   | 37,398     | 42         | 35 (schema `jawn_vita_efile_diy`)           | Express, Drizzle, WebAuthn, pdf-lib, GCS                     | standalone candidate                            |
| `artifacts/jawn-architecture-review`                    | 93    | 10,819     | 5          | 13                                          | Vite UI + Node catalog API, WebAuthn                         | internal review tool                            |
| `artifacts/jawn-policy-reference`                       | 92    | 10,567     | 4          | 14                                          | FastAPI 0.141.1 + psycopg2, Vite UI                          | internal reference tool                         |
| `artifacts/jawn-canvas`                                 | 90    | 8,401      | 5          | boundary only                               | Vite component gallery, WebAuthn                             | design tool                                     |
| `artifacts/jawn-benefits-mobile` (`jawn_mobile`)        | 58    | 6,007      | 5          | 0                                           | Expo / React Native, Jest                                    | channel                                         |
| `lib/domain-contracts`                                  | 28    | 2,802      | 9          | none                                        | TypeScript contracts                                         | shared                                          |
| `lib/api-client-react`                                  | 6     | 517        | 0          | none                                        | Orval client                                                 | shared                                          |
| `lib/api-spec`                                          | 5     | 267        | 0          | none                                        | OpenAPI with only `/health` (`lib/api-spec/openapi.yaml:14`) | shared                                          |
| `lib/document-security`                                 | 10    | 200        | 1          | none                                        | upload capability, digest, filename checks                   | used by VITA                                    |
| `lib/api-zod`                                           | 6     | 38         | 0          | none                                        | generated zod                                                | shared                                          |
| `lib/db`                                                | 4     | 36         | 0          | none                                        | empty template (`lib/db/source/schema/index.ts`)             | unused                                          |

Files outside the products:

- `research/` (324 files, 74,329 lines): source digests on CFR, FNS, IRS, Direct File, conformal prediction and rules as code (`research/sources/`).
- `.agents/memory/` (164 notes).
- `governance/` (67 static JSON and MD files).
- `operations/` (19 database inventories).
- `scripts/` (41 files of CI boundary checks, plus `scripts/workbook/extract_workbook.py`).
- `tests/integration/` (2 files: `taxCreditZ3Chain.test.ts`, `capOverdueSweep.test.ts`).

#### 2.1 jawn_iee (flagship backend)

- Purpose: the system of record for applications, cases, determinations, notices and audit (`artifacts/jawn-iee/README.md:1-12`).
- Users: applicants, caseworkers, supervisors, administrators, navigators, partners, hearing officers, QC reviewers, VITA staff and taxpayers. The route groups in `source/api/routes/groups/` show these roles.
- Entry points:
  - `source/api/developmentEntrypoint.ts` (dev) and `dist/index.mjs` (start), per `package.json` scripts.
  - Route groups in `source/api/routes/groups/{adminRoutes,caseworkRoutes,eligibilityRoutes,complianceRoutes,analyticsRoutes,taxRoutes,unauthenticatedRoutes}.ts`.
  - Database work goes through `source/api/db/lifecycle/cli.ts`.
- Size by domain:

  | Domain          | Files |
  | --------------- | ----- |
  | api             | 763   |
  | engine          | 489   |
  | programs        | 107   |
  | cases           | 92    |
  | integrations    | 89    |
  | quality-control | 77    |
  | shared          | 73    |
  | jurisdictions   | 66    |
  | compliance      | 63    |
  | documents       | 45    |
  | communications  | 35    |
  | users           | 29    |

- Data model: 516 tables from `migrations/0000_jawn_iee_baseline.sql` through `0036_*`. The table families:
  - Cases and households: `cases`, `households`, `household_members`, `case_events`, `case_state_transitions`, `case_notes`, `case_delegations`.
  - Eligibility: `eligibility_calculations`, `eligibility_determinations`, `solver_runs`, `engine_runs`, `case_assertions`, `violation_traces`, `explanation_clauses`.
  - Policy: `program_parameters`, `policy_sources`, `policy_citations`, `policy_documents`, `document_chunks` (pgvector), `formal_rules`, `rac_rules`, `rac_rule_drafts`, `rac_rule_reviews`, `zen_decision_tables`, `ontology_*`, `manual_sections`.
  - QC: `qc_reviews`, `qc_error_elements`, `qc_error_patterns`, `qc_gateway_submissions`, `review_samples`, `per_*` (12 tables), `meqc_reviews`, `perm_sample_cases`, `corrective_action_plans`, `cap_action_items`, `improper_payment_rates`.
  - Notices: `notice_templates`, `generated_notices`, `notice_logs`, `adverse_action_notices`, `work_notice_templates`.
  - Hearings: `fair_hearing_requests`, `hearing_dockets`, `hearing_decisions`.
  - Tax: `federal_tax_returns`, `maryland_tax_returns`, `mef_submission_queue`, `efile_acknowledgments`, `vita_*` (14 tables), `taxpayer_signature_consents`.
  - Call center: `call_queues`, `call_logs`, `ivr_menus`, `call_scripts`.
  - Privacy: `gdpr_*`, `hipaa_*`, `fti_access_logs`, `encryption_keys`, `legal_holds`.
  - Identity: `users`, `sessions`, `webauthn_credentials`, `api_keys`, `jawn_iee_user_assignments`, `jawn_qc_assignments`.
- Outside services, from the `package.json` dependencies and the files that import them:
  - LLMs: Gemini (`@google/genai`) and OpenAI-compatible APIs, through `source/api/infrastructure/aiProvider.service.ts:1-21`.
  - Messaging: Twilio voice and SMS (`source/communications/channels/twilioVoiceAdapter.service.ts`), nodemailer, web-push (`source/communications/notifications/webPush.service.ts`).
  - Redis (ioredis, rate-limit-redis) and Tesseract OCR.
  - Cloud key stores: AWS, Azure and GCP KMS, all optional.
  - Federal data:
    - FDSH (`source/integrations/federal/fdshAdapter.service.ts`).
    - IEVS (`ievsCrossMatch.adapter.ts`), SSA DMF (`ssaDmf.service.ts`).
    - VA Lighthouse (`vaLighthouse.service.ts`), CMS Blue Button (`cmsBlueButton.service.ts`), FHIR (`fhir.service.ts`).
  - State and partner systems:
    - 21 adapter files for 20 state eligibility systems (`source/integrations/state/stateLegacySystem/adapters/`).
    - 7 SWICA wage adapters with 7 stubs (`source/integrations/state/swica/`).
    - 4 EBT processor adapters (Conduent, FIS, NTT Data, Propel) in `source/integrations/ebt/ebtProcessor/adapters/`.
    - 18 ACA state-based-marketplace adapters (`source/programs/aca/sbm/`).
    - Docassemble (`source/integrations/docassemble/`), Google Maps, USDA retailer locator (`source/programs/rmp/usdaRetailerLocator.service.ts`).
  - Source scrapers: eCFR, IRS and state legislatures (`source/engine/policy/dataScrapers/`).
- How complete it is:
  - 38 TODO/FIXME markers. 1,147 matches for "stub" or "not implemented".
  - 19 files are headed "STATUS: STUB". One example: `source/integrations/state/stateLegacySystem/adapters/texasTIERS.adapter.ts:8` returns stub data in dev and fails closed in production.
  - 132 test files, plus 22 focused `test:*` scripts in `package.json`. None were run here because no `node_modules` is installed.
- Ties to other products:
  - It serves `jawn_portal` and `jawn_mobile`.
  - It provides the `jawn-iee.case-read.1.0.0` contract to jawn_qc.
  - The VITA contract is only a candidate (`governance/jawn-product-topology.json`, `contracts`).
  - The domain-contracts library is shared: `lib/domain-contracts/source/caseDataContract.ts`.

#### 2.2 jawn_portal (flagship browser client)

- 540 page files under `source/pages/`, grouped by role:

  | Area                      | Pages  |
  | ------------------------- | ------ |
  | admin                     | 157    |
  | public                    | 99     |
  | training                  | 56     |
  | eligibility-worker        | 32     |
  | applicant                 | 19     |
  | supervisor                | 17     |
  | vita                      | 13     |
  | callcenter                | 11     |
  | householdProfiler         | 10     |
  | scenario                  | 10     |
  | quality-control           | 9      |
  | policy                    | 8      |
  | analytics                 | 8      |
  | taxpayer                  | 6      |
  | community-navigator       | 5      |
  | interpreter               | 5      |
  | partner                   | 5      |
  | hearing-officer, alj, mco | 2 each |

- Shared UI: 65 shadcn components in `source/components/ui/`.
- Tools: `source/tools/snapIntelligence/` (55 files).
- Large files:
  - `shared/config/allPageCatalog.ts` (8,598 lines).
  - `shared/citations/citationResolver.ts` (6,531).
  - `shared/qcRegressionTrees.ts` (5,260).
- Duplication: these 3 files and others under `shared/` also sit under `artifacts/jawn-iee/source/shared/` at the same line counts. They are probably copies (I did not run a byte compare).
- Database: none. `README.md:1-10` says the old `migrations/` folder is kept only as history.
- Tests: 45 test files. The `test:a11y`, `test:partner-security` and `check:route-guards` scripts exist.

#### 2.3 jawn_mobile

- Expo Router screens:
  - Applicant (`app/(applicant)/`): index, notifications, profile, upload.
  - Auth (`app/(auth)/`): login, mfa.
  - Staff (`app/(staff)/`): cases list, case detail, documents.
- Hooks: biometric lock (`source/hooks/useBiometricLock.ts`), offline (`useOffline.ts`), push (`usePushNotifications.ts`).
- Components include an EBT balance widget (`source/components/EBTBalanceWidget.tsx`).
- Server: `server/authorization.ts` takes its permissions from IEE (`README.md` "Authority boundary").
- Tests: 5 Jest files in `__tests__/`.

#### 2.4 jawn_qc (standalone QC)

- Purpose: payment-error checks for 12 programs: SNAP, Medicaid, TANF, LIHEAP, WIC, SSI, CCDF, Section 8, EITC, VITA, PHL and SEBT (`artifacts/jawn-quality-control/README.md:1-10`).
- Database: its own, read from `JAWN_QC_DB_*` fields with no fallback.
- Entry points: `server.ts`, `server/api.ts`, and the routers in `source/routes/`:
  - `qc.routes.ts`: `/submit`, `/intake`, `/results/:submissionId`, `/accuracy-report`, `/regression-trees`, `/snap-error-rates`.
  - `predict.routes.ts`: `/churn`, `/proactive`, `/forecast`, `/drift`, `/fairness`.
  - `cap.routes.ts`: `/metrics`, `/check/auto-flag`.
  - `reports.routes.ts`: `/fns810`, `/fns811`.
  - `crossCheck.routes.ts`: `/cross-check`.
  - `admin.routes.ts`: model configurations, approvals, activations, rollbacks; CMS connections; API keys; audit log; SNAP policy review.
  - `rulesAsCode.routes.ts`: catalog, drafts, reviews.
- 58 route handlers in total.
- UI: 21 pages in `source/pages/`, for example `CrossCheckPage.tsx`, `CorrectiveActionPlansPage.tsx`, `StatutoryReportsPage.tsx`, `ModelGovernancePage.tsx`.
- Tables: `qc_case_batches`, `qc_batch_records`, `qc_results`, `qc_submission_audit_log`, `qc_cms_connections`, `qc_tenant_api_keys`, `qc_policy_control_thresholds`, plus `jawn_qc.{audit_event, migration_history, migration_reconciliation, qc_model_approval_events, qc_model_config_revisions, qc_model_lifecycle_events, qc_policy_sources}`.
- Case intake adapters: CSV batch, generic REST, and the JAWN-native contract (`source/adapters/`; `source/integrations/jawnApiCaseContract.ts`).
- ML: 45 files in `source/ml/`.
  - The SNAP model walks per-state CART trees. Next it applies LAM deltas and Bayesian weight updates. Last, Z3 checks the result (`source/ml/snapErrorPrediction.service.ts:1-22`).
  - That file names "Giannella et al., FNS SNAP QC public-use micro-data FY2017 to 2023" as its source (`:15`). I did not verify this citation.
- Tests: 51 unit files, 14 integration files, 1 browser file.

#### 2.5 jawn_vita_efile_diy (tax)

- Purpose: VITA tax preparation and e-file (`README.md:1-40`).
- Entry points: `server/index.ts` and `server/app.ts`. Routes live in `server/filing/`, `server/intake/`, `server/identity/`, `server/compliance/`, `server/tax/` and `server/integrations/`, for 83 handlers.
- Tax engine:
  - Federal Form 1040: `server/tax/form1040Generator.ts`, `form1040XmlGenerator.ts`.
  - Maryland Form 502: `form502Generator.ts`, `form502XmlGenerator.ts`.
  - Tax-year config: `server/tax/authority/programs/federal/income-tax/tax-year-config.ts`.
  - Parameters as YAML: `server/tax/authority/parameters/tax_{ctc,eitc,pa40}.yaml`.
  - State EITC/CTC rules for CA, DC, IN, MD, MI, NM, PA and VA (`server/tax/authority/programs/state/`).
- Filing:
  - Consent and signature: `server/filing/consentSignature.service.ts`.
  - Access check per return: `server/filing/returnAccess.ts`.
  - Separation of duties: `server/compliance/sod.ts`.
  - MeF client: `server/filing/mefTransmission.service.ts`. It throws "not configured" when no endpoint is set (`:5`, `:54`).
- Post-filing: `server/compliance/postFiling.routes.ts`.
- Audit: `server/compliance/audit.ts` keeps a hash chain (`chainValid`).
- Tables: 35. Examples are `federal_tax_returns`, `efile_transmissions`, `consent_records`, `signature_records`, `ero_attestations`, `fti_access_logs`, `vita_sites`, `volunteer_certifications` and `post_filing_cases`.
- UI: 26 pages in `source/pages/`, including `VitaIntake`, `ConsentSignature`, `EFileDashboard`, `EitcInteractiveAtlas`, `VitaChat` and `VitaSiteAdmin/*`.
- Tie to IEE: `server/contracts/ieeReferral.v1.json` and `server/integrations/ieeBenefitScreeningReferral.*`.
- TODO markers: 8.

#### 2.6 Internal tools

- jawn_policy_reference:
  - FastAPI service at `artifacts/jawn-policy-reference/service/main.py:30`.
  - Endpoints:
    - `/params/{program}/{jurisdiction}/{year}`, `/params/coverage`.
    - `/authority/drafts`, `/authority/publications/{revision_id}/publish`.
    - Role endpoints under `/authority/*`.
  - Fixture: `service/fixtures/approved_snap_fy2026.sql`.
  - 4 Python test files.
- jawn_architecture_review: software catalog and evidence review. Main files are `server/catalog.ts`, `server/review-catalog.ts` and `server/assurance.ts`. It adds WebAuthn sign-in (`server/webauthn.ts`).
- jawn_canvas: component gallery for design. Main files are `source/Gallery.tsx`, `source/PreviewRenderer.tsx` and `mockupPreviewPlugin.ts`. It holds 1 mockup (`source/components/mockups/brand-color-type/ColorTypographyAlt.tsx`).

### 3. Capabilities by area (main)

#### Eligibility rules and Z3

- Z3 layer: `artifacts/jawn-iee/source/engine/z3/z3Solver.service.ts`. Its header (`:1-37`) says it encodes rules and case facts as SMT, then maps the solver result: SAT means eligible, UNSAT means ineligible with violation traces, UNKNOWN means needs review.
- The header (`:36`) names a legacy `./z3Solver.ts`. That file is not on main.
- Per-jurisdiction axioms:
  - 46 rule files in `engine/z3/jurisdictionRules/` (index at `INDEX.md`).
  - 49 seed files in `source/api/db/authority/sources/axiomData/`.
  - `seedZ3FormalRules.ts` (4,362 lines).
- Program rule modules: `engine/z3/{chipRules,wicRules,nslpRules,section8Rules,summerEbtRules,lifelineRules}.ts`.
- Rules engines:
  - 54 per-jurisdiction engines in `engine/policy/adapters/jurisdictions/*.rulesEngine.ts`.
  - 122 generated files in `engine/policy/governedRules/`. Their names repeat jurisdiction lists, for example `ga-wa-co-nj-de-ma-nc-tn-az-az-chip.rules.ts`, which signals a generator artifact.
  - State ontologies as JSON in `engine/policy/ontologies/ontology/data/state-rules/`.
- Hybrid layer:
  - `engine/hybrid/hybridGateway/` (`index.ts` is 4,766 lines), `neuroSymbolicEngine/`, `eligibilityEngine/facade.ts`.
  - Glass-box enforcement: `glassBoxEnforcer.service.ts`.
  - Explanations: `violationTrace.service.ts`.
- Zen decision tables: `engine/policy/zenEngine.service.ts`, `zenRuleEngine/zenSnapRule.service.ts`. `zenZ3Comparison.service.ts` checks Zen results against Z3.
- jawn_qc uses Z3 only for a yes/no answer on a prediction (`artifacts/jawn-quality-control/source/kernel/QcPolicyControlZ3.ts:1-17`). It reads approved RaC rules from IEE (`source/integrations/jawnApiRacZ3Contract.ts`).
- Benefit math and microsimulation: `engine/z3/benefitCalculation/jawnBenefitCalculationEngine.service.ts`, `engine/z3/amiMicrosimulation.service.ts`. Simulation pages: `engine/hybrid/digitalTwin.service.ts` and portal `pages/scenario/`.

#### Rules as code and policy authority

- Routes: `routes/rulesAsCode.routes.ts`, `racZ3Contract.routes.ts`, `rulesAsCodeCanonical.validation.ts`.
- Contracts: `lib/domain-contracts/source/{rulesAsCode,racZ3Contract}.ts`.
- Publish command: `db:rules-as-code:publish`.
- Coverage check: `racCoverageReport.ts`.
- Policy sources, parameters and manuals:
  - `engine/policy/{programParameter,policySearch,policyManualCitations,regulationReference,policyAsOf}.service.ts`.
  - Embeddings: `embeddings.ts` (pgvector `document_chunks`).
  - Monitoring of primary sources: `dataScrapers/primarySourceMonitor.service.ts`.
- Rule extraction with an LLM: `engine/z3/ruleExtraction.service.ts`.

#### Policy chat and LLM help

- Chat: `routes/chat.routes.ts`. It runs a Gemini call (`:43-44`, `:301`) over `formalRulesService.searchPolicyChatRules` (`:257`).
- Policy assistant: `engine/z3/policyAssistant.service.ts`, `policyManualQuery.service.ts`.
- Intake copilot: `routes/intakeCopilot.routes.ts`.
- Desk aids: `documents/output/deskAid.service.ts`.
- Proof explainer: `compliance/notices/proofExplainer.service.ts`.
- VITA side: `VitaChat.tsx` and `VitaCounselorAssistant.tsx`, in both the portal and the VITA app.
- AI evaluation: the `aive_*` tables and `routes/aive.routes.ts`.

#### Document intake and extraction

- Uploads: `routes/documents/` (19 files: upload, intelligent upload, evidence, preview, review).
- Classification: `documents/classification/` (classification, state machine, type training).
- Vision: `engine/neural/documentVision/`. It uses Gemini 2.5 Flash (`index.ts:1-25`).
- Tax documents: `engine/neural/taxDocumentExtraction.service.ts`.
- Mailroom: `documents/mailroom/{mailroom.service,pdfSplitter}.ts`.
- Verification:
  - `documents/verification/{documentVerdictEngine,documentCompleteness,documentProofValidation}.service.ts`.
  - Retention: `documents/retention/documentRetentionScheduler.ts`.
  - Upload checks: `lib/document-security`.
- VITA: `server/intake/taxpayerDocuments.service.ts`, `server/tax/taxDocumentExtraction.ts`.

#### Notices and letters

- Generation with pdf-lib: `communications/notices/noticeGeneration.service.ts`.
- Delivery: `noticeDeliveryAuthorization.ts`, `printDispatch.service.ts`.
- Language access: `lepTagline.service.ts`.
- Notice types:
  - Renewal: `renewalReminder.service.ts`.
  - Work requirement: `workRequirementNotices.service.ts`, `abawdTerminationSweep.service.ts`.
  - ACA referral: `acaReferralNotices.service.ts`.
- Notice vault: `compliance/notices/noticeVault.service.ts`.
- Plain language:
  - `compliance/notices/plainLanguageCompliance.service.ts`, `plain_language_*` tables (8).
  - VITA readability: `server/tax/readingLevelService.ts`.
- Templates: `notice_templates`, plus Spanish seed text in `api/db/seeds/spanishNoticeTemplateText.ts`.

#### QC and payment accuracy (IEE side)

- Error prediction: `quality-control/prediction/` (55 files). There is one service per program (`{snap,medicaid,tanf,liheap,wic,ssi,ccdf,section8,sebt,eitc,vita,phlCity}ErrorPrediction.service.ts`).
- Model support: drift (`driftDetection`), fairness (`fairnessAnalysis`), forecasting, churn, model promotion gates (`modelPromotion.gates.ts`) and model identity registry.
- Review, CAP and HITL: `quality-control/review/qcStatisticalReport.service.ts`, `quality-control/cap/*`, `quality-control/hitl/unifiedRiskEngine.service.ts`.
- Reports:
  - FNS-310 elements and FNS-380 XML: `documents/extraction/{fns310Elements.service,fns380XmlService}.ts`.
  - CAPER/APT: `caperAptReporting.service.ts`.
  - QC case review: `documents/output/{qcCaseReview,qcCalcSheetPdf,crossProgramQC}.service.ts`.
- PQA: `documents/pqa/` (auditor, analytics, EBT dormancy, AORD freeze).
- Routes: `qcReview`, `qcCap`, `qcRiskGate`, `qcSnapErrorRates`, `qcStatisticalReport`, `qcSupervisor`, `qcRegressionTrees`, `localQcGateway`, `fnsErrorReports`, `fns310Elements`, `crossProgramQC`, `pqa`, `swicaAudit`.
- Portal pages: `pages/quality-control/` (9) and `pages/supervisor/{CaseAccuracySampling,AccuracyReports,BenefitsAccuracyReview,SwicaCrossmatchAudit}.tsx`.

#### Fraud and integrity

- EBT theft claims: `cases/determinations/ebtTheftClaim.service.ts` (portal `pages/applicant/EbtTheftClaim.tsx`).
- Overpayment claims: `claimEstablishment.service.ts` and the `overpayment_claims` table.
- Cross-matches:
  - SWICA: `integrations/state/swica/` (7 adapters, 7 stubs).
  - IEVS: `integrations/federal/ievsCrossMatch.adapter.ts`, `engine/hybrid/eligibilityEngine/ievsConsistency.ts`.
  - SSA DMF: `integrations/federal/ssaDmf.service.ts`.
  - SVES/SOLQ-I: `cases/determinations/svesSOLQIClearance.service.ts`.
  - NCOA address check: `communications/channels/ncoaVerification.service.ts`.
- Duplicate-participation (NAC) text appears only in config and seed files (`api/db/authority/sources/axiomData/ne.rules.ts`). No NAC adapter was found.

#### ML models and governance

- ML is TypeScript only. There is no Python ML in jawnarch: the only Python is policy-reference (7 files) plus 2 scripts.
- Models: CART-tree QC predictors, churn, forecasting and a lapse-risk route (`routes/lapseRisk.routes.ts`).
- Conformal prediction: `cases/determinations/conformalPrediction.service.ts` (tests: `conformalPrediction.*.test.ts`).
- Automated no-touch processing: `rpaNoTouch.service.ts`.
- Model cards: `routes/mlPipeline.modelCards.ts`.
- Monitoring: `routes/aiMonitoring.routes.ts`, portal `pages/admin/AIMonitoring.tsx` (6,137 lines).

#### Case management

- Case lifecycle on xstate: `cases/determinations/caseMachine.ts`, `caseLifecycle.service.ts`, `lifecycleAuthorization.ts`.
- Case records: notes, delegations, ownership.
- Applications: `cases/applications/` (submission, progress, wizard, screener, cross-enrollment engine).
- Renewals: `cases/renewals/` (ex parte, certification docket, SMS renewal outreach).
- Hearings: `cases/hearings/` (intake, deadlines, continuances, interpreter, PHL fair hearing).
- Change reports and work requirements: `changeReport.service.ts`, `workRequirement.service.ts`, `medicaidWorkHours.service.ts`.
- Worker pages: portal `pages/eligibility-worker/` (32) and `pages/supervisor/` (17).

#### Call center

- Services: `cases/determinations/callCenter.service.ts`, `communications/channels/{ivrCallFlow,screenPop,callIntelligence,phoneSystemAdapter,twilioVoiceAdapter}.service.ts`.
- Routes: `routes/{callCenter,phone,phoneCti,smsWebhook}.routes.ts`.
- Pages: portal `pages/callcenter/` (11: queue, log call, scripts, warm transfer, knowledge base, performance).

#### Tax filing in IEE (duplicate of VITA)

- `source/programs/vita/` (33 files):
  - Forms: 1040, 502, PA-40, 8879.
  - MeF: transmission, session pool, resiliency.
  - X12.
  - Tax rules: `taxCalculations2025.ts`, `taxCalculations2026.ts`.
- Routes: `tax`, `taxFiling`, `taxReturns`, `taxpayer`, `efileQueue`, `form8879`, `vita*`, `publicTax`, `taxCrossEnrollment`, `adminEfile`.
- A retirement plan exists in `governance/jawn-vita-tax-runtime-transfer-retirement-plan.json`. It cites `artifacts/jawn-iee/migrations/0002_retire_iee_tax_runtime_access.sql` (`:7`). That migration is not on main: commit 4fc6f60c7 (2026-09-19) deleted it in a baseline rebuild. Today's `0002` is `0002_policy_embedding_backfill.sql`.

#### Consent

- IEE: `routes/consent.routes.ts`, `compliance/pii/consent.service.ts`, `routes/vitaConsent.routes.ts`, `call_recording_consents`, `hearing_referral_consents`, `user_consents`.
- VITA: `server/filing/consent.routes.ts`, `consentSignature.service.ts`.
- Unmerged branch: `consent-stage-guard-2026-10-20` (2 commits).

#### Audit

- IEE:
  - `compliance/audit/auditLog.service.ts`, with an HMAC per record (`computeAuditHmac`, imported in `noticeGeneration.service.ts`).
  - FTI access log: `ftiAuditLog.service.ts`.
  - RBAC audit export: `rbacAuditExportScheduler.service.ts`.
  - Legal hold: `compliance/legalHold/legalHold.service.ts`.
- VITA: `server/compliance/audit.ts`, which rebuilds the hash chain (`GET /api/admin/audit/reconstruct/:returnId`).
- jawn_qc: `source/services/auditLog.service.ts` and `jawn_qc.audit_event`.

#### Auth and access

- IEE:
  - Login: `users/auth/{auth.service,webauthn.service,passwordSecurity.service,identitySession}.ts`, with bcrypt, speakeasy TOTP and zxcvbn.
  - Permissions: CASL in `shared/auth/ability.ts`.
  - Middleware: `api/middleware/` (48 files), including `productPrincipal.ts` and `explicitTenantScope.ts`.
  - Identity admin: `routes/admin/identityAdmin.routes.ts`.
- jawn_qc: API keys scoped to one agency (`source/security/apiKey.ts`) and MFA human sessions (`humanSession.ts`).
- VITA: `server/identity/{auth,rbac}.ts`, WebAuthn.
- Architecture review and canvas: WebAuthn.
- Mobile: permissions taken from IEE.

#### Reporting

- FNS-810 and FNS-811 in jawn_qc (`source/routes/reports.routes.ts:53`, `:117`).
- Other federal reports in IEE:
  - TANF federal reporting: `compliance/reporting/tanfFederalReporting.service.ts`.
  - CMS aggregate: `routes/cmsAggregateReporting.routes.ts`.
  - MES certification: `programs/medicaid/medicaidEnterpriseSystemCertification.service.ts`.
  - T-MSIS: `tmsis_compliance_status`.
  - APT: `aptReporting.service.ts`.
  - Improper payment rates: `routes/adminImproperPaymentRates.routes.ts`.
- Analytics: `routes/{analytics,kpiTracking,publicPlatformScorecard}.routes.ts`, portal `pages/analytics/` (8).

#### Design systems

- shadcn/ui copies:
  - portal: `source/components/ui/` (65 files).
  - policy-reference, architecture-review and canvas: same component set, about 55 files each.
  - jawn_qc: 13 files.
- VITA: its own `source/components/ui-lite/`.
- jawn_qc brand: navy #1A3666, gold #C8861A, Libre Franklin and DM Sans (`README.md` "Standalone console").

#### Other capabilities in the code

- Training: portal `pages/training/` (56, including video scenes) and `public/training/frontline.webm`.
- Gamification: `users/management/gamification/`, `community/gamification/badgeAwardSweep.service.ts`.
- Interpreter booking: `communications/interpreter/interpreterBooking.service.ts`, portal `pages/interpreter/`.
- Partner portal and batch upload: `routes/partnerPortal.routes.ts`, portal `pages/partner/`.
- Community resources (HSDS): `integrations/state/hsdsIngestion.service.ts`.
- GDPR, HIPAA and PII:
  - Field encryption: `compliance/pii/piiFieldEncryption.service.ts`.
  - Blind index: `blindIndexStartupCheck.service.ts`.
  - Redaction: `piiRedaction.service.ts`.
- Accessibility: `routes/adaCompliance.routes.ts`, `wcag_*` tables, VITA `scripts/accessibility-audit.ts`.
- Administrative burden: `cases/determinations/adminBurdenReduction.service.ts`, `admin_burden_*` (9 tables).
- Jurisdiction setup: `jurisdictions/states/` (50), `territories/` (5), `municipal/` (CHI, COOK, NYC).
- Public screener: portal `pages/public/BenefitScreener.tsx` (4,466 lines), `routes/publicScreener.routes.ts`.
- City applications: portal `pages/public/Phl*Application.tsx`, `NycEmergencyAidApplication.tsx`, `CookCountyExemptionApplication.tsx`.
- Medicaid managed care (X12 encounter parsing): `programs/medicaid/managedCareEncounter*.service.ts`.
- Lifeline NLAD queue: `programs/lifeline/`.
- VA benefits: `integrations/federal/vaLighthouse.service.ts`, `seedVaPrograms.ts`.
- Operational authority and integration readiness: `source/governance/`.

### 4. Removed from main (history)

Method:

- I listed every path ever touched under `artifacts/` or `lib/` on any branch: 13,910 paths. Of these, 9,739 are not on main.
- Most of those are renames:
  - `api-server` became `jawn-benefits-api`, then `jawn-iee`.
  - `portal` became `jawn-benefits-portal`.
  - `src` became `source`.
  - `jawn-qc` became `jawn-quality-control`.
  - `vita-efile` became `jawn-vita-efile`, then `jawn-vita-efile-diy`.
- 597 of those paths have a file name that no longer exists anywhere on main.
- Commit 97bb358a4 (2026-09-24) deleted 1,897 IEE files, but 1,878 of them exist on main again. It is not a feature removal.

| Removed capability                                                                                                                              | Files                                                                                                                                                                                                           | Commit, date                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Mockup sandbox app (ads, timelines, canvas assets)                                                                                              | `artifacts/mockup-sandbox/` (671 deletions)                                                                                                                                                                     | 7e5bf2034, 2026-08-14 (built output 92d5dd55d, 2026-08-13) |
| jawn-qc usage metering and Usage page                                                                                                           | `artifacts/jawn-qc/src/metering/meter.ts`, `ui/src/pages/UsagePage.tsx`                                                                                                                                         | 083f2a1cf, 2026-08-30                                      |
| Release-evidence and report generators                                                                                                          | `artifacts/api-server/src/releaseEvidence`, `src/reports`                                                                                                                                                       | fa9b3c6bd, 2026-08-30                                      |
| Policy-parameter reference service on Cloud Run                                                                                                 | `artifacts/policy-param-reference/service/{DEPLOY.md,cloud-run.yaml,deploy.sh}`                                                                                                                                 | aa5230826, 2026-08-31                                      |
| IEE client for that service                                                                                                                     | `src/integrations/policy-parameter-reference/policyParamRef.client.ts`                                                                                                                                          | 2a1769c1b, 2026-09-01                                      |
| Demo and evaluator surfaces                                                                                                                     | `demo.routes.ts`, `users/management/demo.service.ts`, portal `pages/evaluator/*` (8), `components/demo/*` (6), `LifecycleFamiliesWidget.tsx`                                                                    | a2df1a627, 2026-09-01                                      |
| Census explorer                                                                                                                                 | `artifacts/jawn-architecture-review/src/{CensusExplorer.tsx,censusLive.ts}`                                                                                                                                     | ccb921a4e, 2026-09-03                                      |
| Compliance bundle export                                                                                                                        | `complianceBundle.routes.ts`                                                                                                                                                                                    | f849569ef, 2026-09-04                                      |
| Deployment guide page                                                                                                                           | portal `pages/admin/DeploymentGuidePage.tsx`                                                                                                                                                                    | c28f0f249, 2026-09-04                                      |
| Dev admin bootstrap                                                                                                                             | `scripts/bootstrap-dev-admin.ts`, `api/startup/bootstrapAdmin.ts`                                                                                                                                               | 941df1a36, 2026-09-10                                      |
| Offline sync queue                                                                                                                              | portal `hooks/useOfflineQueue.ts`, `lib/intakeIdb.ts`                                                                                                                                                           | 76a43a48f, 2026-09-11                                      |
| Maryland SNAP RaC draft selection                                                                                                               | `api/db/authority/rulesAsCodeSelection.ts`, migrations 0038 and 0004                                                                                                                                            | 855fd66dc, 2026-09-12                                      |
| Background job queue and neural verification worker; POA&M freshness route                                                                      | `api/jobs/{queue,worker}.ts`, `handlers/neuralVerification.handler.ts`, `adminPoamFreshness.routes.ts`                                                                                                          | 589863e11, 2026-09-15                                      |
| Page-role overrides and page access manager                                                                                                     | `pageRoleOverrides.routes.ts`, portal `pages/admin/PageAccessManager.tsx`                                                                                                                                       | 9227ed9c0, 2026-09-15                                      |
| Preflight eligibility check (renamed per the `replit.md` naming rule)                                                                           | `preflight.routes.ts`, `preflightCheck.service.ts`, portal `ApplicantPreflightCheck.tsx`                                                                                                                        | 567a76fa6, 2026-09-16                                      |
| Old VITA tax engine and IEE-side Philadelphia wage-tax and tax cross-enrollment calculators; ontology seeder; architecture-review access in IEE | `vitaTaxRulesEngine.ts`, `phillyWageTaxSubmission.service.ts`, `taxCrossEnrollmentCalculator.ts`, `ontologySeeder.service.ts`, `architectureReviewAccess.*`                                                     | 3621e03d8, 2026-09-17                                      |
| Old IEE migrations 0001 to 0004 (RLS hardening, tax runtime retirement)                                                                         | `artifacts/jawn-iee/migrations/0001..0004`                                                                                                                                                                      | 4fc6f60c7, 2026-09-19                                      |
| Conformal-prediction and RPA review-threshold authority sources                                                                                 | `api/db/authority/sources/decision-automation/*`                                                                                                                                                                | 00bcffb07, 2026-09-20                                      |
| Jurisdiction onboarding page                                                                                                                    | portal `pages/admin/JurisdictionOnboarding.tsx`                                                                                                                                                                 | 132404c72, 2026-09-26                                      |
| Generated cross-product contract authority                                                                                                      | `lib/domain-contracts/source/generatedCrossProductContractAuthority.ts`                                                                                                                                         | c420bcebf, 2026-09-27                                      |
| Route-role manifests and authorization projections (8 products)                                                                                 | `artifacts/*/authorization/*`                                                                                                                                                                                   | 653496d7e, 2026-09-29                                      |
| Wiring-domain admin map                                                                                                                         | portal `shared/wiringDomains.ts`                                                                                                                                                                                | 60edd42da, 2026-10-01                                      |
| Redis cache, Z3 result cache, regulation cache, VITA cache admin                                                                                | `redisCache.service.ts`, `cache.service.ts`, `z3CacheTtl.ts`, `z3CacheSweep.handler.ts`, `adminZ3CacheSweep.routes.ts`, `adminVitaCache.routes.ts`, `regulationCache.service.ts`, portal `Z3CacheStatsCard.tsx` | 82998736e, 2026-10-08                                      |
| On-call alert hook                                                                                                                              | `api/utils/alertOncall.ts`                                                                                                                                                                                      | 1d1cfeef4, 2026-10-08                                      |
| JAWN rules publication engine (coverage, replay, rehearsal tests)                                                                               | `engine/policy/publication/jawnRulesPublication*.ts`, policy-reference `publicationIntegrity.ts`                                                                                                                | 43b7623c2, 2026-10-08                                      |
| Justice40/CEJST map overlay and choropleth                                                                                                      | `integrations/cejst/cejstApi.service.ts`, portal `Justice40Overlay.tsx`, `ChoroplethMapView.tsx`                                                                                                                | 7a22a105a, 2026-10-08                                      |
| Veteran verification cache                                                                                                                      | `integrations/federal/schema/veteranVerifications.schema.ts`, migration `0036_remove_veteran_verification_cache.sql`                                                                                            | 6e6774631, 2026-10-08                                      |
| Product-boundary server lib, React 19 transition hook lib                                                                                       | `lib/product-boundary-server/`, `lib/transition-hook-react19/`                                                                                                                                                  | 31f638e40, 2026-09-16; 5dd6fdeec, 2026-10-08               |
| Legacy portal and mobile boundary migrations                                                                                                    | `jawn-benefits-portal/migrations/*`, `jawn-benefits-mobile/migrations/*`                                                                                                                                        | dcdd1e9a8, 2026-10-10                                      |

The CEJST data file stays on main: `source/api/data/cejst_communities.csv` (74,135 lines) and the `cejst_tract_cache` table. Only its reader and the map were removed.

Unmerged branches (ahead of main):

| Branch                                          | Commits     | Change                                                                                           |
| ----------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| `ty2025-tax-tables-2026-10-23`                  | 7           | 34 files, +1,789. TY2025 tables; Ohio EITC rules at `.../state/eitc/oh/` (e14604118, 2026-10-23) |
| `security-high-fixes-2026-10-23`                | 3           | 24 files, +1,686                                                                                 |
| `sentry-error-reporting-2026-10-23`             | 2           | 10 files, adds self-hosted GlitchTip                                                             |
| `sec001-public-tax-gemini-allowlist-2026-10-20` | 3           | 5 files                                                                                          |
| `consent-stage-guard-2026-10-20`                | 2           | 3 files                                                                                          |
| `circleci-project-setup`                        | 1           | 1 file                                                                                           |
| 6 `jules-*` branches plus 1 `perf/*` branch     | 0 or 1 each | tests and small fixes                                                                            |

### 5. Capabilities by the 3 planned products

- Full JAWN platform (iee + portal + mobile):
  - All eligibility, cases, notices, documents, call center, hearings and renewals.
  - Integrations and outreach.
  - Training, gamification, the public screener and city programs.
  - The IEE copies of QC and tax.
  - The catalog lists `jawn_iee` as owner of 294 of 388 capabilities and `jawn_portal` of 140.
- qc_platform (standalone QC):
  - The whole jawn_qc package: intake adapters, error prediction for 12 programs, Z3 cross-check, CAP, FNS-810/811, model governance, drift/fairness/forecast/churn, API keys, audit.
  - IEE QC parts: `quality-control/*`, `documents/extraction/fns310Elements*`, `fns380XmlService.ts`, `documents/output/qc*`, `documents/pqa/*`.
  - IEE review tables: `per_*`, `meqc_reviews`, `perm_sample_cases`, `review_samples`.
  - Portal QC and supervisor accuracy pages.
  - The SNAP policy references that QC needs.
  - The catalog lists `jawn_qc` as owner of 60 capabilities.
  - qc_platform already has these areas under `server/domain/`: `policy_chat`, `desk_aids`, `callcenter`, `hearings`, `letters` and `second_look_*`. JAWN rows for these are candidates to compare with, not to copy twice.
- jawn-vita-efile-diy:
  - Everything in that package.
  - The IEE tax runtime in `programs/vita/` (duplicate, retirement pending).
  - Portal `pages/vita/` and `pages/taxpayer/`.
  - Tax cross-enrollment referral to IEE.
  - The Ohio EITC branch.
  - The catalog lists it as owner of 53 capabilities.
- None of the three yet:
  - jawn_architecture_review (39 catalog capabilities), jawn_canvas (21) and jawn_policy_reference (46).
  - `research/`, `governance/` and `.agents/memory/`.
  - The removed mockup sandbox and Census explorer.

### 6. Risks seen in the code

- Duplicate code across products:
  - QC ML: 41 file pairs, all with different content.
  - Tax runtime: IEE and VITA.
  - Portal and IEE `shared/`.
  - 4 copies of shadcn.
- The 19 stub adapters fail closed in production. Their dev stub data still makes demos look connected.
- The IEE tax retirement plan points at a deleted migration.
- The catalog count (388) does not match `replit.md` (389).
- `lib/db` and `lib/api-spec` are almost empty, yet they are listed as shared libraries.

### 7. Confidence and gaps

- No test was run, because no `node_modules` is installed and installs were not allowed. Pass/fail is unknown for every product.
- Maturity in the CSV comes from file presence, test-file presence, stub headers and catalog status. It does not come from execution.
- Table counts come from `CREATE TABLE` text in migrations. Drizzle tables defined in TypeScript but never migrated are not counted.
- Program and CFR claims in code comments were not checked against primary sources. Examples: the BBCE limits in `engine/z3/jurisdictionRules/INDEX.md` and the Giannella citation.
- No instruction-shaped text aimed at AI tools was found. The prompt at `cases/determinations/aiOrchestrator.service.ts:681` is a real LLM prompt.
- No hardcoded API keys or database URLs with passwords were found by pattern scan.
- Questions for the owner:
  1. Which copy of the QC ML is the source of truth, `jawn-iee` or `jawn-quality-control`?
  2. Was the history before 2026-07 squashed?
  3. Is the IEE tax runtime still used?
  4. Were the removed demo and evaluator surfaces and the CEJST map meant to come back?

---
