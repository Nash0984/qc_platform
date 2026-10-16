# Route review ledger (147 files listed, 147 read; list has 147 lines, not 148)
Legend: auth = gate visible in-file; T = tenant scoping; ENG = calls eligibility engine (Z3/neural/rules via facade or caseworkWorkflowService). "NEW" = not in prior /mnt/user-data/outputs/route-analysis (SEC-01..09). No literal testBypassToken exists in any file; test-only bypasses are header/mocks (x-test-role, x-test-tenant, x-local-iee-role, x-test-api-key, X-Test-Applicant, x-test-user) and appear only in test files.

## Top 15 findings (ordered)
1. households GET/POST /:id/members: requireAuth only, no ownership/tenant; any user reads decrypted DOB/income and injects members into any household. NEW (CRITICAL).
2. adminAnalytics POST /api/admin/api-keys: any admin:audit holder mints keys for ANY tenant with ANY scope (bypasses CLI wildcard ban in apiKeyProvisioning). NEW.
3. caseNotes GET/POST/export-pdf: no tenant filter; cross-tenant read incl private notes, write, PDF. NEW.
4. documentReviews: cross-tenant list/detail/decision, no audit of decision, fabricated Z3 SAT/UNSAT. NEW.
5. FTI/efile cluster: form8879 (any worker any tenant signs/attests; signing URL returned to staff = forged taxpayer signature), efileQueue (validate/xml/submit no tenant; validation fail-open, units bug), adminEfileVita (full 1040 data no tenant/AAL; reviewer/preparer settable), taxCrossEnrollment (self-asserted consent, unbounded thresholdSeries DoS). NEW.
6. caseMutations: POST / create case in any household; appeal for non-applicants has no ownership/tenant; PATCH benefits/reduce can raise benefit directly with no engine/notice. NEW.
7. workRequirement my-status/self-report skipped ownership when user has no household (SEC-01, PRIOR); staff routes (hours/exemption/medicaid-hours/exemption/status incl SSN decrypt) have no tenant/case check. Staff part NEW.
8. summerEbt: anonymous submissions use shared userId 'public_applicant' and reuse any existing public_applicant SNAP/Medicaid household (cross-applicant data linkage). NEW.
9. researchPatterns: supervisor of any tenant writes GLOBAL wizard/routing/eligibility-adapter/program-catalog config (mass assignment, no audit); routingRouter and programCatalogRouter are public mounts so ungated reads are anonymous; mefPool enqueue body tenantId + webhookUrl (SSRF). Resolves SEC-09 for those; mostly NEW.
10. outreach: POST /bulk no tenant check + actionUrl override (phishing); notifications read IDOR; churn-type-stats tenant from query; twilio-inbound fails open when TWILIO_AUTH_TOKEN unset and trusts X-Forwarded-Host; START re-opts-in. NEW detail (file in prior inventory).
11. publicDocuments POST /submit-document: unauthenticated, no zod/AV, auto-accepted into mailroom with attacker caseNumber, receipt issued even when persistence fails; /analyze-document fail-open fabricated classification. NEW.
12. vaLighthouse: POST accepts any caseId (no tenant) and sets work-requirement exemption; GET /admin lists all tenants' ICNs/ratings; GET /:caseId/status IDOR. NEW.
13. adminRbacJurisdictions: audit queries have no tenant filter; schedules mail cross-tenant RBAC audit to up to 20 arbitrary external emails, no audit of schedule changes. NEW.
14. identityAdmin cross-tenant QC provisioning/reassignment by tenant security_admin; unauthenticatedRoutes life-event webhook static bearer `!==`, no HMAC/replay, attacker-chosen caseId injects life events; partner webhook replayable and enumerable. NEW.
15. Prior-confirmed: ebtTheftClaim cross-tenant read/file/approve/replace (SEC-02) and null-tenant filter drop in cmsAggregateReporting/qcSupervisor (SEC-03). New within: qcSupervisor nstr-pending/reviews-awaiting-signoff have no tenant, supervisor role breaks QC independence.
Also notable (not in 15): screener POST /cook-benefit-optimize (requireAuth only, runs Z3 on any caseId, returns HTTP 200 with fallback amount on timeout); eligibility POST /determine persists client-supplied facts; offices PATCH/assign-staff cross-tenant; tanfFederalReporting/swicaAudit/supervisorBar no tenant scope; pushSubscription SSRF; Turnstile tokens never verified on all public application routes; thesisEvaluation returns synthetic 100% results.

## Ledger (file | endpoints | auth | issues)
admin.routes.ts | aggregator | requireIeeAuthority, min supervisor | dead allow-list entries; blocks roles sub-routers list
admin.service.qc.test.ts | test | n/a | none
adminAnalytics_routes.ts | ~14 (bar, api-keys, webhooks, county-users) | admin:audit/requireAdmin | api-keys tenant/scope from body; no tenant on bar/webhooks/county-user delete; fake realtime metrics
adminBenefitParamsCore.routes.contract.test.ts | test | mocked requireRole | none
adminBenefitParamsCore_routes.ts | GET/PUT/POST params | role lists, platform_admin | direct SNAP writes no maker-checker; audit after write, no txn
adminBenefitParamsExt_routes.ts | fpl, sebt, program-rules | platform_admin | arbitrary ruleKey JSON global; unvalidated dates
adminEfileVita_routes.ts | ~10 | admin:audit, AAL3 on submit | FTI returned no tenant/AAL; reviewer forgery; audit swallowed
adminJurisdictions.routes.ts | GET | requireAdmin | none
adminPolicyParams_routes.ts | ~13 | admin:audit/platform_admin | cert-periods PATCH cross-tenant; mass assignment; fire-and-forget audit
adminProgramRules_routes.ts | 7 | jurisdiction_admin+ | omitted jurisdiction overwrites GLOBAL QC threshold; no maker-checker
adminRbacJurisdictions_routes.ts | 7 | security/jurisdiction admin | cross-tenant audit; external recipient exfil; CSV formula injection
adminRoutes.identityAdmin.test.ts | test | x-local-iee-role mock | test-only bypass
adminRoutes.ts | registry ~75 mounts | authedIsolated | bare-prefix router gates bleed; documented roles != effective
adminTenantReadiness.routes.ts | 2 | platform_admin | provision unaudited; failure returns 200
adminUsers.routes.ts | ~8 | admin:users | null tenant lists all; GET by id cross-tenant; self designation grant
adminWiringMap.routes.ts | GET | platform_admin | fail-open security scoring
analyticsRoutes.ts | registry | authedIsolated | inconsistent platform_admin denial
analyzeDocumentDetailed.routes.ts | POST | worker+ | no case ownership; MIME prefix; no AV; no rate limit
apiDocs_routes.ts | none (docs) | n/a | doc drift; documents public Z3 rules
apiKeyProvisioning.test.ts | test | n/a | HTTP route weaker than CLI policy
applicantDetermination.routes.ts | GET /my-explanation | requireAuth, owner+tenant | none (control); no engine call
applicantDocuments.routes.integration.test.ts | test | x-test-role/x-test-tenant mocks | test-only
applicantDocuments_routes.ts | 4 | applicant | tenant filter dropped when null; reviewerNotes leak; orphan row
applicationProgress.routes.contract.test.ts | test | n/a | fail-closed asserted
applicationProgress.routes.ts | 3 | deny all (403 paused) | none
applicationTracking_routes.ts / _contract_test.ts | see notes_part1 | per-route | reviewed earlier, no new critical
applications.routes.ts | aggregator public mount | none in-file | relies on child routers
auditLog_service_test.ts | test | n/a | none
auditLogs.routes.ts | see notes | admin:audit | reviewed earlier
auth.initialAdminToken.test.ts | test | n/a | good control
callCenter.routes.ts | 7 | role list | fabricated confirmations (PRIOR SEC-05), validated-then-raw body
caseCore_routes.ts | 3 | staff/self | churn-types no tenant; raw determination (z3 trace) to applicants
caseCrossMatch_routes.ts | ~8 | staff; router.param tenant | applicant-only ownership; null-tenant unscoped
caseDataContract_routes.ts (+2 tests) | POST /read | API key + tenant==key | default most-recent case; test API key header
caseDetail.routes.ts | 4 | staff/self | requirementKey XSS vector
caseDocuments.routes.ts | GET | staff + tenant | audit swallowed
caseJurisdictions_routes.ts | 20 GET + rerun | staff | jurisdiction guard bypass for US; rerun calls ENGINE with favorable defaults, no rate limit
caseMutations_routes.ts | ~9 | requireAuth/staff/AAL3 | see top 15 #6
caseNotes.routes.ts | 3 | worker+ | no tenant (top 15 #3)
caseProgramPanels_routes.ts | 4 GET | staff + rlsDb | traces to qc/navigator roles
cases.routes.ts / casework.routes.ts | aggregators | executionContext only | child routers ungated at aggregator
casework.utils.test.ts | test | n/a | good controls
caseworkRoutes.ts | registry | authedIsolated | test routers snap-test/multi-program-test mounted in prod
chiApplications.routes.ts | 3 POST public | none | shared public_applicant; no captcha
chip.routes.ts | POST public | none | Turnstile unverified; passthrough; foreign document ids
cmsAggregateReporting.routes.ts | 4 | program_admin | null-tenant all tenants; fail-open zeros (PRIOR SEC-03/04)
communityReferrals.routes.ts | 5 | worker+ | no case ownership; tenant filter dropped
complianceRoutes.ts | registry | mixed | /api/partners no mount auth
consent.routes.ts | POST /client-consents + GETs | requireAuth | IDOR consent on any case
documentPreview.routes.test.ts / .routes.ts | 2 GET | staff+tenant | mime XSS; test good
documentReviews.routes.ts | 3 | worker+ | top 15 #4
documentState.routes.ts | 4 | mount only | no role/tenant; mass assignment
documents_routes.ts | ~10 | worker exact | GLOBAL threshold write by supervisor; unchecked documentId
ebtTheftClaim_routes.ts | 6 | applicant/worker/supervisor | PRIOR SEC-02
efileQueue_routes.ts | 7 | worker+ | top 15 #5; calls ENGINE screen (fail-open)
eligibility.routes.ts | POST /determine | worker+ | client facts; calls ENGINE; no tenant
eligibilityRoutes.ts | registry | mixed | public + authed mounts
evidence.routes.ts | POST /upload | requireStaff + case access | no audit
evidenceReviewBoundary.test.ts, glossaryTermCitationMigration.test.ts | tests | n/a | none
form8879_routes.ts | 3 | requireAuth + any worker | top 15 #5
healthBreakers.routes.ts | POST reset | platform_admin | no AAL; audit swallowed (prior)
hitl.routes.ts | 3 | staff | unvalidated decision; no SoD
households.routes.ts | 4 | requireAuth | top 15 #1
identityAdmin.routes.test.ts / identityAdmin_routes.ts | ~8 | AAL3 security_admin | cross-tenant provisioning
intakeSessionAccess.test.ts, intakeSessions.routes.ts | scoped | session user | client-forged assistant roles
intelligentUpload_routes.ts | POST | public mount | caseId unchecked
jurisdictionWaiverUsability.test.ts | test | n/a | none
lapseRisk.routes.ts | 1 | worker+ | global db, no tenant (prior)
lifelineApplication.routes.ts (+contract test) | POST public, GET | none / owner | Turnstile unverified
misc_routes.ts | multi-router ~40 | mixed | rules public; risk/shield/radar tenant gaps; forged actorId
multiProgramApplications routes (+contract test) | public POST + finalize | none/bearer | jurisdiction from body; calls ENGINE async; fail-safe
navigator_routes.ts | ~31 | org guards partial | 7 ungated routes; in-memory warm-handoff map; token in URL
noticeVault.routes.ts | scoped | auth | fire-and-forget audit
nslp.routes.ts, ohepApplication.routes.ts | POST public | none | passthrough; Turnstile unverified
offices.routes.ts | 6 | any authed | PATCH/assign-staff cross-tenant; /dss public
outreach_routes.ts | ~32 | mixed | top 15 #10
partnerWebhookSignature.test.ts | test | n/a | fine
policyAuthoring routes (+contract test) | writes 409 | requireAuth | dead write handlers; mocked auth
policyCorrections.test.ts, productStorage.service.test.ts | tests | n/a | none
publicDocuments_routes.ts | ~15 public | none | top 15 #11
publicScreener.routes.ts | GET | public | none
publicTrustBadges.routes.ts | GET | public | none
pushSubscription.routes.ts | POST/DELETE | session | arbitrary endpoint URL SSRF
qcAlert.routes.ts | POST | static X-QC-Internal-Key `!==` | no rate limit; tenant from body
qcCapabilityEvidence/ParityOutcomes tests | tests | n/a | none
qcRegressionTrees, qcSnapErrorRates | GET | mount | low
qcStatisticalReport.routes.ts | GET | tenant authority + analytics:export | csv by */*; no audit on case export
qcSupervisor.routes.ts | 4 | QC roles | PRIOR SEC-03; plus no-tenant queues
racZ3Contract.routes.ts | 1 | API key scope | fail-closed
referenceReconciliation.integration.test.ts, rlsVerification.test.ts | tests | n/a | positive controls
researchPatterns_routes.ts | ~43 | mostly none | top 15 #9
ruleChangeLogs.routes.ts | GET | requireAuth | truncated stub
rulesAsCode_routes.ts (+2 tests) | ~8 | reviewerRoles, no requireAuth | no audit; /evaluate uncapped; good review controls
screener.savedSessionAccess.routes.test.ts | test | x-test-user mock | paused 403
screener_routes.ts | 8 | mixed | cook-benefit-optimize IDOR; vita-status manual auth; ccdf DB-fail fallback
search.routes.ts | 3 | requireAuth | tenant filter dropped; applicant can search
securityExceptions.routes.ts | 4 | admin roles | read failure returns empty 200; no requireAuth
sensitiveFileFlows.integration.test.ts | test | n/a | good
smsWebhook.routes.ts | 2 | none in-file | START opt-in fabrication if signature missing
snapApplications_routes.ts (+contract test) | 5 POST public, 1 GET | none / owner | Turnstile unverified; shared id; GET good
specialtyApplications.routes.ts | 8 POST public | none | raw body stored; no captcha
summerEbt.routes.ts | POST | none | top 15 #8
supervisorBar.routes.ts | 5 | supervisor+ | null-tenant all; feedback unvalidated; global audit read
swicaAudit.routes.ts | 2 | supervisor | no tenant filter; logSensitiveAccess args
tanfFederalReporting.routes.ts | 6 | program_admin | no tenant on runId download; audit swallowed
taxCrossEnrollment / taxFiling / taxReturns / taxRoutes / taxpayerBenefitOpportunities | various | requireAuth/staff | see top 15 #5; null-tenant returns
thesisEvaluation.routes.ts | 2 | supervisor | synthetic results
thinWrapperParity.evaluator.test.ts | test | n/a | none
unauthenticatedRoutes.ts | registry ~60 public | none | top 15 #14; no rate limits listed
unifiedIntake routes (+contract test) | 5 | paused / requireAuth | GET /session mints token each read
upload.routes.ts | POST | worker+, tenant case check | good; classifyDocument not determination
vaLighthouse.routes.ts | 4 | worker+/program_admin | top 15 #12
verifyDocument.routes.ts | POST public | rate limit, AV | cost abuse only
violationTrace.routes.ts | 6 | no requireAuth in-file | tenant fallback ''; due-process-notice ungated
vitaAttribution.routes.ts | 2 | worker+/program_admin | tenant check skipped if null; update by id
vitaBenefitReferralBoundary (routes + 2 tests) | POST /receive | HMAC timing-safe | good; nonce not stored
vitaConsent.routes.ts | POST | requireAuth + authority | staff consent on behalf
vitaTopics.routes.ts | GET | requireAuth | none
wicSection8Applications_routes.ts | 2 POST public | none | Turnstile unverified; ENGINE (Z3 benefit calc) fire-and-forget, result discarded
workRequirementNotices.routes.ts | 8 | staff + tenant | no case ownership on generate
workRequirement_routes.ts | 8 | applicant/staff | top 15 #7
workforceIntelligence.routes.ts | 8 | supervisor | prior inventory only; not re-verified deeply
