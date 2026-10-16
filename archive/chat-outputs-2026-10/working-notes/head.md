# findings-E1a: JAWN services / routes / schemas / seeds / tests (list_E1a, 141 files)

Status: every statement is what the file CLAIMS. Nothing verified. Per the project instruction, no single file is authoritative; JAWN files contradict each other in places (flagged below). Corpus comparison done by read-only grep of /home/claude/qc-platform/config/rules (snap-eligibility.json, snap-procedure.json, snap-qc-liability.json, others). qc-platform was not modified; no test suite was run.

Coverage: 141 listed files, all read in full. 13 byte-identical duplicate pairs (md5) -> 128 unique contents, each read once. Pairs: kpiTracking.service, insertPredictionHistoryRow, databaseBackup.service, mlPipeline.service, promptUtils, offices.service, seedProgramDescriptions, adminTenantReadiness.routes, productStorage.service.test, admin.utils, detailedModelParity.evaluator.test, seedAllAxioms, predictiveAnalytics.safety.test. (45167f23-noticeGeneration.service.ts is also byte-identical to 8e89efed, which sits in another agent's list.)

Contents: 1 Value comparison table; 2 Wrong or suspect citations; 3 Fail-open and security findings; 4 Notice templates and legal text; 5 State machines and workflows; 6 Golden-case candidates; 7 Schemas and data models index; 8 Per-file raw notes (all 128 unique files, one-line purpose first).

---
## 1. Value comparison against the rule corpus (MATCH / DIFFERS / NEW)

| Item | JAWN claim (file) | Corpus | Label |
|---|---|---|---|
| QC disposition deadline | 115 days (QC services) | qc 115-day disposition | MATCH |
| Medical deduction threshold | $35 | $35 (snap deduction) | MATCH |
| ABAWD hours | 80 h/month, 240/quarter; notices say 20 h/week | 80 h/month | MATCH |
| Earned income deduction | 20% | 20% | MATCH |
| Gross income test | 130% FPL (E11, snapErrorPrediction N01) | 130% FPL | MATCH |
| Net income test | 100% FPL (E15) | 100% FPL | MATCH |
| Hearing request window | 90 days (notice templates, SNAP_DENIAL, termination, PDF) | snap.hearing.request_window_days=90; snap.claims.hearing_request_days=90 | MATCH |
| Verification response | 10 days (NOMI, RFI, required/requested verification) | snap.change.verification_days=10 | MATCH |
| Application notice | 30 days (missed interview text, 30-day filing) | snap.notice.initial_application_days=30; snap.app.denial_notice_days=30; no denial for missed interview before day 30 | MATCH |
| Expedited | 7 days | snap.app.expedited_residential_issue_days=7 (DAA/group living; general expedited 7 days per reg) | MATCH |
| Adverse-action advance notice | termination body mentions no 10-day period; NOTICE_ISSUED event appealDeadlineAt = mailed + 10 days labelled 273.15 aid-paid-pending | snap.change.adverse_notice_days=10, snap.hearing.advance_notice_days=10, continue_benefits within 5 working days | DIFFERS in framing (JAWN: 10 calendar days from "mailed"; corpus: 10-day advance notice before action, continuation on timely request; hearing-request window 90) |
| ABAWD age band | abawdAgeThreshold constants + OBBBA notices: ages 18-64 subject (65+ exempt); but other JAWN files say "age 55+ exempt" | ABAWD ages 18-64 | Notice file MATCH; older JAWN files DIFFERS (internal JAWN inconsistency) |
| MD SUA | seeds $412 (41200c) | MD SUA 35000c (FY26) | DIFFERS |
| Gross limit HH of 2 / 3 | $1,869 / $2,311 | 229200c / 288800c | DIFFERS (JAWN lower: stale FY) |
| QC citation numbering | 275.11/275.12/275.13 swapped in header | 275.12 = active review, 275.13 = negative review | DIFFERS |
| Reminder buckets 60/30/14/7/3 | renewalReminder | none | NEW |
| Document staleness windows (MD 30, PA/PHL utility 60, federal 90) | documentVerdictEngine | none | NEW |
| Blind review config (2 per worker, min caseload 5) | qcReview config | none | NEW |
| Z3 ROI baseline 45 min | kpi/dashboard | none | NEW |
| Model promotion gates (minimumAccuracy 0.95) | mlPipeline gates | none | NEW |
| ABAWD 10-day notice | abawdVerification | no 273.13/273.24 id in corpus (grep "273.13" empty) | NEW |
| ML retraining: min labeled outcomes 100, AUC floor 0.55, F1 floor 0.0, 3 consecutive rejections, LR 0.1, 800 epochs, L2 0.01, 80/20 split, cron 0 3 * * 0 | churnRetraining | none | NEW |
| Model routing thresholds high 0.65 / medium 0.35; WIC 0.62; Section 8 0.56; EITC 0.48 | modelCards | none | NEW |
| SNAP error model weights N01 .30 N02 .30 N03 .25 N04 .15; TANF T01 .40 T02 .35 T03 .25; Medicaid M01 .40 M02 .35 M03 .15 M05 .10 (no M04) | modelCards | none | NEW |
| MD SNAP error tree: earnedByHhSize<42 split; leaves 11100c / 5000c / 7100c / 230c; county bands (high 24510,24001,24023,24043; medium 24005,24015,24025,24033,24045) | modelCards | none | NEW |
| SSI resources $2,000 / $3,000; SSI IPR 9.48%; WIC 1.79%; CCDF 3.55%; EITC 33.5%; SEBT $120/child; CCDF 85% SMI; LIHEAP 60% SMI; WIC 185% FPL | modelCards | non-SNAP programs outside corpus | NEW |
| Plain-language target: English FK grade <=6 (7 CFR 272.4(b)); Spanish Fernandez-Huerta >=60 | noticeGeneration | none | NEW |
| FNS-380/310 error codes E01-E22 | caperAptReporting | other agent's lane | see note: medical_deduction mapped to E22 (should be E20) |

## 2. Wrong or suspect citations (as claimed in the files)

- 7 CFR 275.11 / 275.12 / 275.13 swapped in JAWN header (see section 1).
- noticeGeneration TANF_DENIAL: "90 days to appeal per 45 CFR 265.3" (265.3 = TANF data reporting; appeal rights are 45 CFR 205.10 / state law).
- SNAP_MISSED_INTERVIEW cites 7 CFR 273.2(h)(2) (273.2(h) is notice of eligibility/denial; missed-interview rule is 273.2(e)(3)).
- SNAP_REQUIRED_VERIFICATION cites 273.2(f)(1) (categories); the 10-day response period lives in 273.2(f)(5)(ii) (flag).
- SNAP_OVERPAYMENT_CLAIM: 273.18(d) calculation vs demand letter 273.18(e)(3); offers "waiver" which SNAP claims rules do not generally provide.
- ACA_TRANSFER APTC amount cites 45 CFR 155.350 (dubious).
- Spanish readability cites 42 CFR 435.905 (that section covers languages and format of notices for Medicaid; plausible but threshold 60 Fernandez-Huerta is not in the regulation).
- documentVerdictEngine: some 273.2(f)(1) subparagraphs, 45 CFR 261.2, 10 CFR 440 for LIHEAP/TANF housing look wrong.
- caperAptReporting: E22 cites 273.12(f) for transitional benefits (alternative is 273.26-273.32); risk-flag stats unsourced with mismatched FNS section refs.
- cmsAggregateReporting: section 4001 and 42 CFR 440.315 suspect.
- mlPipeline.routes / modelCards: OMB M-24-10 cited as authority though superseded (M-25-21, April 2025).
- 89 FR 5718 cited for ABAWD age thresholds eff. April 1 2025 (unverified; FRA rules were 88 FR / statute P.L. 118-5; OBBBA P.L. 119-21 s10102 is the age-55-64 change).
- eligibilityReviewMessaging: legal-citation map keys never match template keys.

## 3. Fail-open, security and audit findings (consolidated)

Audit
- Conditional audit writes: `if (isPersistentLoggingEnabled())` gates audit inserts (noticeGeneration.service: NOTICE_GENERATED, NOTICE_READABILITY_NONCOMPLIANT, NCOA_ADDRESS_CORRECTED; abawdTerminationSweep) so a notice/closure can exist without an audit row.
- Fire-and-forget audits (.catch warn) in noticeGeneration.routes (generate, preview, approve, acknowledge, translation request), crossEnrollmentTrigger consent.
- HMAC entry_hash covers only (userId, action, resource, resourceId, timestamp): no prevHash chain, details/changes not covered.
- Audit PK uses record.id (nanoid) that is later replaced by the DB notice id.
- churnRetraining persistRetrainingHistory is fire-and-forget: staged coefficients lost on failure while result says requiresSupervisorApproval.
Tenant isolation / RLS
- noticeGeneration.routes: /household/:id, /recent, /translation-gaps, /language-access-stats, /lep-fallback-events, approve have no tenant filter; getNoticesForHousehold/getNoticeHistory/getNomiNotices/getActiveGenerationTemplates unscoped; portal copy row lacks tenant_id.
- websocket broadcast() not tenant-scoped; vitaAttribution null-tenant bypass; cmsAggregateReporting no tenant filter when tenantId null; abawdVerifications PUT not tenant-scoped; outreach.schema many tables lack tenant_id.
Authorization
- approve notice: no state check, no separation of duties; churn approveRetrainingRun no SoD; vitaAttribution SoD only when attestation exists; crossEnrollmentTrigger level-2 role forbidden contrary to docs.
- adminWiringMap marks prefixes secured from a hard-coded list.
Input validation
- noticeGeneration.routes: zod passthrough then req.body cast to NoticeContent (unvalidated fields reach PDF); regex built from DB jargon terms unescaped (ReDoS); /explain validates the wrong schema.
- abawdVerifications: any exemptionType => EX; PUT bypasses zod; 'SWICA_STUB' literal SSN in GET.
- dictionary substitution injects unescaped data-orig-term / plain text into HTML for review preview.
Compliance logic
- Dual-channel (print + email) only for DENIAL, CLOSURE, REDUCTION; SNAP_DENIAL, TANF/MEDICAID/LIHEAP denials, OBBBA_*, SNAP_ADVERSE_ACTION_TERMINATION, SNAP_OVERPAYMENT_CLAIM can be portal-only.
- Email unconfigured => 'portal' counted as delivered, dateMailed set.
- print job SUBMITTED counted as mailed; 10-day clock starts at submission; two clocks (10-day continuation vs 90-day request) conflated in appealDeadlineAt.
- verifyNoticeConsistency returns verified:true without z3TraceId; most notice types have no expected-determination mapping.
- Readability gate is warn-only; AI simplifier rewrites legal text without diff gate.
- LEP: language lookup failure defaults to English silently; assertTranslationReviewReady throws before the TRANSLATION_GAP/LEP_FALLBACK code (those blocks appear unreachable) -- verify.
- PDF: body loop `if (yPosition < 150) break` silently drops remaining text; StandardFonts (WinAnsi) cannot render zh/ko/ht text; taglines at 5pt; Maryland OAH address and 1-800-332-6347 hard-coded for every jurisdiction; benefitAmount printed as dollars though callers pass cents (100x error, ADR-006 violation).
- Seal URL SSRF check misses 169.254.169.254, 0.0.0.0, IPv6-mapped, redirects, DNS rebinding.
- abawdTerminationSweep: case closed with no audit record if logging disabled; cross-enrollment: status set to 'transferred' before transfer; transient failure returns 200; cmsAggregateReporting: DB error returns success with zeros.
- eligibilityReviewMessaging: household and work_status templates missing so income template is sent; verification requests carry no 10-day deadline; email HTML unescaped.
- renewalReminder: SMS truncated to 160 chars can cut off opt-out text.
- caperAptReporting: E22 vs E20 mapping, PER computed as mean error amount not a rate, invalid sample weights, processQCFinding stub.
- kpiTracking: 30% weight on approval rate (perverse incentive); float dollars.
- mlPipeline.routes: fake trainer writes canned metrics; mlPipeline.service: fairness_status/drift_status hard-set on promote; health fetched outside transaction.
- churnRetraining: holdout = oldest 20% (order DESC then slice), partial-run discard, F1 gate default 0, no fairness gate before promotion, non-transactional promote.
- modelCards: churn card says "no automatic retraining" while churnRetraining retrains weekly; rights-adjacent models route QC reviews yet flagged rightsImpacting:false; MD tree unit ambiguity (earnedByHhSize<42 with cents).
- documentationExport: duplicate YAML keys, not date-filtered, empty OSCAL on missing file, exports unaudited.
- outreach.schema: plaintext Twilio/SIP secrets; notice_logs.status default 'SENT' (bypasses approval).
- documentVerdictEngine: age measured from upload time; null quality score treated as 1.0.

## 4. Notice templates and legal text
See per-file section for 45167f23-noticeGeneration.service.ts (32 notice types, form numbers, body text, appeal box, taglines) and eligibilityReviewMessaging, renewalReminder, documentCompletionNotification, abawdVerification. Key verbatim texts: NOMI "Please send the items listed below within 10 days"; SNAP_DENIAL "You have 90 days to appeal per 7 CFR 273.15"; SNAP_ADVERSE_ACTION_TERMINATION "unless you ask for a fair hearing before that date ... You have 90 days to ask for a fair hearing ... 7 CFR 273.13"; EXPEDITED_SNAP "We will let you know within 7 days"; OBBBA_ABAWD_55 "adults ages 55 to 64 ... H.R. 1 s10102"; OBBBA_WORK_REQ "H.R. 1 s12001 ... Medicaid ... eff. 2027-01-01".

## 5. State machines and workflows
- Notice: generate -> PENDING_APPROVAL -> (supervisor) APPROVED -> deliverNotice (blocked unless persisted status passes canDeliverNotice) -> SENT -> ACKNOWLEDGED (citizen PATCH read); RETURNED/DRAFT exist in type. Dual-channel rule; NCOA hold; NOTICE_ISSUED event.
- Churn retraining: fit -> (quality gates) auto_rejected | pending -> approved | rejected; approve promotes to ml_models and resets weight store.
- ABAWD sweep / verification, cross-enrollment (consent -> transfer), HITL review queue, QC 115-day, model promotion gates: see per-file notes.
- Translation: template translationStatus null/approved served; pending/rejected fall back to English; TRANSLATION_REQUEST flag created by supervisor.

## 6. Golden-case candidates (inputs -> expected, as the code states)
- selectNoticeTypeForDenial('SNAP_DENIAL','SNAP',['ABAWD_55']) -> 'OBBBA_ABAWD_55'; ('SNAP_DENIAL','MEDICAID',['OBBBA_ABAWD_55']) -> 'SNAP_DENIAL'; ('MEDICAID_DENIAL','MEDICAID',['work_requirement_failure']) -> 'OBBBA_WORK_REQ'; ('SNAP_APPROVAL','SNAP',['ABAWD_55']) -> unchanged.
- resolveNoticeLanguage household 'zh-TW' -> 'zh'.
- deliverNotice: DENIAL + email -> ['print','email']; APPROVAL no email -> ['portal']; status != approved -> channels [] with error.
- computeAucRoc degenerate (no positives or negatives) -> 0.5; perfect ranking -> 1.0. getMinLabeledOutcomes floor 100 (DB value 50 -> 100).
- MD SNAP error tree: earnedByHhSize<42 & HH>3 -> 11100c; <42 & HH<=3 -> 5000c; >=42 & risk>50 -> 7100c; >=42 & risk<=50 -> 230c.
- Other tests (modelPromotion.gates, detailedModelParity, predictiveAnalytics.safety, productStorage, abawd, etc.): see per-file notes for inputs/expected values.

## 7. Schemas and data models
notice_logs (id, case_id, household_id, tenant_id, notice_type, date_generated, status, delivered_language_code, statutory_citation, metadata, delivery_channel, delivery_attempted_at, delivery_confirmed_at, date_mailed, delivery_error, z3_trace_id); notice_generation_templates (notice_type, language_code, program_code, jurisdiction_code, title, form_number, appeal_rights, timely_filing_days, federal_citations, state_citations, body/header/footer_template, plain_language_summary, required_fields.translationStatus, active); case_compliance_flags; plain_language_audits; plain_language_dictionary; churn_retraining_history; model_performance_metrics; ml_models; prediction_history; admin_config_settings (category 'ml'); outreach.schema tables; see per-file notes for abawd, cross-enrollment, TCPA consent, rac_rules, etc.

---
# 8. Per-file raw notes
