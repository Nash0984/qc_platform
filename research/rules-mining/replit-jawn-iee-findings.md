# Replit jawn-iee / jawn-quality-control — exhaustive read (2026-10-10)

Outcome: nothing here is promotable to tier 0/1. All values stay staged until checked against primary text.

## Reusable values (unverified, tier 2/3 only)
| Value | JAWN says | Our status |
|---|---|---|
| Tolerance FY2026 | $58 (snap.fns_variance_threshold_cents 5800) | Already tier 0/1 (PM 25-04 chain) |
| Max allotment 1-person FY2026 | $298 (29800c), ends 2026-09-30 | Matches; FY2027 COLA now in force (Oct 1 2026), needs USDA table |
| Gross/net income limits | 130% / 100% FPL | Statutory (7 USC 2014); safe to cite |
| ABAWD hours | 20/wk, 80/mo | 7 USC 2015(o); JAWN's 240/quarter is derived, not regulatory |
| H.R.1 cost-share tiers | PER >=10 -> 15%, 8-9.9 -> 10%, 6-7.9 -> 5%, <6 -> 0 | Matches our tier-3 draft; still needs P.L. 119-21 text |
| Tolerance history | FY13 37, 14 38, 15 39, 16 40, 17 42, 18 44, 19 46, 22 48, 23 54, 24 56, 25 57 | UNVERIFIED, looks wrong in places; do not load |

## Known-bad / do not use
- Resource limits $2,750 / $4,250 labelled FY2026: these are the FY2024 figures; later years are higher. Unverified here.
- National PER FY2017-19 (7.71 / 7.35 / 9.01): disagree with published rates as I recall them (about 6.3 / 6.8 / 7.4). FY2022-24 (11.54 / 11.68 / 10.93) look right.
- FNS_ERROR_CODES E001-E006 and the E01-E22 taxonomy are invented. Real FNS-380-1 codes are numeric and are already in settings/data/fns-380-1-codes.json.
- Risk weights (E01 15, E12 20 ...), 0.7/0.3 blend, 0.8 resource trigger, $50 income-variance "materiality floor" (cited 7 CFR 273.12(a)(1)): no source.
- "FNS renamed FNA on June 1, 2026" and the fns-prod.azureedge.us / snap-fy25QC-PER.pdf URLs: unverified.
- BBCE gross-income % by state (snap.yaml): state options, unverified, irrelevant to QC; stage only.

## Structural ideas worth keeping
- Fail-closed config: missing row throws DATABASE_CONFIG_ERROR (we already do no_parameters 409).
- Staleness gate: reject parameters whose newest effective date is >12 months old (add to QcRules.context).
- Date-bounded rows with effective_date / end_date and an overlap guard (matches #76).

---
# Addendum: plain language, document vision, administrative burden

## Plain language (compliance/notices, engine/policy/research/readability)
Keep (design):
- Audit record per notice: content hash, FK grade, reading ease, Gunning fog, SMOG, sentence length, jargon count, pass/fail, target grade, notes.
- Jargon dictionary in the DB, edited without a deploy; tenant row wins over the US row; dedupe by term.
- Header checks: question-form and action-verb headers, jargon in headers.
- Spanish scored with Fernandez-Huerta, not Flesch (formula in readability.service.ts matches the published one).
- Explaining a determination from its rule trace, with a deterministic fallback when the model fails. For us the trace is the rule trace, not Z3.
Fix or do not copy:
- Grade-6 target cited to "7 CFR 272.4(b)" and the Spanish test to "42 CFR 435.905": neither citation supports a grade level. Treat grade 6 as a house target, not a rule.
- Passive-voice 20% limit, FH >= 60, 20-word sentence limit: no source.
- Syllable counter is a vowel-group heuristic; regex built from raw dictionary terms is not escaped.
- jargonGlossaryData.ts: "CAPER = Corrective Action Plan Error Rate" is not a real term.

## Document vision (engine/neural/documentVision, documents/verification)
Keep:
- Document type -> requirement map (PAYSTUB -> income, etc.), with a citation per requirement.
- Per-requirement result: satisfied / rejected / needs_review, with reason and citation.
- Completeness = satisfied / stale / missing per program.
- Low OCR confidence (< 0.85 average) routes to a person, never an auto-reject.
- Note in validation.ts: an expired ID alone is not grounds for denial (7 CFR 273.2(f)(1)(iii)).
Contradictions and defects:
- documentVerdictEngine REJECTS an expired ID; validation.ts says expiry alone is not a denial reason. Pick the second.
- Staleness windows (income 30d, utility 90/60/30d, residence 90d) are agency choices, not federal rules; they belong in state/office-layer rules with a source.
- ABAWD exemptions are out of date: "child under 6" is pre-OBBBA (now under 14, P.L. 119-21 s.10102). "Working 20+ hours" and "training" are compliance, not exemptions.
- Auto-accept at 0.85 average confidence has no source and averaging hides a bad field.
- Keyword matching on raw OCR text decides exemptions ("disabled", "caretaker"): too brittle for QC.

## Administrative burden
No burden measurement exists (no time-cost, no verification-count, no documents-requested-per-case). Closest pieces:
- Completeness percent; stale vs missing split (could count documents asked for that were not needed).
- Ex parte renewal and cross-enrollment hooks.
- Data provenance per field (user_entered / ai_extracted / system_calculated) with confidence; basis for "do not ask twice".
- Retention table by program (3/3/5/6/7 years) with citations: unverified.
Idea for us: record, per case, documents requested vs documents needed to decide (a QC-side burden measure). Needs a design decision.

---
# Addendum 2: remaining files read (state machine, PQA, FNS-310 elements service)

## Worth taking
- NATURE_CODE_INTERVENTIONS (documents/extraction/fns310Elements.service.ts, lines 295-374): 60 analyst-facing "what to verify/correct" steps keyed by FNS-380-1 nature code, each with a 7 CFR cite. All 60 codes exist in our settings/data/fns-380-1-codes.json. Only 5 codes carry more than one label across elements (labels differ only in wording, e.g. 123 "Income incorrectly prorated" vs "Incorrectly prorated"), so a code-keyed map is safe. Each step still needs a check against the cited CFR section before it ships as tier 0/1.
- Document state machine: uploaded -> classifying -> ... -> auto_accepted | needs_review -> accepted | rejected -> filed, with reviewer, timestamps and a retention date.
- Route to review when classification OR ANY field confidence is below threshold (shouldRouteToReview), which is stricter and better than the averaged check in researchPatternsIntegration.
- Config rows for correction deadlines per error type with both a handbook day count and a CFR day count.

## Defects / do not copy
- runDynamicAnalysis hardcodes dualEngineVerified: true, confidenceScore 0.95, rootCauseConfidence 0.85 and writes a Z3 "verified: true" trace without running Z3. Fabricated assurance.
- Confidence threshold 0.85 appears in two files with no source.
- PQA fallback values with no source: income variance tolerance 25%, deduction 10%, asset 0%, PER target 6 / warning 10 / critical 15, priority cutoffs 80/60/40/20, retention days (liheap 1 year).
- Correction deadlines: only the 10-day change-processing figure (7 CFR 273.12(c)(1)) is one I can place; the 30-day entries are unverified.
- Spec header claims the FNS-380 has no 400-series elements and cites a May 18, 2026 Federal Register notice (fns.usda.gov/snap/fr-051826): unverified here. Our own element check (FNS310_ELEMENTS_CHECK_2026-10-10.md) should be the reference.

## qc-platform today
grep shows no notice, readability, plain-language, document or burden code in src/. Only comments in rules/types.ts, disputes.ts and cases.ts match.

---
# Addendum 3: ABAWD (abawdVerification.service.ts, abawdPolicyConstants, documentVision, glossary)

Defects:
- "Senior ABAWD Shield" treats age 55+ as exempt (7 USC 2015(o)(3)(B)). That is the pre-OBBBA rule; P.L. 119-21 s.10102 raised the upper age to 64. JAWN's own snapNationalHistory.ts says the 55-64 cohort is now subject, so the repo contradicts itself.
- Compliance is tested as total hours >= 240 over three quarters. 7 CFR 273.24(a)(1) is 80 hours a month, tested monthly, so 240 hours in one month and none in two passes wrongly.
- SWICA wage records carry wages, not reliably hours; hoursWorked is assumed present.
- Adapter error is reported as "no_adapter", hiding a failure as a normal fallback.
- Look-back is the last three quarters "per FNS Handbook 501". The time limit is 3 months in a 36-month period; no source for the 3-quarter window.
- Exemption cites ((b)(2), (b)(3), (b)(5), (b)(6), (c)) are unchecked and some labels (child under 6, working 20+ hours, training, volunteering as "exemptions") are wrong.
Good:
- Stub/test wage data forces manual review and never auto-verifies.
- Every cross-match attempt writes an audit row (even failures).
- Hours constants centralized in one module.
Not found in the files read: any state ABAWD waiver data (areas with insufficient jobs), 36-month clock tracking, or the OBBBA exemption list changes (veterans, homeless, former foster youth). jurisdictionWaiver.service.ts is Medicaid-only (1115 / 1902(e)(14)).

---
# Addendum 4: administrative / background services (notices, hearings, renewals, workflow)

Files: abawdTerminationSweep, renewalReminder, lepTagline, hearingComplianceDeadline, aidPaidPending, fairHearingBase, certificationDocket, caseworkWorkflow.

Defects (do not copy):
- ABAWD termination sweep closes cases automatically with no human decision. Our HG gates forbid this.
- SMS reminder truncation can cut the STOP opt-out text off the end of the message.
- LEP PDF taglines are replaced with English text; the phone numbers and the cited authority (s.1557) are unverified.
- fairHearingBase cites 7 CFR 273.15(b) for the 90-day request window, 273.15(c)(1) for a 10-day aid-paid-pending window and 273.15(g) for a 15-day advance notice. These cites look wrong to me (SNAP request window and advance notice are in 273.15(g) and 273.13(a); continuation of benefits is 273.15(k)) and the 15-day figure looks Medicaid-like, not SNAP. Verify against eCFR before using any number. Philadelphia "30 days, Home Rule Charter s.8-407" is unverified.
- Hearing compliance deadline uses 30 days (Medicaid 90). The SNAP hearing decision deadline is a separate figure to check in 273.15(c).
- Fire-and-forget calls swallow errors, so a failed notice or freeze is silent.

Good patterns:
- One file holds the federal window constants; jurisdictions override through hooks only.
- computeUtcDayDiff: one UTC-normalised day-diff function, no DST skew. Our deadlines.ts should be checked for the same.
- Renewal reminder waves (30/15/7 days) deduped per certification end date; 45-day notice of expiration.
- Block denial until the notice of missing information (NOMI) has been sent; benefit-freeze check before action; human-in-the-loop precondition on workflow transitions.

Nothing here is tier 0/1. Numbers stay staged until checked against 7 CFR 273.13, 273.14, 273.15.

## Addendum 4b: exParteRenewal.service.ts (2,094 lines; read structure plus all rule-bearing lines, not every line)
Good:
- Auto-renewal fails closed: every required data source must be "live" (configured, not stub); any stub/unconfigured source forces pending_review.
- Stub mode is recorded as its own rationale code and never counts as verification.
- Structured decision record: decision, dataSource, rationaleCode, resolved income, effective date.
- Cross-source income discrepancy over 10% blocks auto-renewal (threshold is unsourced for SNAP; cited to 42 CFR 435.940, a Medicaid rule).
- Denial is blocked unless a missed-interview notice (NOMI) was confirmed delivered 10+ days before the effective date.
- Rejects daysUntilExpiration < 10 citing 7 CFR 273.13. This contradicts fairHearingBase's 15-day "advance notice" in the same app; 10 is the figure I expect to be right for SNAP. Verify.
Defects:
- FPL math in floating point (annual / 12 * percent / 100) with a stale "2024 FPL" comment; our rule is integer cents.
- Mixes Medicaid (42 CFR 435/457) and SNAP rules in one pipeline; Medicaid 6-month staleness check sits beside SNAP logic.
- Cites 7 CFR 273.12(c)(3) for "10 days from cross-match to initiate adverse action" and 273.2(h) for NOMI before denial. Unverified; do not reuse.
- Hardcoded "respond within 30 days" in notice text.
- SNAP ex parte for earned income is not a settled federal option; treat auto_renewed for SNAP as a state-policy question, not a given.

---
# Patterns to design from (not code to copy)
1. Fail-closed data sources: a result is "verified" only when every required source is live; stub, unconfigured or errored sources route to human review and are recorded as such.
2. Single edit point for statutory constants with jurisdiction hooks; one canonical UTC day-diff function.
3. Date-bounded parameter rows with overlap guard and a 12-month staleness check.
4. Structured decision record (decision, data source, rationale code, resolved amount, effective date) instead of booleans.
5. Preconditions before adverse action: notice delivered N days earlier, benefit-freeze check, human decision recorded.
6. Notice waves deduped per certification end date.
7. Plain-language audit record per notice (grade, jargon count, language) with an editable jargon dictionary.
8. Document type to requirement map with satisfied / rejected / needs_review, plus a document state machine.
9. Nature-code to analyst-step map (60 codes) as data, not code.
10. Supervisor alerts for stalled or blocked work.
11. Audit row for every external match attempt, including failures.
Candidate qc-platform designs: administrative burden measure (documents requested vs needed per case), document verification rules, notice plain-language audit, stale-parameter gate.

---
# Addendum 5: directory walk (source/ tree)
Top level of source/: api, cases, communications, community (gamification, navigator), compliance, documents, engine, governance, integrations, jurisdictions, programs, quality-control, shared, users.

## shared/snapErrorRates.ts (FY2023 per-state payment error table)
- Claims to be from the FNS FY2023 annual report, Table A-1, with a national composite of 10.9%. My recollection of the official FY2023 national rate is 11.68%, not 10.9, and the per-state rows look synthetic: every row has overpayment + underpayment exactly equal to the total, rates are tidy one-decimal numbers, and caseloads are round multiples. Treat as fabricated. Do not load. The official table is the one Graham will upload.
- It also says states are liable when above the national average (7 USC 2025(c)); the actual liability test uses 105%/120% of the national rate in the statute, not the average. Wrong as stated.
- shared/qcRegressionTrees.ts is over 100 KB and could not be read through the tool. Open item.

## programs/snap/SNAPCalculationModel.ts (calculation, plain dollars)
Good: 30% of net income rounded up (matches the federal rounding rule; they cite 273.10(e)(1)(i), I would cite 273.10(e)(2)(ii)); gross test bypassed for elderly/disabled households; excess shelter uncapped for elderly/disabled; internet fee recorded but excluded from shelter and SUA, citing P.L. 119-21 s.10104 (plausible, to be verified against the statute text).
Defects: floating dollars not integer cents; Math.floor on half of adjusted income and on earned deduction (rounding direction unverified); minimum benefit applied by household size 1-2 only (consistent with the rule, but value comes from config).

## programs/snap/snapAdapterConformance.service.ts
- Test harness uses hardcoded FPL_2024 and max allotment 2024 fallbacks, $2,750 / $4,250 asset limits and Math.round, so it can disagree with the model it tests. Passes within a $5 delta while flagging errors at $1. "geminiScore" 1.0 / 0.9 / 0 is invented. Not usable as golden cases. The idea (test cases stored as data with expected outcome and benefit, run per jurisdiction, stats by state) is the pattern.

## jurisdictions/states/*.ts (50 files, one per state)
- PA.ts: BBCE gross limit 160% FPL, asset test waived, net 100% (cites 55 Pa. Code ch. 501). File says outright it is documentation only and not read at runtime: the engine hardcodes 160 elsewhere and a DB row (snap_bbce_percent) holds a third copy. Three copies is the anti-pattern. For qc-platform: one state-layer rule record per option, source-cited.
- Per-state BBCE values are a candidate to mine for the state layer, tier 3 until checked against the USDA state options report.

## Not yet walked
api/* (admin, auth, config, contracts, db, help, infrastructure, jobs/handlers, middleware, platform-health, repositories, routes, shared, startup, types, utils), cases/* leaves, communications/{channels,interpreter,notifications,templates}, community/*, compliance/{audit,dsa,generated,legalHold,notices,pii,reporting,research,security,terminology}, documents/{classification,completion,extraction,mailroom,output,retention,schema}, engine/{hybrid,neural,validation,z3}, governance/*, integrations/{cejst,docassemble,ebt,employer,federal,google-maps,shared,state}, jurisdictions/{configuration,municipal,registry,territories}, programs/{aca,catalog,ccdf,crossEnrollment,lifeline,liheap,medicaid,rmp,ssi,tanf,vita}, shared/* leaves, users/*, quality-control/*.

---
# Addendum 6: QC output, prediction and CAP (documents/output, quality-control/{prediction,cap})

## documents/output/hr1CostShare.ts (matches our unverified cost-share draft)
- Tiers: PER < 6% -> 0%; 6-8% -> 5%; 8-10% -> 10%; over 10% -> 15% of annual issuance, from FY2028, state may elect FY2025 or FY2026 PER. This is the same 0/5/10/15 at 6/8/10 as our `_staging/snap-cost-share-DRAFT.json`. Agreement between two sources written from the same belief is not verification. Still tier 3.
- Cites "H.R. 1 s.2(b)-(c)". That is the bill's short title section, not the SNAP provision (which I believe is P.L. 119-21 s.10105). Cite is wrong; fix when we source the statute.
- "Murkowski carve-out": says states with PER >= 13.33% are fully exempt in FY2028 only, then pay standard tiers. I believe the real provision is a delayed start (to FY2029 or FY2030) for states whose PER times 1.5 is 20% or more, not a one-year exemption. Also invents an Alaska-specific shift of all tier boundaries by 13.33 points. Treat both as unverified, probably wrong.
- Money in floating dollars (monthly x 12 x rate, Math.round).
- Pure function with no I/O and an options object for base-year election: good shape to copy.

## documents/output/obbbLiability.ts
- "OBBB = Over Burden Beyond Benchmark" is an invented expansion. Formula liability = (state PER - national rate) x issuance does not match my reading of 7 CFR 275.23(d) (liability is computed on the excess over 6% and then scaled; applies only when the state is above 105% of the national rate two years running). Do not copy. Tiers 6%/8% attributed to "Handbook 310 Ch. 13" are unsourced.

## quality-control/cap/correctiveActionPlan.service.ts
Good: every by-id read and write also filters on tenant_id (blocks cross-tenant guessing of a UUID); child item updates filter on cap_id; soft "withdraw" for reviewers versus hard delete only for drafts; HMAC-signed XML export; metrics (open, overdue, closed this FY, average closure days).
Defects: rolling 6-month "error rate" is flagged cases / total cases in error_reports, which is not a QC payment error rate; CAP due date fixed at 90 days (unsourced); "$10,000/case" sanction in the header is invented; fiscal year taken as calendar year in the auto-flag path (FY starts Oct 1; getMetrics does it right); capNumber built from Date.now(); HMAC falls back to the encryption key, then to an empty string while still exporting.

## quality-control/prediction/administrativeChurnIndex.service.ts (the nearest thing to an administrative burden measure)
- Five subscales with fixed weights 0.30 / 0.25 / 0.20 / 0.15 / 0.10: prior churn, life-event burden (address change +0.35 each, employment end +0.20, income change +0.10), FPL cliff band 100-133%, outreach non-response, cross-program isolation. Classifies churn as administrative / cliff / life-event / uncertain / low risk, each mapped to a different intervention. Pure evaluation function separated from the DB queries.
- Measures churn risk, not burden placed on the applicant. No documents-requested, hours, or visits count.
- Citations are suspect: East (2018) is about immigrants' food stamp eligibility and child health, not a "100-133% FPL churn hazard, Figure 3"; the "odds ratio 2.1", "22% lower churn, Table 4" figures cannot be traced. Treat weights as unsourced. Uses 133% gross limit (the limit is 130%). Uses an eligibility "confidence" score that, elsewhere in this app, is fabricated.
- Steal: classify cause, map each cause to an intervention, keep the scorer pure, store every prediction with features and model version.

## quality-control/prediction/modelPromotion.gates.ts
- Good maker-checker gate for promoting a model: reviewer must differ from trainer, written reason, accuracy floor, fairness evidence present (sample >= 20, risk low or moderate), drift status green with labeled observations. Numbers (20 samples) are unsourced. Worth copying for any predictive feature in qc-platform.

## Not readable via the tool
quality-control/prediction/snapQcTrees.ts and shared/qcRegressionTrees.ts exceed 100 KB.

---
# Addendum 7: QC case review, cross-program QC, capability manifest

## documents/output/qcCaseReview.service.ts (closest thing to our Handbook 310 review screen)
Good:
- Calc sheet columns: agency month, sample month, three prior months, "agency correct". Same shape reviewers use on paper.
- Policy looked up as of the sample month (MM/YYYY validated, UTC first of month); fails closed with DATABASE_CONFIG_ERROR if the income limit or standard deduction is not authoritative.
- Real 310 data-question codes in use (140, 151-155, 160, 530).
- Override log with category, narrative and sha256 of the justification (HITL override record).
- Tenant check function for reads of cases and reviews.
Defects (do not copy):
- When a case has no income rows it inserts invented wages (agency 1267, sample 1867, prior 1775/1753). Fabricated case data in a QC tool.
- benefitCalculationAgreement is hardcoded true; "verification" is an advisory engine call whose result is not compared to anything.
- saveQCReview mints a fresh uuid on every save and persists only an audit row; the review itself is not saved.
- Error type COMP_I / COMP_II / NO_ERROR and agency vs client error are derived from allotment differences with ad hoc rules, not from 310 error-element findings.
- Element codes E100-E170, E300-E360, E400 and E110 "wages verification" are invented labels (our own code table is authoritative). Standard deduction hardcoded 198/219/244 and passed into fields named Cents (units mix).
- Earned income deduction computed with Math.round on floats; 30% of net rounded rather than rounded up.
- 200% gross figure computed as limit x 200/130.

## documents/output/crossProgramQC.service.ts
- Cascade table claims SNAP is unearned income for TANF (45 CFR 260.31(b)(1)). SNAP is excluded as income for other programs (7 USC 2017(b)); this is wrong and would flag correct cases as errors. Other cascade cites (TANF to LIHEAP auto qualification, Medicaid to SNAP via 7 CFR 273.11(c)) unverified.
- PERM review "overdue" is sample date + 45 days: unsourced.
- Swallows query errors and returns empty arrays, hiding failures.

## quality-control/qc-capability.manifest.json
- A manifest that maps each named capability to implementation file, exported symbol, behavior test and parity fixture, with a contract version. Same idea would give qc-platform a rule coverage matrix: each rule record points at its test and fixture. Pattern worth copying; the 13 "model identities" are templated copies, not evidence of 13 working models.


---
# Addendum 8: administrative burden service, FNS-380 XML, claims, change reports, work requirements

## CORRECTION to Addendum 1
Addendum 1 says "no burden measurement exists in Replit". That was wrong. cases/determinations/adminBurdenReduction.service.ts (about 1,500 lines) is a burden measurement and reporting service. I had not walked cases/determinations when I wrote it.

## cases/determinations/adminBurdenReduction.service.ts
What it has:
- Tables: burden components (code, category, weight, measurement method, data source), assessments per case or application (documents required / submitted, contacts made, minutes spent, uncertainty score, staff courtesy rating, component scores), document requirement catalog (is_required, alternative accepted, verification method, simplification status, citation, burden weight, estimated minutes), uncertainty factor catalog, staff feedback (courtesy, helpfulness, clarity, wait minutes, issue resolved), equity metrics by demographic group with a disparity flag, and burden-reduction initiatives with expected versus computed reduction.
- Score: weighted average of component scores (0-10) using DB weights; level thresholds from config (defaults severe >= 7, high >= 5, moderate >= 3). Weights and thresholds are data, not code.
- DOC_INSUFFICIENCY component filled automatically: rejected document verifications / all verifications for the case, times 10.
- Initiative effect measured as before/after average burden score around the implementation date (computed reduction %, next to the expected figure).
- Step abandonment: per application step, abandoned / (completed + abandoned) from audit log events.
- First-submission acceptance rate per document type, requirement and program (ROW_NUMBER over case + requirement so only the first attempt counts), plus resubmission count, optionally by eligibility worker.
- Churn attribution: top burden driver of disenrolled cases.
- EO 14058 metrics: average burden hours and cost estimate by program.
Defects:
- Component weights, level thresholds (7/5/3) and the 0-10 scale are configuration with no stated source; estimated_minutes per document is an estimate with no method; "courtesy rating" mixes staff behaviour into a burden score.
- Many queries swallow errors and return empty results; DOC_INSUFFICIENCY lookup failure is silently ignored (empty catch).
- Assessments are filled in by a person or caller; nothing derives documents-requested-versus-needed from the case itself.
- Header cites 7 CFR 273.2 for "electronic verification reduces burden"; no real rule behind the score.
Take for qc-platform (design, not copy):
- First-submission acceptance rate by document type and requirement is the strongest measure here and needs only document-verification outcomes.
- Documents requested vs documents the rule actually required (requirement catalog with "alternative accepted"), per case, is the burden-in-QC measure I suggested in Addendum 1; this service confirms the catalog shape.
- Before/after initiative effect and equity disparity flag by group are useful if we have data; sample-size floor needed before flagging.
- Keep weights in rule records with tier and source; mark any unsourced weight tier 3.

## documents/extraction/fns380XmlService.ts (FNS-380-1 XML export)
Good:
- Zod validation of params and of every review before serialising; XML well-formedness check; fiscal-year/sample-month consistency (months 10-12 in FY-1, months 1-9 in FY); allowed FindingType set; batch ZIP for the 12 months of a fiscal year with an error placeholder file for a failing month and silent skip for a month with no reviews; XML escaping.
Defects:
- Asserts the element codes E01-E22 taxonomy as required content (invented). Requires an "ErrorCodeTaxonomy" section; I know of no such FNS section.
- Invented XML schema ("FNS-388-QC", QC_ACTIVE / QC_NEGATIVE, specVersion, SubmissionHeader). I know of no published FNS XML spec; it is the author's guess. Do not treat as the federal format.
- Cites a Federal Register notice fns.usda.gov/snap/fr-051826 (May 18, 2026) for contactEmail replacing SSN and new Sections E and F. Same unverified claim as before. Our own FNS-380 element check is the reference.
- Money as decimal strings; Math.random submission ids; FindingType values (overissuance / underissuance / no_error / not_participating) are not 380-1 codes.

## cases/determinations/assertHumanReviewer.ts
- Rejects any reviewer id that is not a UUID so sentinels like SYSTEM_RPA cannot be recorded as a human approval. Small, good. Cites APA s.554 and 7 CFR 273.10 loosely.

## cases/determinations/claimEstablishment.service.ts
Good: integer cents; pure but-for benefit function (testable without a DB) plus a thin wrapper that reads effective-dated deduction rows and fails closed (POLICY_DATA_MISSING) rather than using constants; claim category (agency error / client error / IPV) is chosen by a human, never auto-classified; status machine established -> demand letter issued -> repayment plan -> IPV referral; guards that the change report belongs to the same case.
Defects: but-for ignores medical deduction, dependent care, child support, shelter caps for elderly/disabled, and the benefit minimum; 30% rounded down (should round up); earned income taken from the snapshot only; $10 minimum installment cited to 273.18(e)(3) and a 30-day demand window (unsourced); 90-day hearing window repeated.

## cases/determinations/changeReport.service.ts
Good: FSM transition done before any write; fail-closed catch (case stays change_reported, report stays pending, error rethrown); pre and post household snapshots stored with the report; two independent adverse-action triggers; overdue list for supervisors.
Defects: SNAP change reports run through a Medicaid MAGI path (138% FPL decides approved/denied) — wrong program logic for SNAP; 10-day deadline as epoch seconds from submission; hitl verified only checks that some earlier review exists.

## cases/determinations/workRequirement.service.ts (ABAWD, rewritten since the earlier copy)
Better than abawdVerification: uses 80 hours a month; approved waivers require status approved + reviewed by + review date + active + within dates + county in scope; routing guard keeps Medicaid out of the SNAP path; ABAWD_MAX_AGE = 64 with H.R.1 s.10102 note; Medicaid s.4001 evaluated by a pure function with an effective-date gate (2027-01-01).
Defects: exemption list mixes real and invented categories and cites by sub-paragraph without checking (e.g. "PARENT_UNDER_14" described as responsible for a child under 18; "FOSTER_CARE_YOUTH under 26" and "VETERAN" described but unverified against P.L. 119-21); WORKING_80_HOURS / ENROLLED_EDUCATION listed as "exemptions" though they are compliance; $580 "130% FPL" threshold hardcoded and stale; months used is incremented once per call (not idempotent, double counts if run twice in a month); SWICA hours summed across two quarters compared with a monthly threshold; errors in audit and waiver lookups swallowed.

## Addendum 9 — qcThresholds.loader, gatedWorkflow, snapErrorPrediction (walk: determinations + prediction)

Files: quality-control/prediction/{qcThresholds.loader,snapErrorPrediction.service}.ts; cases/determinations/gatedWorkflow.service.ts.
Not promotable to tier 0/1. Nothing here is primary-checked.

### qcThresholds.loader.ts — GOOD pattern
- Missing parameter returns `null`; the caller skips the check and logs. Never a hardcoded fallback number. Same fail-closed stance as our `no_parameters` 409.
- Resolution: jurisdiction row, then 'US' default row, then null. Same shape as our office > state > federal.
- Money returned in cents. Defects: `Math.round(dollars*100)` from float dollars; `currentFiscalYear()` is calendar year, not federal FY (Oct 1); pct thresholds parsed with `parseInt`, which truncates fractions.

### gatedWorkflow.service.ts — gate sequencing for qc_review / supervisor_approval / worker_verification
GOOD (design from):
- Strict server-side gate order: a gate cannot complete until all prior gates are completed or skipped.
- A failed engine verification (UNSAT or error) blocks the gate, writes a supervisor-escalation audit row, and fails closed (`satisfied=false`).
- Override requires a non-empty reason. The worker who initiated a verification cannot complete its gates (SoD).
- Every transition, field confirmation and proof gets an HMAC'd audit row.
- Workflow and gate state is persisted in the DB, replacing an in-memory Map.
DEFECTS:
- `skipGate` comment says "supervisor role required", but no role check exists. Only a justification is required. It also does not verify the gate is current or prior gates are done.
- `returnGate` resets one gate only. Later completed gates stay completed, so a re-opened gate can be bypassed.
- `finalizeDetermination` sets `finalDetermination`/`finalNotes` on the in-memory state only. They are never persisted. It also never checks the caller's role.
- Audit writes are skipped silently when `isPersistentLoggingEnabled()` is false. A gate transition can succeed with no audit row. We must make audit write mandatory and transactional with the state change.
- No DB transaction around gate update + next-gate unlock + instance update + audit.
- `getWorkflowState` returns `updatedAt = createdAt`.
- Program detection by substring ("health" -> medicaid, "cash" -> tanf) is fragile. The code does throw rather than default, which is right.
- `enterGate` allows `gateIndex === 0` at any time, so a first gate can be re-entered after progress.
- The 8 QC gates (sampling, household, identity, income, expenses, calculation, error_finding, determination) are a reasonable shape for a review flow. Their CFR cites are UNVERIFIED: 275.11, 275.12 "Review findings", 275.13 "Review completion", 273.2(f)(1), 273.9(d), 273.10. Check against eCFR before use. Do not copy the cites.
- Compare with our HG gates and `transitions` before adopting anything. We already enforce order, SoD and human gates in config.

### snapErrorPrediction.service.ts (2,417 lines; regression-tree-style risk model)
- Header says "No state case database was imported". Yet comments claim "calibrated on MD QC FY2017-2023" and a 0.85 confidence prior "derived from Maryland SNAP QC research". Contradiction: fabricated assurance. A prior confidence of 0.85 is not evidence-based.
- ~35 additive factor weights (e.g. missedAppointmentsHigh 0.09, incomeVolatilitySevere 0.10) carry citations such as "Urban Institute (2020): variance > $500/mo", "CBPP (2021)", "APHSA (2018)", "FNS HB-310 §7.3", "FNS Compendium §III-4", "FNS OIG (2022)". None is verified. Treat as invented until sourced.
- Composite probability is additive and capped at 0.95. Band base 0.05/0.15/0.35 and leaf-mean thresholds $10/$30 are arbitrary.
- Defines its own taxonomy "SE01–SE07" mapped to the invented E01–E22 (see Addendum 8). Element multipliers 1.2/1.3/1.5 are guesses. `specRiskWeight` takes riskWeight from fns310Elements.service (a 0–30 scale; also unverified).
- Rolling-confidence "accuracy" window = 100 rows, min 30, clamped [0.50, 0.95]. On DB error it returns the 0.85 prior, which is a fail-OPEN confidence. Do not copy.
- GOOD patterns:
  - `isGovernedModelFor` requires an approved + active model row matching program, jurisdiction, version, artifact digest, implementation path and config revision id.
  - `caseIdentityMatchesRequestedModel` checks the requested program and jurisdiction against the stored case before predicting.
  - Unsupported program/jurisdiction returns `predictionStatus: 'unavailable'` with `unavailableReason` and `confidence: null`, never a SNAP result in disguise.
  - A non-finite prediction throws.
  - Per-jurisdiction config resolution: state override > global override > default.
  - Jurisdiction warning when a model trained on MD is applied elsewhere.
- Design implication for qc-platform: if we build risk scoring, (a) model identity/approval gate, (b) explicit unavailable state, (c) no confidence number without a measured calibration set, (d) every weight needs a tier-1 source or is labelled "heuristic, unvalidated" in the UI.

## Addendum 10 — incomeVerification, hitlReview, aptReporting, abawdTerminationSweep, workRequirementNotices, extraction/INDEX.md

Nothing promotable to tier 0/1. Legal claims below are flagged UNVERIFIED until checked on eCFR/statute.

### incomeVerification.service.ts — GOOD patterns
- Straight-through gate: electronic income match vs attested. Tolerance in integer basis points (`floor(|diff|*100_000/attested)`; 10% = 10_000 bps). No floats in the compare path.
- Every non-pass path routes to a human with an explicit reason code: `missing_context`, `adapter_unavailable`, `adapter_error`, `normalization_error`, `stub_verification`, `discrepancy`. A stub (unconfigured) source never auto-verifies. Same fail-closed rule as exParteRenewal (Addendum 4b).
- The logged discrepancy is bucketed, not exact (IRS Pub 1075 concern).
- DEFECTS: the 10% tolerance is a Medicaid/MAGI-style annual-AGI concept applied with a SNAP citation (273.2(f)(4)). SNAP verifies monthly gross income per source, not annual AGI. Tolerance comes from an env var, not a rule record. `getPendingVerifications` returns `[]`, `resolveVerification` returns `{resolved:true}`, and `getVerificationStats` returns zeros: stub methods that report success without doing anything (fabricated assurance).

### hitlReview.service.ts
- GOOD: `hasCompletedReview` is a precondition for the approved transition. It requires a completed review whose `completedBy` passes `assertHumanReviewer` (UUID, not a sentinel). The queue has an explicit stub-sources marker, so a reviewer sees which sources were stubs. Tenant is required on insert; no default tenant.
- DEFECTS:
  - `completeReview` never calls `assertHumanReviewer` itself, never checks the item is still pending, and never checks the reviewer's role or SoD.
  - Queue metadata is JSON parsed from a `notes` text column, and the stub marker is spliced into the `reason` string (`|STUB_SOURCES:`). Stringly-typed; should be columns.
  - ML feedback loop sets `predictionAccuracy` to 1.0 or 0.0 from the supervisor decision. That is circular and selection-biased: only held cases are labelled, so it measures reviewer agreement with the hold, not model accuracy. It then feeds the "rolling confidence" in Addendum 9. Do not copy.

### aptReporting.service.ts (application processing timeliness)
- INDEX.md calls APT "Active Participating Cases". It is application processing timeliness (expedited vs regular on-time rates). INDEX.md also expands CAPER as "Characteristics and Financial Circumstances of SNAP Households", which is not what CAPER means. Its citations (275.11, 275.12, 275.21, "FNS-388") are unverified. INDEX.md is not reliable.
- GOOD: thresholds (acceptable/warning/deficient, expedited/regular days, CAP due dates) come from state-option adoption rows. If no row exists it throws "manualReviewRequired"; no default numbers. Rate carries a Wilson score interval, a standard method.
- DEFECTS:
  - `if (ci.rate > 0)` guards the status logic, so a 0% on-time rate is classed "acceptable". Real bug.
  - Status uses the point estimate, not the interval bound.
  - Tenant filter falls back to `(1=1)` when the tenant is not a UUID. That is cross-tenant read: fail-open.
  - Escalation rules (2 consecutive quarters below deficient = immediate CAP) and CAP due dates (May 1 / Nov 1) are invented in code.
  - INSERT writes `state_code` while SELECT filters `jurisdiction_code`.
  - "On time" is created_at minus first-determination created_at in `EXTRACT(DAY ...)` (truncated days, not the regulatory clock from application date, no weekend/holiday handling, no expedited 7-day clock from the application's actual filing date).
  - Rates are floats.
  - OBBB liability block: state PER computed as corrected-queue error count / corrected count (wrong denominator; not the QC sample), `fns_national_threshold` default 0.06 conflates national rate with the 6% threshold, and issuance is a sum of current benefit_amount over active cases (one month, not the fiscal year). Combined with the wrong formula in Addendum 6, this output must not be used.

### abawdTerminationSweep.service.ts — GOOD transaction shape, bad preconditions
- GOOD: closure + audit row + supervisor alert in ONE transaction, with row lock and status re-check (idempotent). Closing goes through a controlled-amendment path with an immutable amendment record. Dedupe guard: no new notice while one is in flight.
- DEFECTS (compliance-critical):
  - The sweep closes the case when `effectiveDate <= CURRENT_DATE`. It never re-checks whether the household has since regained eligibility (worked or participated hours, exemption, good cause, new waiver area).
  - It never checks for a pending fair-hearing request (continued benefits, 273.15(k) — UNVERIFIED section).
  - It never checks for a human decision (contrast with exParteRenewal's "human decision" precondition). The notice is inserted as `SENT` with `dateMailed=NOW()` at creation, with no delivery or print-dispatch confirmation. The 10-day clock starts from insert, not mailing.
  - Uses server `CURRENT_DATE` and `setUTCDate+10`, so timezone-sensitive; the cutoff is not a local-date business-day rule.
  - Cites 273.13(a)(2) for a "10-day advance notice". UNVERIFIED: advance-notice section, length (10 vs the 15 days seen in fairHearingBase) and whether ABAWD time-limit loss needs an adverse action notice at all. Check 7 CFR 273.13 and 273.24 on eCFR.
  - The reason text says "3-of-36-month time limit". That is the old framing; P.L. 119-21 §10102 changed ABAWD rules (UNVERIFIED details).
- Design implication: a termination-style batch job must (a) re-evaluate current facts, (b) check hearing/continuation, (c) require delivery evidence, (d) run in one transaction with audit.

### workRequirementNotices.service.ts
- GOOD: DB-driven notice templates, sections, good-cause exception catalogue, fair-hearing content and per-language rows. A generation log records template id and language. A test exports `ABAWD_WORK_NOTICE_LABELS` so no stale age threshold can leak into labels (a nice regression-guard pattern).
- DEFECTS:
  - `generateAndStorePdf` hardcodes `resolvedNoticeType = 'ABAWD_WARNING'` for every work notice.
  - Placeholder fallbacks: `[Recipient Name]`, `[Date]`, default months-remaining `'3'`. A notice can go out with a literal placeholder or an invented count. It should refuse to render when a required variable is missing.
  - `monthsUsed ?? 0` silently renders "0 months used".
  - Template substitution is by regex on `[KEY]` with unescaped user-supplied customVariables (injection of text/brackets into notice body).
  - The min-10-day floor is enforced only for noticeType containing ABAWD_TERMINATION (string `includes`).
  - Comment cites "89 FR 5718, eff. July 4, 2025 ... ages 18–64; 65+ exempt per P.L. 119-21 §10102" — UNVERIFIED; check statute and the FNS implementation memo before using any age or effective date.
- Candidate design: notice renders must fail when any required template variable is missing, and must record the template version + variable values hash on the notice record.

## Addendum 11 — policy as-of + parameter resolver, SNAP benefit config, ABAWD verification/constants, national history

Files: engine/policy/{INDEX.md,policyAsOf.ts,programParameter.service.ts}; programs/snap/{snapBenefitConfig.service,abawdVerification.service}.ts; shared/abawdPolicyConstants.ts; quality-control/data/snapNationalHistory.ts.

### policyAsOf.ts — STRONG pattern, design from (compare with our asOf handling)
- `PolicyAsOf { asOfDate: 'YYYY-MM-DD', timeZone: IANA }`. Policy dates are calendar-date strings, never UTC instants, so a boundary date cannot slip across local midnight.
- Validator rejects malformed or non-calendar dates (Feb 30), unknown time zones and future dates (in that zone). `validateEffectiveDateRange` rejects missing effective date and expiration <= effective.
- `now` is injectable for deterministic boundary tests/replay. Determinations must pass the case clock; only reporting uses `currentPolicyAsOf()`.
- ACTION for qc-platform: audit our `asOf` use (rules, deadlines, tolerance by sample month). Adopt this value object and reject future/ill-formed dates at the API edge.

### programParameter.service.ts — STRONG pattern, matches our rule-record intent
- Resolver filters on status 'approved', not superseded, effective <= asOf, expires > asOf and > effective. Layer priority: municipal/city 4 > county 3 > state/territory/tribal 2 > federal 1.
- Result carries provenance: statutory citation, source publication, digest, URL, verbatim quote, retrieved-at, authority id, reviewed-by/at, approved-by/at, effective/expires, recorded-at, superseded-at. Closest thing in Replit to our tier model; no tier field though.
- Fail-closed wrappers: missing row throws DATABASE_CONFIG_ERROR; DB failure throws DATABASE_UNAVAILABLE; both say "manualReviewRequired". Unknown layer is logged and sorted last. Money in cents; percent in a separate column.
- Defects: the `fallbackCents`/`fallbackPercent` params are accepted but ignored (misleading); region filter lets any null-jurisdiction row count as federal; several siblings (program_rules TANF/SSI) ignore asOf.

### snapBenefitConfig.service.ts — DB-backed SNAP parameters
- GOOD: every getter uses the as-of window (`effective_date <= asOf AND (end_date IS NULL OR end_date > asOf) AND end_date > effective_date`, newest first). It never falls back to a historical fiscal-year value. A 12-month staleness check (`checkBenefitParamStaleness`) refuses binding adjudication on stale tables. This is the stale-parameter gate I already planned for `QcRules.context`.
- DEFECTS / hazards:
  - Mixed units: some getters return dollars (rounded from cents, dropping cents), SUA returns cents, gross/net income limits are "bps ÷ 100" but described as 1.30, earned-income rate is a whole percent ÷ 100. Four unit conventions in one file.
  - Standard deductions rebuilt from a JSON `conditions` column with several alias keys, requires >= 4 rows, uses a magic key 99 for "6+". Fragile.
  - The staleness check uses MAX(effective_date) over all rows, so one fresh row hides stale ones.
  - `fiscalYear: 'DATABASE_CURRENT'` loses the FY on the result.
  - TANF/SSI helpers use `program_rules WHERE is_active` with no as-of; SSI picks the year with `EXTRACT(YEAR)` (calendar, not federal FY).
  - Household > 8 allotment formula (`size-8 row + (n-8) × additional-person`) cites 273.10(e); UNVERIFIED which increment applies.

### abawdPolicyConstants.ts + abawdVerification.service.ts
- Single source of truth for 20 hrs/week, 80 hrs/month, and a DERIVED 240 hrs/quarter.
- DEFECT (substantive): compliance is monthly (80 hours averaged per month, per Replit's own cite 273.24(a)(1) — UNVERIFIED), not a quarterly total. A 240-hour quarterly sum can hide a month with zero hours. The quarterly SWICA look-back therefore cannot establish month-level compliance. A SWICA hit can support an exemption/compliance finding for a month only with month-level data; otherwise route to a human.
- SWICA wage records are treated as `hoursWorked`. Many state UI wage records carry wages only. Wage-based equivalent (min-wage × 20 hrs) is the alternative test; verify in 7 CFR 273.24.
- Routing: no adapter -> no_adapter; ADAPTER ERROR is also labelled 'no_adapter' (misleading); all-stub -> manual_review; mixed live+stub counts as live; EMPTY live result -> total 0 -> insufficient_hours. An empty match means "no record found", not "worked less than 80 hours". It must route to human, never negative.
- `confidenceScore` '1.0000'/'0.0000' is hard-coded (fabricated assurance). Audit write errors are swallowed.
- Orphan doc blocks: "Senior ABAWD Shield — 7 USC 2015(o)(3)(B)" describes 55–64 as EXEMPT, while workRequirementNotices / snapNationalHistory say ABAWD range is 18–64 after P.L. 119-21 §10102. Internal contradiction; the shield function has no body. Do not copy either claim until we read the statute.
- "FNS Handbook 501" cite is UNVERIFIED.

### engine/policy/INDEX.md
- Describes `rules/`, `rulesEngines/`, state adapters (UT, IN, MI, MD, PA, VA, CA, DC, NM), `zenRuleEngine/` (GoRules JDM decision tables), `governedRules/`, `publication/`, `monitoring/`, `simulation/`. Not yet read: `governedRules/`, `publication/`, `rules/`, `simulation/`, `monitoring/`.

### snapNationalHistory.ts (FY2013–FY2025 national PER + tolerance + HR1 tier fn)
- GOOD: comparability notes per year (methodology change, COVID waiver years set to null, FY2025 pending). `getHR1Tier`: >=10% -> 15%; 8–<10% -> 10%; 6–<8% -> 5%; <6% -> 0. Same tiers as our DRAFT cost-share file. Floats; no per-year rule record.
- SUSPECT DATA (verify each against FNS/FNA annual reports before any use):
  - FY2017 7.71, FY2018 7.35, FY2019 9.01. My recollection of published figures is lower (about 6.3 / 6.8 / 7.4). If the file is wrong, its "methodology change explains the FY2017 jump" story is invented.
  - FY2014–FY2016 all 3.66 and a FY2013 3.2 look partly copied.
  - Tolerance series $37…$46 (FY2013–19) and $48/$54/$56/$57/$58 (FY2022–26). Our tier-0 FY2026 $58 (PM 25-04) is the only checked one; the rest are tier-3 until sourced.
  - FY2022 11.54 / FY2023 11.68 / FY2024 10.93 match what I recall of the published numbers, but are not yet checked here.
- Wrong or odd cites: tolerance via "7 USC 2025(c)" and "7 CFR 275.21" (tolerance belongs in the 275 error-definition sections; check); "81 FR 87635" "FNS SNAP QC Final Rule"; "P.L. 116-127 §2301" as authority for QC sampling suspension; cost share cited to "§10104" (elsewhere "§2(b)" and "§10105" — three different cites in Replit for one provision). Treat all as UNVERIFIED.
- `CURRENT_NATIONAL_SNAP_PER = array[length-2]` is brittle (breaks when FY2025 is appended).
- Consistent with the Handbook/domain fact we hold: the agency is now FNA (renamed June 1, 2026), and FY2025 PER not yet published as of the file's date.

## Addendum 12 — engine/policy: rule governance, SNAP QC rules service, generated per-state SNAP rule files

Files: engine/policy/{racGoverningSources,snapLimitLookup}.ts; engine/policy/rules/{INDEX.md,snapQualityControlRules.service.ts}; engine/policy/governedRules/ (≈120 files; read ruleTypes + 20 SNAP files). `publication/` is empty.

### racGoverningSources.ts — STRONG pattern for our rule record (design from)
- A rule must have >= 1 governing source. Each source: `sourceIdentity` (unique within the rule), credential-free HTTPS `locator`, `authorityId`, `sha256:<64 hex>` digest, `citation`, `sourceType`, a controlled `role`, and a plain-language `roleExplanation` (>= 12 chars).
- Controlled roles: `establishes_requirement`, `implements_requirement`, `adds_or_changes_requirement`, `defines_procedure`, `interprets_requirement`, `authorizes_exception`.
- `snapshotDigest` = SHA-256 of a stable-key-ordered JSON of the draft (dates normalised), so a published rule version is content-addressed.
- Maps onto our tiers: tier 0/1 = a source with a digest and verbatim snippet; tier 3 = citation only. Candidate additions to `RuleRecord` (src/rules/types.ts): `sources[]` with role + explanation + digest, and a content digest per rule version. Compare with our existing `snippetHash` before adding anything.

### snapLimitLookup.service.ts
- Gross/net limits per household size as program_parameters keys (`snap_gross_monthly_limit_Nperson`). Defects: `pct ?? 130` invents a percent when null; `expires_at >= date` (inclusive) here vs `>` (exclusive) in programParameter/benefit config — inconsistent boundary; date derived via `toISOString()` (UTC) instead of PolicyAsOf; jurisdiction lower-cased.

### snapQualityControlRules.service.ts — "E01–E22" risk flags (the invented taxonomy)
- Mapped to claimed FNS-380 element numbers (e.g. E18 = 363, E19 = 364, E20 = 365, E21 = 366, E22 = 727). Our `settings/data/fns-380-1-codes.json` is the checked source; do not import this table.
- Flags are heuristic triggers, not rules: household size > 4 -> "E01"; any alien member -> "E02"; any student -> "E04"; unearned income > 0.5 × a per-state "high earner threshold" -> "E13"; "E22 Transitional benefits" fires on stale upload date (wrong concept; transitional benefits is a different provision, and `273.12(f)` cite looks wrong — UNVERIFIED).
- Hard-coded resource limits $2,750 / $4,250 (older values; I recall $3,000 / $4,500 for FY2025 — UNVERIFIED). Same stale-hardcode defect class that the DB-backed config was meant to remove. Scores weights 5–20 and blend 0.7/0.3 are invented. Float dollars.
- ABAWD flagged inside E03 when `abawdMonthsUsed >= 2` ("n/3 months") — pre-OBBBA framing.
- INDEX.md claim: "implements all 22 FNS-380 error categories ... per 7 CFR 273". False; FNS-380 has no 22-category taxonomy in our checked data.

### governedRules/ — generated per-state rule seeds (≈120 files)
- Naming like `ga-wa-co-nj-de-ma-nc-tn-az-<st>-snap(-variant-2).rules.ts`, `liheap-ccdf-*`, `state-energy-*`: one machine-generated rule per file. Shape `StateAxiom {id, jurisdictionCode, programCode, ruleName, description, eligibilityDomain, ruleType, z3Logic, statutoryCitation, effectiveDate}` — no source digest, snippet, tier, reviewer, or approval. `effectiveDate` is a constant `FY2026 = 2025-10-01` for all. Some state-energy files have no effective date at all.
- GOOD idea: integer cross-multiply (`100 × income ≤ N × FPL`) in the SMT form (ADR-006). No float percent.
- DEFECT (legal): the "variant-2" files assert "net income ≤ 100% FPL" as an eligibility test "even under BBCE" for GA, NJ, WA, CO, DE (likely all). Under BBCE (7 CFR 273.2(j)(2)) categorically eligible households are not subject to the gross/net income or resource tests, so this rule would deny eligible households. Cite 273.10(e)(1)(ii) is unverified. Also, a gross-income test applied without the elderly/disabled exemption (which has no gross test) is wrong.
- Claimed state BBCE gross limits (all UNVERIFIED; check against the USDA BBCE state table, not these files):

| State | Replit claim | Note |
|---|---|---|
| AZ | BBCE 185% | plausible |
| CA | BBCE 200% | plausible; cite "7 CCR § 63-502.11" looks wrong (CA uses CDSS MPP) |
| CO | BBCE 200% | plausible |
| DC | BBCE 200% | plausible |
| DE | BBCE 200% | plausible |
| MA | BBCE 200% | plausible |
| MI | BBCE 200% | plausible; cite 7 CFR 273.9(e)(11)(i) wrong topic |
| NJ | BBCE 185% | plausible |
| NM | BBCE 165% | check |
| VA | BBCE 200% | check |
| WA | BBCE 200% | plausible |
| GA | "no BBCE, 130%" | I recall GA has BBCE (130%) — likely wrong |
| NC | "no BBCE, 130%" | I recall NC has BBCE (200%) — likely wrong |
| TN | "no BBCE, 130%" | check |
| IN | 130% | check |
| UT | 130% | check |

- Federal SNAP citations in these files (273.9(a), 273.10(e)(1)(i)/(ii), 7 USC 2014(c)/(e)) are used inconsistently for the same tests; the state-level cites (A.A.C., 106 CMR, WAC, 10 CCR 2506-1, 16 Del. Admin. Code, MCL 400.106d, NMAC 8.139.120.10, 22VAC40-295-40, 465 IAC 2-4.1-12, R986-100-241) are unchecked.
- Use for qc-platform: only as a LIST OF STATES TO RESEARCH. Our state-option layer should be sourced from the USDA state options reports / state policy manuals, tier 1 only after check.

---

## Addendum 13 — QC statistical reports, role/program matrix, benefit-calculation types

Coverage: read `quality-control/review/{qcStatisticalReport.service,roleProgramAccess.service,qcReportSerializer}.ts` and `engine/z3/benefitCalculation/benefitCalculationTypes.ts`. **Not read:** `jawnBenefitCalculationEngine.service.ts` (over the ~100 KB read limit; open question, not an absence claim).

### qcStatisticalReport.service.ts ("FNS-810 Payment Accuracy" / "FNS-811 QC Review Summary")
**Good**
- `decimalToCents` converts decimal strings to cents with pure integer string handling (but truncates past 2 decimals and drops the sign — fix both if adopted).
- Half-open `[start, end)` reporting windows.
- Tenant scoping via joins; active vs negative case split.
- Per-case proof id and CFR citation carried onto the case record.
- CSV via csv-stringify (RFC 4180); new columns appended so existing indices don't shift.

**Defects (do not copy)**
- "Payment accuracy" = (reviewed − error) / reviewed — a case count with no tolerance ($58 FY2026) and no dollar weighting. That is not the PER.
- `dollarAccuracyRateBps` uses the reviewed sample's allotments only, not state issuance; no sample weights; no federal re-review regression adjustment.
- Income-discrepancy variance from `qc_income_entries` is added on top of BAR `benefit_variance` (probable double count); below-tolerance variances are included.
- `deriveErrorCause` maps element-code ranges (100–199 client, 200–399 income/resource, 400–499 deduction, else agency). Invented. Real responsibility/nature come from the FNS-380 coded variables (use `settings/data/fns-380-1-codes.json`).
- Error-type buckets from substring matches on `qc_audit_log.action_category`.
- Precedence between BAR `determination_match` and `is_payment_error` undefined.
- BAR LATERAL join takes the latest completed BAR created inside the window.
- Rates default to 10000 bps with no data — fabricated assurance.
- Form names/citations (810/811, FNSQC-TH-2023, 275.14) unverified; my recollection is FNS-248/247 for the SNAP QC statistical reports. **Verify.**

**Design implication:** our PER/accuracy module must apply tolerance, use dollar-weighted issuance, follow the 7 CFR 275.23 sampling/regression structure (verify text), and return "not computable" instead of 100% when there is no data.

### roleProgramAccess.service.ts
- Hardcoded role→program matrix, levels view < process < approve < admin; per-role `requiresAuditLog` / `requiresZ3Proof` / `requiresSupervisorApproval`; jurisdiction restrictions; `security_admin` has empty programAccess (least privilege — keep this idea); VITA preparer cannot QR own return; hearing-officer/ALJ roles (APA §554 separation).
- **Defect:** `canAccessProgram` uses `>=`, so admin passes an "approve" check — breaks SoD. `qc_reviewer` holds `process` with no independence-from-eligibility constraint.
- Citations contrived/unverified: COMAR 07.03.16, "7 CFR 272.15 / FNS 3508", "42 CFR 431.12" for supervisor approval, 7 CFR 272.4 for worker qualifications.
- Cross-enrollment suggestions use vague "often qualifies" reasons.
- Our `TenantConfigSchema` (humanGates, roleExclusions, separationOfDuties, invariants) is stronger. Only adopt: per-role audit requirement flags and explicit least-privilege admin roles.

### benefitCalculationTypes.ts
- `HouseholdParams`/`HouseholdInput` use float dollars; only adult/child counts (no per-member age/disability); `BenefitResultSource` = live | fixture | native | skipped.
- Medicaid §4001 community-engagement fields (80 hrs/month, `primaryAdultAge`, `medicaidMonthlyHours` default 0 = conservative pending).
- It is a cross-program simulator, not a QC recalculation. Nothing here to promote.

### Open items from this addendum
- Read `jawnBenefitCalculationEngine.service.ts` (needs user to open on Replit site, or a chunked route).
- Verify FNS-248/247 vs 810/811 and 275.23 formula against official text.

---

## Addendum 14 — Corrective action plans (quality-control/cap/*)

Files read: `correctiveActionPlan.service.ts`, `capOverdueSweep.service.ts`, `capAutoFlagSweep.service.ts`.

**Legal premise is wrong / unverified (high priority)**
- The code says "7 CFR 275.16: states with SNAP error rate ≥ 6% must submit a CAP; $10,000/case sanctions." I do not recognise that. As I recall, 7 CFR 275.16 covers corrective action planning generally (state-agency-initiated, with FNS-required action when a state is out of compliance), and the liability/"6%" structure lives in 275.23 and 7 USC 2025(c). The "$10,000/case" figure looks invented. **Do not encode any of this until checked against the eCFR text.** Treat the 6% trigger and 90-day deadline as unverified tier-2/3.
- `CAP_DEADLINE_DAYS = 90`, `FNS_ERROR_RATE_THRESHOLD = 0.06`, target = threshold − 0.005 are all constants with no source.

**The trigger measures the wrong thing (same class as the statistical report)**
- `getRollingErrorRate` = `error_reports` rows not resolved / all rows in the last 6 months, from a PER-auditor scan. That is a case-count over detected anomalies, not the federal payment error rate (tolerance-based, dollar-weighted, sample-weighted, fiscal-year). Comparing it to 6% is meaningless; a CAP trigger must take the official/estimated PER from the QC sample.
- Fiscal year is `new Date().getFullYear()` (calendar year) — wrong; FY starts Oct 1 (note `getMetrics` does it right, so the file is internally inconsistent).
- Jurisdiction filter falls back to comparing `jurisdiction_id` with a state code string.
- Server-clock `new Date()` throughout; `setMonth(-6)` month-end rolling issues.

**Patterns worth keeping**
- Tenant predicate on every by-id read/write (IDOR guard), with docs explaining why.
- Idempotent alerts: last-sent timestamps on the row, 24h re-alert window, one audit entry per notice, `waitForPersistence: true` on the overdue/approaching audit calls.
- Approaching window (14 days) and escalation tiers (overdue >30 days = urgent) are a reasonable *internal* SLA model — as configurable office-level deadline rules, not federal ones.
- Soft-withdraw instead of delete, with reason kept; hard delete limited to drafts.
- XML export with HMAC integrity stamp — idea only (see defects).
- Auto-creates a **draft** only; a human must complete and submit (good: no system submission).

**Defects**
- `auto-flag` audit failure is swallowed (`logger.warn`) — audit silently skipped on the one event that creates a regulatory record. (Overdue sweep does the right thing; inconsistent.)
- HMAC key falls back to `ENCRYPTION_KEY` (key reuse) and, if neither is set, exports an empty HMAC with only a log warning — fail-open integrity. Also an HMAC with a shared symmetric key is not a signature an external party can verify.
- `<FNS_CAP_Submission xmlns="urn:usda:fns:snap:cap:v1">` — invented schema/namespace presented as an FNS format. Fabricated assurance.
- `updateStatus` has no state machine: any string status, any transition (draft→approved, closed→draft). Approver can equal submitter; no SoD, no role check at service layer, no required reason. `approved_by` set from the caller without a separation-from-submitter check.
- `close` accepts an arbitrary `finalErrorRate`; closure doesn't verify action items are complete.
- `create` takes `jurisdictionCode`, `fiscalYear`, rates as floats (`toFixed(4)` strings stored in numeric columns) — percent-as-decimal-string, unit mixed with bps elsewhere.
- Capnumber uses `Date.now().slice(-6)` — collision-prone and not sequential.
- Email recipient "role names" don't match their own comments ("program_admin" roles resolve to `supervisor`); recipients' display names are hardcoded ("QC Supervisor", "Program Director"); the BAR eligibility-worker reminder template is reused for a CAP notice with `caseId = capNumber` and `checkpointName` stuffed with a label — template misuse.
- Email-not-configured is swallowed and the sweep still stamps `...AlertSentAt`, so the alert is recorded as sent when nothing was delivered.
- Overdue sweep runs per tenant but the auto-flag sweep skips tenants whose `jurisdictionCode.length > 2`.

**Design implications for qc-platform**
- Model a CAP as a workflow object (draft → submitted → approved → in-progress → closed/withdrawn) using our gates/transition engine, with SoD (preparer ≠ approver), reason on return, and the audit entry inside the same transaction.
- Trigger from the real estimated PER plus configured (verified) threshold rules; deadlines from rule records, not constants. Keep the *office*-level SLA reminder idea (approaching/overdue with idempotent stamps).
- Record "notification attempted / delivered / not configured" distinctly instead of stamping sent.
- Don't invent an FNS XML schema; if an export is needed, define our own labelled format and sign with a dedicated key.

---

## Addendum 15 — Risk engine, risk scorer, alert dispatcher (quality-control/hitl, alerts)

Files read: `hitl/unifiedRiskEngine.service.ts`, `hitl/riskScorer.service.ts`, `alerts/qcAlertDispatcher.service.ts`.

**Strong pattern: evidence contract before scoring (`validateRiskEvidence`)**
- Before any score, requires identity (jurisdiction, program), a structured application object, finite numerics, real booleans (not truthy), a valid `submittedAt`, household size ≥ 1. Missing/invalid → `riskAvailable:false`, `manualReviewRequired:true`, reason code, and **never "low risk"**. Comment states it outright: "defaults such as 0, false, today's date, or an empty object are not evidence."
- Adopt for qc-platform: a "sample-readiness"/"computation-readiness" check on a case (all inputs needed for recalculation present and typed) that returns reason codes and blocks the gate rather than defaulting to zero.
- Then the code undermines itself: after validating, it rebuilds `CaseRiskData` with `Number(x || 0)` and `Boolean(...)`, re-introducing the defaults it just rejected.

**Defects**
- `riskScore:1, riskBand:'critical'` returned for missing evidence — conflates "unknown" with "highest risk" in the score field (use a separate state; don't invent a number).
- `shouldBlockForHITL` hardcodes `blocked = false` ("informational only") while the caller still contains a full "HITL gate triggered — short-circuiting" branch and an audit event `UNIFIED_RISK_SCAN_HITL_BLOCK`; the branch is dead code that still produces a synthetic Z3 trace claiming `attempted:true` and an "OBBBA §2003" citation for a solver that never ran. Fabricated assurance.
- "attempted:true" is also set when the Z3 call throws.
- Score bands 25/50/75 and QC-review trigger 75, PER-queue 40, Z3 at 50: invented thresholds, no calibration source.
- `pqaAuditorService.scanForPaymentErrors({limit:1})` then looks for this case in a one-item result — can never reliably find it.
- Audit failures are caught and logged (audit silently skipped) in both paths.
- Money fields (`earnedIncome`, `benefitAmount`, `shelterCost`) are floats.
- `riskScorer`: `AA_TO_FNS310_MAP` maps invented "AA" categories to element codes (e.g. 311 shelter, 230 work requirement, 400/410/420 "procedural"); some codes don't match the FNS-380-1 element list in `settings/data/fns-380-1-codes.json`. Header cites "Handbook 310 (October 2024)" — superseded.
- Tier-1 weight default `10`, severity default 1.0, `Math.min(100, round(weight*severity))`; overall score is a mean of per-element scores, so more elements lower the score. `variance_detected = false` and `requiresHitlReview = false` hardcoded. DB lookup failures fall back silently to default weight 10 (fail-open). `qc_state_risk_coefficients` multipliers are a state-by-element table with no provenance.
- Prior-year weight fallback logs a warning but still scores (fail-soft).
- `qcAlertDispatcher`: in-memory per-process cooldown map (lost on restart, wrong across instances); webhook URL silently skipped if unset; threshold default 10; message text only. Measures "unlabeled rows outside the labeling window" (ML label hygiene) — not relevant to us.

**Pattern notes**
- Two-level weight lookup (federal default `US` → state row) with active flag and FY: same layering idea as our rule resolution; ours has provenance and tiers, theirs doesn't.
- Risk scores should be advisory and *explain which fields drove them*; no score may be used for adverse action or sampling exclusion (QC sampling must be random per 7 CFR 275.11–.12 — **verify**; a risk-targeted sample would be a federal compliance problem, so any predictive "risk" in qc-platform must be restricted to prioritising *state-level pre-/post-review of cases already sampled or agency-side prevention*, never selecting the QC sample).

**Design implication**
- Keep `evidence-contract → reason-coded unavailable` as a first-class type in our domain layer.
- No numeric score for "unavailable".
- Predictive scoring needs a separately governed model record (identity, approval, data lineage) — the `isGovernedModelFor` pattern from Addendum 9.

---

## Addendum 16 — Model governance, fairness, calibration, improper-payment data (quality-control/prediction, data)

Files read: `prediction/{modelPromotion.gates,modelIdentityRegistry,deriveErrorDirection,qcWeightCalibration.service}.ts`, `fairnessAnalysis.service.ts` (first ~140 lines + grep of the rest; 1,906 lines), `data/programImproperPayments.ts` (51 KB). **Not read:** `driftDetection.service.ts` (over 100 KB limit), the 12 program `*ErrorPrediction` services other than SNAP, `ml/`, `schema/`.

### Strong patterns
- **`evaluateModelPromotionGates`** — pure function returning `{approved, reasons[]}`: accuracy ≥ minimum (finite-checked), reviewer ≠ trainer, non-empty reason, fairness evidence present with ≥20 samples and risk level low/moderate, drift green with ≥1 labelled observation. Missing evidence = fail, with plain-language reasons. Directly reusable shape for our human gates ("pure gate evaluator returns reasons").
- **`modelIdentityRegistry`** — identities (program, version, **artifact digest**, implementation path) live in code; "a database row can activate an identity but cannot invent a version or digest." Good principle: DB activates, code (or signed manifest) defines.
- **`deriveErrorDirection`** — pure function (overpayment / underpayment / mixed / unknown from top-N element flags, `unknown` when no evidence). Fine, and the direction-of-error concept is useful: FNS-380-1 coded variables already carry it for sampled cases.
- Fairness report design: aggregate-only output, supervisor+ access, outcome-coverage reporting, "insufficient_data" as a risk level, strata declared as data (`PROGRAM_FAIRNESS_STRATA`).

### Defects
- **Model registry digests are decoration** — hex digests with no code computing/verifying them in what I read; the version names claim calibration sources ("giannella_fns_cart", "perm_2022_2023", "acf_2022_2023") that I cannot confirm. Ties to Addendum 9 finding (header says no state case DB imported).
- **Promotion thresholds are weak**: fairness minimum n = 20; drift "green" with 1 observation; `minimumAccuracy` is accuracy (not precision/recall/AUC) on an imbalanced outcome.
- **Fairness**: applies the EEOC four-fifths rule (29 CFR 1607, an *employment selection* guideline) to risk-flag rates; uses `min rate / max rate` of *high-risk flag* rates, so a group flagged **more** is the "affected" one but the ratio is framed like a selection rate. Proxies are crude (income tier, housing instability, "disability proxy", "ethnicity proxy"); one stratum is county FIPS ("race-proxy fix"). Several statutory cites per program (42 USC 8624(b)(2), PHL Code § 19-1301, 7 CFR 292.2, 20 CFR 416.202) unchecked; "OMB M-24-10 §4" has since been replaced by newer OMB AI memos — check currency.
- **Weight calibration** (`qcWeightCalibration`): the "labels" come from `prediction_history.actual_outcome`, i.e. outcomes of cases the model itself routed to review (selection bias + circular feedback). Computes mean element probability *given error* then normalises — that is not calibration of anything. Bayesian smoothing uses `nErrors` (not `nLabeled`) as the weight on data though the doc says `n_labeled`; `N_PRIOR=50`, `MIN_SAMPLES=30` arbitrary. Element codes are invented per program (L01…, S01…, E01–E06, M01–M10) — same invented taxonomy as Addendum 12.
- A nightly job rewrites model weights with no gate: calibration writes through `upsertProgramConfig` directly, bypassing the promotion gates above (governance bypass).

### programImproperPayments.ts (reference data)
- DB is authoritative; static file is seed/fallback — duplicate source of truth.
- Header gives sensible **methodology caveats** (SNAP QC PER is dollar-weighted from a state sample; OMB PIIA estimate is a different measure; rates are not comparable across programs; TANF/LIHEAP have no rate; Section 8 unable to estimate). Keep that "not comparable" framing in any cross-program view.
- SNAP rows to **verify against the FNS PER tables the user uploaded/will upload**:
  - FY2024 national PER **10.93%** (over 9.26 / under 1.67) — matches my recollection of the FNS release (June 2025). Tolerance "$56 FY2024, $57 FY2025" — plausible, unverified; FY2026 $58 is already tier 0 in our rules.
  - FY2023 national PER shown as **9.84% (8.41/1.43)**, tolerance "$54" — conflicts with my recollection (FY2023 ≈ 11.7%, FY2022 ≈ 11.5%). The note "10.93% is the highest in FY2022–FY2024" would therefore be wrong. Treat the FY2023 row as suspect; do not use.
  - "44 of 53 jurisdictions exceeded 6.0%" — unverified.
  - Cost-share tiers (≥10% → 15%; 8–<10% → 10%; 6–<8% → 5%; <6% → 0%; FY2028) — same as our `snap-cost-share-DRAFT.json`; cited as P.L. 119-21 §10104 here but §10105 and "§2(b)" elsewhere. Section number still unverified.
  - Report URL on `fns-prod.azureedge.us`; the agency is now FNA, so URLs drift.
- Nothing promotable to tier 0/1 from this file; use only as a checklist of numbers to look up in the primary PDFs.

### Design implications
- Adopt: pure promotion-gate evaluator shape; "DB activates, code/manifest defines identity"; `insufficient_data` as an explicit state; aggregate-only fairness output.
- Require any predictive model in qc-platform to be advisory, registered with verified lineage, evaluated on a held-out sample (not on its own routed cases), and to pass the gate *before* any weight change takes effect.
- Fairness checks should be defined on **error-finding and review-burden rates by group**, with a statistical test and minimum-n rule documented in a rule record — not the employment four-fifths rule by default.

---

## Addendum 17 — FNS-380 XML export, FNS-380 element spec, fair-hearing & notice delivery (documents/extraction, communications/notices)

Files read: `documents/extraction/fns380XmlService.ts` (full), `fns310Elements.service.ts` (first ~60 lines + grep of the 1,988-line file), `communications/notices/{fairHearing.service,noticeDeliveryAuthorization}.ts`. **Not read:** the rest of `fns310Elements.service.ts` (nature-code tables, interventions), `caperAptReporting`, `noticeGeneration`, `lepTagline`, `printDispatch`, `renewalReminder`, `acaReferralNotices`, `noticeStorage`, `noticeIssuedHandler`.

### Verified externally this segment: the May 18, 2026 Federal Register notice is real
- 91 FR 28549 (FR doc 2026-09935), "Worksheet for Quality Control Reviews", OMB 0584-0074, **reinstatement with revision of an expired collection**; comments closed July 17, 2026 (Docket FNS-2026-0430). Sources: [FNA copy](https://www.fna.usda.gov/snap/fr-051826), [Federal Register](https://www.federalregister.gov/documents/2026/05/18/2026-09935/agency-information-collection-activities-proposed-collection-comment-request-supplemental-nutrition).
- Proposed FNS-380 changes (all confirmed by the notice text): Section A row for categorical-eligibility conferment type; Section C SSN field replaced by an email address field; **new Section E** (case review narrative summary); worksheet narrative renumbered **Section F**; bold sub-headers removed; element 212 clarified to include non-substantial lottery/gambling winnings; **new 214** (substantial lottery/gambling winnings), **362** (homeless shelter deduction), **540** (missing reports), **542** (expired certification periods). Burden 414,216 hours (+8,220).
- **Caveat:** this is a *proposed* collection notice. Replit's code treats the changes as in force ("FY2026 additions"). We must not: keep the form version/effective date on the rule record and gate use on OMB approval of the final form. Our `fns-380-1-codes.json` (user-uploaded FNS-380-1, 05-19, OMB 0584-0299) already contains 212/214/362/540/542 and already notes the renewal; it doesn't have Section C email / Section E / Section F (those belong to the FNS-380 worksheet, a different form from the 380-1 schedule). Note Replit blurs the two forms (380 worksheet 0584-0074 vs 380-1 schedule 0584-0299).
- Action: add Section A conferment-type row, Section C email, Section E/F narrative fields as *optional/pending-OMB* worksheet fields in our case model; no SSN on the face sheet.

### fns380XmlService.ts
**Good**
- zod input schemas (state code, FY, `MM/YYYY`); schema-validate every review *before* serialising; validate the generated XML (well-formed, required sections, formats) *after*; batch ZIP with `.error.txt` placeholders for months that fail and silent skip only when "no data" (distinct `noData` flag).
- Federal FY month handling (Oct–Dec in FY−1, Jan–Sep in FY) with a validator that checks the sample month falls in the FY window.
- Escapes XML; decimals as strings in; consistent `Y/N/U` flags.

**Defects**
- **The XML is invented.** `FNS380Submission`, `specVersion="FNS-380-1"`, `system="FNS-388-QC"`, "FNS-388 QC Data Collection System §3.1/§3.2", `ReportType QC_ACTIVE|QC_NEGATIVE`, and the `ErrorCodeTaxonomy` of **E01–E22** (the invented taxonomy from Addendum 12) are not FNS formats I can verify. FNS's state QC data entry runs through its own system (the SNAP QC system, `snapqcs.fns.usda.gov`); I do not know of a published XML schema. Presenting this as "electronic federal submission" is fabricated assurance. Don't copy; if we need an export, define a neutral, labelled export and map to FNS's real input spec once we have it.
- `ALLOWED_FINDING_TYPES` ('overissuance', 'underissuance', 'no_error', 'not_participating') are invented; the real values come from the coded variables (disposition/findings codes already in our JSON).
- Money handled with `parseFloat(...).toFixed(2)`; totals summed as floats; null → `'0.00'` (missing amount rendered as zero — fabricated value).
- Submission id from `Date.now()` + `Math.random()` (not unique-safe, not auditable); no persisted submission record, no transmission status, no human approval before generation.
- Heads-up on privacy: `HOHName` and contact email in clear in the export; no access control in this layer.
- Only active cases (`QC_ACTIVE` hardcoded) though "QC_NEGATIVE" is listed.
- N+1 queries per review (two selects each) inside `Promise.all`.
- XML validation by regex string matching rather than schema.

### fns310Elements.service.ts (spec table)
- Has a per-element spec: group (100/200/300/500-800), name, CFR cite, error type, over/under-issuance flags, `riskWeight` (invented), allowed nature codes with an explicit `unverified: true` marker on any code not traced to the FNS-380-1 document, and an "interventions" map by nature code. The "unverified marker on unsourced values" pattern is good and matches our tiering.
- Its element list includes **110 Age, 111 Student Status, 130, 140, 150, 151, 160–165** … — I previously decided element 110 is not on the 380-1 (our JSON drops it); this file also says "the FNS-380 form has no 400-series elements" while the earlier risk scorer maps to 400/410/420. Internal inconsistency; our uploaded form is the authority.
- CFR cites per element are plausible (212 → 273.8(c); 214 → 273.11(r); 362 → 273.9(d)(6)(i); 540 → 273.12; 542 → 273.14) but **unverified** — queue for eCFR check before using as rule citations.
- Not read in full: could mine its nature-code→intervention table as a *draft* corrective-action suggestion list (tier 2 at best).

### fairHearing.service.ts — high-value legal checks needed
- Claims: 7 CFR 273.15 "Aid Paid Pending": benefits continue at prior level when a hearing is requested before the effective date; household may waive in writing; **hearing request window 90 days** "from the date of the adverse action NOTICE" (comment says a previous implementation wrongly anchored to the effective date), cited as `273.15(i)`; adverse notice effective date = issue date + 10 days (cites 273.13).
- From memory: SNAP households have up to 90 days to request a fair hearing (273.15(g)); continued benefits apply when the request is made within the advance-notice period (273.15(k)); adverse-action notice normally 10 days (273.13(a)). The paragraph letters (`(i)`, `(b)`, `(k)`) are inconsistent in the code. **Verify against eCFR before encoding any of it** — this goes directly into our deadlines/transition rules (build-order item 2).
- Good: single guard `requireNoBenefitFreeze(caseId)` that every benefit-reduction path must call; freeze record with docket id, who/when, opt-out requires written consent flag; state transitions via the case lifecycle service.
- Defects: `resolveHearingDocket`/`recordOptOut` update by `docketId` only (no tenant predicate, no status precondition, no SoD, idempotence); freeze row and lifecycle transition aren't in one transaction; "Z3 proof trace ids" are random strings (`Z3-FREEZE-<nanoid>`) with no solver run behind them — fabricated assurance; notice dates use server `new Date()` and `setDate` (DST/timezone); "grade-6 explanation" is generated by a neural helper from raw UNSAT core text (no human template review); `contactInfo` placeholder "State XX Benefits Office"; `hearingRights` text is hardcoded English.

### noticeDeliveryAuthorization.ts — strong pattern
- `canDeliverNotice(status)` is true **only** for persisted `APPROVED`; "the caller's in-memory record is not an authorization source."
- `assertTranslationReviewReady(requested, delivered)` — an applicant-facing notice may not silently fall back to English; non-English delivery needs an approved human-reviewed translation or it throws `NOTICE_TRANSLATION_REVIEW_REQUIRED`.
- Adopt both as pure gate functions in our notice/finding-letter flow (plain-language + language-access thread of the user's request).

### Design implications for qc-platform
- Keep the FNS-380 data model tied to the uploaded form versions, with an explicit `formVersion`, `ombControlNumber`, `ombExpiration`, and `status: current | proposed-revision`; treat proposed changes as optional fields until OMB approves.
- Export: don't claim an FNS XML schema; produce a clearly-labelled review packet, with money as integer cents and missing as null/"not recorded" (never 0).
- Add to the deadlines work: fair-hearing request window, continued-benefit precondition, and adverse-notice period — all tier-0 only after eCFR verification.

---

## Addendum 18 — Claims, change reporting, case lifecycle (cases/determinations)

Files read: `claimEstablishment.service.ts`, `changeReport.service.ts`, `lifecycleAuthorization.ts`, `caseMachine.ts`. **Not read yet:** `models/CaseLifecycleModel.ts` (the real transition authority), `caseLifecycle.service.ts`, `workRequirement.service.ts`, `svesSOLQIClearance`, `rpaNoTouch`, `conformalPrediction*`, `caseOwnership`, `caseDelegations`, `callCenter`, `appointment`, `ebtTheftClaim`, `communityPartnerCertification`.

### claimEstablishment.service.ts (7 CFR 273.18 claims)
**Good**
- Human classification mandate: the AE/IHE/IPV category is supplied by a worker and persisted verbatim; the service never auto-classifies fraud.
- Pure `computeButForBenefitFromParams` separated from DB lookup; integer cents; full budget trace stored with the claim; policy values date-bounded (`effectiveDate ≤ reportedAt < endDate`) and **fail closed** (`POLICY_DATA_MISSING`, `TFP_MAX_NOT_FOUND`) with no hardcoded fallback.
- Status guards on each step (established → demand_letter_issued → repayment_plan_active | referred_for_ipv); case-ownership check for the change report; IPV referral requires category = IPV.
- Demand-letter payload as structured data (amount in cents, period, options, appeal rights, due date, contact, IPV notice only when IPV).

**Defects / legal items to verify**
- **But-for budget is incomplete**: only 20% earned-income deduction, standard deduction, and an excess-shelter deduction with the cap applied to *everyone* (cap doesn't apply to elderly/disabled households); no SUA/utilities, dependent care, medical (elderly/disabled), child support, homeless shelter, BBCE, minimum benefit, gross/net income tests. Not a basis for claim computation or for QC recalculation. Our `src/domain/calc.ts` already does more — keep ours.
- `Math.floor` on the 30% household contribution: I recall the rule rounds the contribution **up** to the next whole dollar (273.10(e)(2)(ii)(A)). Check our calc.ts rounding and verify against eCFR; this is a one-dollar-per-case error source if wrong.
- Rule for unreported earned income in claims (no 20% deduction on the untimely-reported portion — 273.18(c)(1)(ii)) is not modelled. **Verify.**
- Constants to verify: $10 minimum installment cited as 273.18(e)(3); 30-day payment window; "90 days to request a hearing from the demand notice" cited as 273.15; claim-period start/end rules (12-month limits, 6-year look-back) are not implemented — claim period is a caller-supplied string.
- Steps are separate unguarded `UPDATE ... WHERE id` statements (no tenant predicate, no transaction, no row lock → double issue/double referral possible), no SoD, and the claim write doesn't audit-log in the same transaction.
- `dueDate` from server `new Date()` + 30 days; amounts as `(cents/100).toFixed(2)` strings in payload (fine for display).
- Claims are downstream of QC (QC-found overissuances flow to state claims), not part of QC review; low priority for us except the demand/appeal rights rule data.

### changeReport.service.ts — wrong program logic
- **SNAP change reporting decides case status with Medicaid MAGI.** `processChangeReport` runs `parseMagiHousehold` + `calculateMagi` and sets the case to `approved`/`denied` by `isEligibleAt138Pct` (42 CFR 435.603). That is Medicaid logic applied to a SNAP case; SNAP eligibility on a reported change is gross/net income tests, reporting-system rules, and benefit recalculation. Same class as "SNAP-as-TANF income" in earlier addenda. Do not use.
- "10-day adverse action window" cited to 273.12(c)(1) conflates three different clocks: the household's duty to report (varies by reporting system: simplified reporting, change reporting, 10th-of-month, etc.), the agency's duty to act on a reported change (10 days), and the advance-notice period before reduction (10 days, 273.13). Our deadlines module must keep these separate (verify each against eCFR).
- Defaults that fail open: `isCitizen ?? true`, `isPregnant:false`, missing member → synthetic head-of-household with `isTaxFiler:true`, income 0; "household_size_change added" inserts a **placeholder member**; "removed" drops the last array element regardless of who left; age by `/365.25`.
- Float arithmetic at boundaries (`Math.round(amount*52)`, `parseFloat(benefit)*100`).
- Good bits: fail-closed catch (case stays `change_reported`, report returns to `pending`, error rethrown); FSM pre-validation before any write; pre/post snapshot objects stored for audit; `SUPERVISOR_REVIEW_HOLD` blocks transitions; 'hitlVerified' flag required to return to `approved`.
- `hitlVerified` is computed as "any completed review exists for this case, ever" (not for this change) and then overridden inside `transitionCase` with `hitlVerified: toState === 'approved'` — the check is effectively bypassed (the caller's value is replaced by true).

### lifecycleAuthorization.ts / caseMachine.ts — good pattern
- `assertLifecycleCommandAuthorized`: rejects empty actor; tenant must be null or non-empty; **tenantless transitions only for actor ids starting `system`**; comment states the DB is the final enforcement boundary and this module only rejects malformed commands early. Adopt (pure guard + DB as backstop).
- `caseMachine.ts` is an explicit "compatibility boundary" with **no transition graph**: `CaseLifecycleModel` is the sole authority; unsupported legacy vocabulary is "unavailable rather than guessed". Good architecture note: one transition authority, thin adapters. (Lifecycle states seen: draft, submitted, active, flagged, under_review, determined, redetermination_due, pending_notice, appeal, closed, expired — generic, not QC-specific; ours are QC stages.)

### Design implications for qc-platform
- Keep claims/appeals as *linked records* off a finding, with: human classification, fail-closed date-bounded parameters, status machine with preconditions, single transaction + audit.
- Never reuse an eligibility engine from another program to decide SNAP outcomes; cross-program simulation must be labelled and kept out of QC recalculation.
- Single transition authority + thin adapters; command-provenance guard (actor/tenant/system) in front of every transition.

---

## Addendum 19 — ABAWD work-requirement service, SVES/SOLQI clearance (cases/determinations)

Files read: `workRequirement.service.ts` (full), `svesSOLQIClearance.service.ts` (full).

### workRequirement.service.ts (ABAWD + Medicaid §4001)
**Good**
- **Routing guard**: `checkWorkRequirementStatus` throws if `programCode === 'MEDICAID'` ("distinct statutes… do not mix") and Medicaid §4001 is a separate **pure** function `calculateMedicaidWorkHoursStatus` with explicit effective-date gate (2027-01-01), age band 19–64, exemption list. Pure/deterministic, status message built from facts. Good shape.
- **Waiver usability** is a governed check: FNS-approved authority type, `fns_approval_status='approved'`, `review_status='reviewed'` with reviewer + timestamp, active, date-bounded, geographic scope (county) — then a separate `isUsableAbawdTimeLimitWaiver` predicate. Adopt: an ABAWD waiver is data with provenance + human review, never a boolean.
- SWICA used as **evidence before self-attestation**, with stub detection (`wageRecordFound` is true only for live, non-stub records) and the evidence asserted as a durable fact with citation.
- `ABAWD_MAX_AGE = 64` as a named constant tied to P.L. 119-21 §10102 (matches my recollection: ages 18–64; this contradicts the "Senior Shield 55+" docs in Addendum 11).

**Defects / policy to verify (feeds the ABAWD research task)**
- **Exemption list looks pre-P.L. 119-21.** It includes veteran, homeless, former foster youth ("under 26") as ABAWD exemptions; as I recall, P.L. 119-21 §10102 removed the veteran / homeless / former-foster-youth exemptions and added a new one for American Indians/Alaska Natives (Indian, Urban Indian, California Indian). Also the dependent-child threshold changed from under 18 to under 14, which the code label ("Parent under 14") hints at but its policy text still says "dependent child under 18". **Verify against 7 CFR 273.24 as amended and the P.L. text / FNS implementation memo; treat the current service as outdated.**
- `incomeThreshold130Fpl = 580` ("130% FPL for 1 person") used to mark someone COMPLIANT. There is no ABAWD income-threshold compliance path; 130% FPL is the gross income eligibility test. Wrong logic and wrong number (hardcoded).
- Counting is wrong/non-idempotent: `updateTimeLimitCountdown` increments `months_used_in_period` **every time it is called** (no month key), ignores exemptions at the month level, doesn't model the 36-month fixed/rolling period start, 'countable month' vs 'month with a waiver', or the one-time three-month reinstatement/ "fill-the-gap" rules.
- Status ladder is order-dependent: partial hours → AT_RISK **before** the time-limit check, so a person at 3/3 months with 40 hours is "at risk", not terminated-eligible; time-limit branch only reached when hours = 0.
- SWICA: sums hours across the previous *and* current quarter and compares to the **monthly** 80-hour requirement; a wage record also sets `isSubjectToWorkRequirement=false` (that's "meeting," not "exempt"). SWICA exposes wages/quarters, rarely hours — same mismatch as Addendum 11.
- Fail-open defaults: `getConfig` catch returns defaults (80 hrs, 3/36, $580); DB nulls coalesce to defaults; audit logging swallowed (`catch (_e) {}`); `reportWorkHours` / `recordExemption` return `success:false` with a message on any error and no rethrow.
- `reportWorkHours` inserts into `state_code` but selects by `jurisdiction_code` — schema column inconsistency; `hours` unvalidated (negative/NaN); no cap on self-reported hours; `verificationMethod` only `self_reported | document_upload`.
- Exemption policy references are inconsistent and mostly wrong paragraph letters (e.g., (b)(2) "physically or mentally unfit", (b)(8) veteran, (c) "caretaker of incapacitated person"); I believe the exemptions are in 273.24(c) and the work requirement in (a)/(b). **Do not copy any cite.**
- `exemption_end_date > NOW()` mixes timestamp semantics with date-only policy dates; server clock.
- "Next review 12 months" default and the medically-frail "exemption" being a stored boolean — real determination requires a verification and review date by rule.

### svesSOLQIClearance.service.ts — fabricated assurance risk
- **Returns synthetic data as `success: true`** whenever live credentials are missing, `SVES_STUB_MODE` is anything but `'false'` (stub is the **default**), the circuit breaker is open, or the live call fails. The synthetic payload includes `rsdiMonthlyAmount: 1234.00`, `citizenshipVerified: true`, `citizenshipStatus: 'citizen'`, `isDeceased:false`. A `stub:true` flag and `stubReason` are set, but every caller must remember to check them; one miss = a fabricated "verified citizen" in a case. Our rule: **never fabricate data in the service layer**; unavailable = typed `unavailable` result, never a plausible payload.
- Over-verification risk score is invented (+3 for `all` queries, etc.); recommendations are canned text. The legal basis stated ("P.L. 119-21 §10104: mandated for high-error-rate states — SVES/SOLQI must run against live endpoints") I cannot confirm. Cites 42 USC 1320b-7 and 7 CFR 273.2(f)(4) (verification of income by IEVS) — plausible but unchecked.
- Full SSN passed in request objects, fetched over `X-API-Key` header with a static key; in-memory circuit breaker (per process); retry with exponential backoff and 30s timeout (reasonable defaults, but not configurable per environment beyond env vars).
- Audit rows are written only when persistent logging is enabled; `entryHash` HMAC covers only (user, action, resource, id, timestamp) — not the response; a second "PBIF_SAVE_VERIFICATION" row hashes a summary with plain SHA-256 (no key). Failures swallowed.
- Possible useful idea: split the two SSA queries and make the *need* for each explicit (`assessClearanceNeeds` maps verification type → query), which supports the "reduce verification burden" theme — but QC does not run these queries; it verifies what the agency should have found.

### Design implications
- ABAWD (build-order item for the rules library): model as tier-0/1 rule records with effective dates *before/after* P.L. 119-21 (age band, dependent-child threshold, exemption set, waiver criteria, 3-in-36 counting, reinstatement), each verified against the CFR/FNS memo. Do not import anything from Replit.
- Evidence-from-data-matches: stub/unavailable must propagate as a first-class state through the finding (cannot support "verified").

---

## Addendum 20 — CaseLifecycleModel (cases/determinations/models)

File read: `CaseLifecycleModel.ts` (full). Not read: `CaseLifecycleModel.contract.test.ts`, `caseLifecycle.service.ts` (persistence side).

**Strong pattern (closest thing to what we need)**
- Pure TypeScript FSM, **zero infrastructure imports**; one adjacency map (`VALID_TRANSITIONS`); `requestTransition(from, to, ctx)` returns `{newState, events, auditFact}` and throws `InvalidCaseTransitionError` *before* any write; persistence is the caller's job. Audit payload built from the transition (action label, workflow stage, compliance framework, from/to, actor, reason).
- **Preconditions live in the pure layer**: transition to `approved` requires `hitlVerified === true` *and* a positive finite benefit amount; "writers MUST call requestTransition; read-only affordances use `isValidCaseTransition`/`validCaseTargets`".
- Fair-hearing track as a strict chain (requested → scheduled → held → decided → approved|closed), and one *legacy-to-canonical* adapter ("missing mappings are unavailable, not inferred") so there is exactly one transition authority. A contract test file exists.
- Matches our `workflow`/`humanGates` design; the useful additions to consider: (a) typed domain events emitted on every transition, (b) audit facts generated from the transition rather than hand-written at call sites, (c) a read-only "valid targets" helper for UI affordances.

**Defects**
- Hearing track cannot be left except by completion: no withdrawal, dismissal, abandonment, or remand state; and `hearing_requested` is reachable only from `approved`/`denied` (not from `suspended`, `sanctioned`, `pending_notice`, etc.), so a hearing right is lost for those statuses. Real fair-hearing process has withdrawal/dismissal; also "continued benefits" interplay isn't in the graph (it's in `fairHearing.service`).
- `hitlVerified` is a **boolean the caller supplies** — the model cannot verify it. Combined with Addendum 18 (`hitlVerified: toState === 'approved'` hardcoded in changeReport), the guard is satisfiable by any caller. In our design the gate should require a reference to a persisted human decision record (who/when/role), validated against SoD rules, not a flag.
- Approval requires `benefitAmount > 0` in **float dollars** — blocks legitimate $0-benefit determinations (eligible, benefit computed as zero) and violates integer-cents. The comment shows the reason: a machine-learning feature depends on a column — a modelling concern leaking into the state machine.
- States mix program-agnostic and SNAP-specific vocab (45 CFR 155.315 is ACA/Marketplace, cited alongside 7 CFR 273.10); `sanctioned`, `suspended` have no exit paths with notice/hearing preconditions; `closed → submitted` reopen only.
- `NoticeIssued` event says it "starts the 10-day aid-paid-pending appeal clock per 273.15" — conflates the 10-day advance-notice period (273.13) with the 90-day hearing-request period and the continued-benefits trigger (all unverified, see Addendum 17).
- `resolveLegacyNextState` reverse-maps the target by `Object.entries(...).find` — ambiguous when two legacy states map to one canonical state (e.g., `flagged` and others). Dead `_CLOSEABLE_FROM` constant.
- Timestamps inside `buildDomainEvent` use `new Date()` (impure in an otherwise pure module — inject a clock).

**Design implications**
- Compare with `src/workflow` / transition code: add (a) injected clock, (b) event + audit-fact generation from one function, (c) decision-record-reference preconditions for human gates.
- QC case states are a different lifecycle (sample → assign → review → supervisor → arbitration/regional → federal re-review → close); don't import these eligibility states.

---

## Addendum 21 — compliance/notices/plainLanguageCompliance, compliance/audit/auditLog, compliance/INDEX, quality-control/schema/qcPer.schema.ts

**Coverage:** `plainLanguageCompliance.service.ts`, `auditLog.service.ts`, `compliance/INDEX.md`, and `qcPer.schema.ts` (1,978 lines; table list + `qc_reviews`, `qc_income_entries`, `qc_data_questions` read in full; remaining tables skimmed by name only).

### plainLanguageCompliance.service
**Good (design from)**
- Audit rows persist metrics + SHA-256 `content_hash` of the audited text, so a later reader can prove which text was scored.
- Target grade comes from a policy-catalog entry (PL-001, default 6.0) rather than a constant in code; jargon dictionary resolves tenant-first, then global.
- User testing recorded as data (participants, comprehension result), not asserted.
- `simplifyText` falls back to dictionary-only when the LLM call fails (degrades visibly rather than failing the notice).

**Defects**
- Jargon regex is built from unescaped dictionary terms (regex injection / broken match on terms containing `.`, `(`, `$`).
- Syllable counter is naive (vowel-group heuristic) → grade scores drift; any "complex word >3 syllables" metric inherits that error.
- Passive-voice detector is a regex heuristic with a hard 20% limit (PL-003); limit has no cited source.
- A single jargon hit makes the whole audit non-compliant (binary), so the pass/fail signal is dominated by one term.
- Notes sanitiser strips characters rather than escaping (loses content).
- `updateUserTest` has no tenant predicate (IDOR) — contrast the CAP service, which does guard.
- Cites 42 CFR 431.206 (Medicaid fair-hearing notice) for the PLAIN Act (Public Law 111-274) — wrong authority.
- English-only readability; no per-language path although LEP taglines exist elsewhere.

**Design implication:** if we add a notice plain-language check, store metric + content hash + policy id/version with each result; treat readability as advisory (never a gate on adverse-action notices), tier-2 until the standard itself is sourced.

### auditLog.service
**Good**
- `AUDIT_HMAC_KEY` mandatory: throws if absent (fixes the CAP service's fallback to the encryption key / empty HMAC — Addendum 14).
- PII sanitised before persist; tenant resolved server-side; optional `waitForPersistence` / `throwOnPersistenceFailure`.

**Defects**
- Default is fire-and-forget; the audited action can succeed while its audit row is lost.
- Audit silently skipped when `isPersistentLoggingEnabled()` is false (fail-open).
- No hash chain (prev_hash) → not tamper-evident; deletion/reorder undetectable.
- HMAC covers only `userId|action|resource|resourceId|timestamp` — details/changes are unprotected, so content can be altered without invalidating the MAC.
- The `createdAt` used in the MAC is generated in app code, separately from the DB-set time.
- Security events kept in an in-memory array (lost on restart, per-instance).
- `logRequest` drops entries by status/path filter.

**Design implication (our audit):** write audit in the same transaction as the state change; chain `prev_hash`; MAC over a canonical serialisation of the full record; refuse to start without the key; DB-assigned timestamp only. Check our existing audit table against this list.

### compliance/INDEX.md
Directory map only: audit, dsa, notices, pii, reporting, research, security, terminology, legalHold, generated. No rules content.

### qcPer.schema.ts (QC data model)
Tables: per_review_queue, per_audit_logs, per_correction_deadlines, per_priority_thresholds, per_error_type_mappings, qc_verification_standards, error_reports, remediation_actions, eligibility_review_nudges, fns_error_reports, fns310_error_elements, fns310_negative_reviews, fns310_field_procedures, fns310_arbitration, fns310_sampling, bar_reviews, ptig_error_analysis, review_samples, reviewer_feedback, **qc_reviews**, **qc_income_entries**, **qc_data_questions**, qc_audit_log, per_consistency_checks, per_duplicate_claims, per_income_verifications, per_perm_samples, per_configurations, qualifying_activity_logs, corrective_action_plans, cap_action_items, apt_reports, qc_arithmetic_computation, qc_error_elements, qc_error_patterns, qc_state_risk_coefficients.

**Useful structure (compare with FNS-380 / 380-1 items):**
- `qc_reviews`: review_number; sample_month and selection_month as `MM/YYYY` varchar; `federal_fiscal_year`; `snap_result` (positive/negative); finding_type; agency vs sample vs corrected gross/net income and allotment; `variance_amount`; FPL 130/200 comparisons; assigned reviewer + supervisor; `program_code` default SNAP.
- `qc_income_entries`: per-element lines with agency / sample / corrected amount, three prior months, verification method, `is_discrepant`, and a per-variance `nature_code` (380-1 item 13).
- `qc_data_questions`: agency / sample / corrected response per question code.
- `fns310_arbitration`, `fns310_negative_reviews`, `fns310_sampling`: tables exist for arbitration, negative (denial/closure) reviews and sampling — worth reading for field lists.

**Defects**
- Money is `decimal(10,2)` dollars everywhere (not integer cents); dates stored as `MM/YYYY` strings.
- Z3 columns (`z3_proof_id`, `z3_verification_result` SAT/UNSAT, `z3_violation_trace`) on every review — fabricated-assurance risk (Addendum 15).
- Case review keyed `caseId` integer FK, with household name and size denormalised as a snapshot (fine) but no snapshot of the benefit determination inputs.
- `contactEmail`, `sectionECaseNarrative`, `sectionFWorksheetNarrative` columns implement the May 2026 *proposed* FNS-380 revision as if in force (see Addendum 17 / FR notice; only proposed until OMB approval).
- JIRA stub columns on a QC table (integration leakage).
- `qc_state_risk_coefficients` and `qc_error_patterns` feed the risk scoring that Addendum 15 says must remain advisory.

**Nothing here is promotable to tier 0/1.** Table list is a checklist for comparing our case/review schema against FNS-380 worksheet items and the 310 arbitration/negative-review workflow.

---

## Addendum 22 — engine/z3 (port + skip counter), compliance/notices (citationRegistry, complianceRules), compliance/security (exception expiry)

**Coverage:** `PolicyVerificationPort.ts`, `z3SkipCounter.ts`, `citationRegistry.service.ts`, `complianceRules.service.ts`, `securityExceptionExpiry.service.ts`. Listed but NOT yet read: z3Solver.service, z3SolverAdapter, z3WorkerPool, generateSmtLib, z3ParserBranches, jurisdictionRules/, ruleExtraction, policyAssistant/policyManualQuery, per-program rule files (chip, lifeline, nslp, section8, summerEbt, wic), amiMicrosimulation, embeddings; notices: adaCompliance, jargonTerms, noticeVault, proofExplainer(+Hook).

### PolicyVerificationPort
- Hexagonal port (verify / getApprovedRules / runBenefitGuardrail) — good seam, lets a solver be swapped or absent.
- **Defects:** `Z3VerificationResult` has `sat` AND `unsat` booleans (both can be true/false — should be one enum incl. `unknown`/`timeout`); `proof: string` and `confidence: number` imply assurance the contract can't back; `HouseholdParams.income: number` is float dollars; `FormalRule.z3Expression` is free text with `effectiveDate: Date` (not date-bounded by ISO date, no source tier/digest).

### z3SkipCounter
- **Good (pattern):** a rule the engine cannot evaluate is *recorded, alerted, persisted, and acknowledgeable* (operator ack with who/when) rather than silently dropped; bounded in-memory log; cooldown on alerts; lazy imports so unit tests need no DB.
- **Defect (critical class):** the skip itself is **fail-open** — a rule whose pattern isn't recognised is skipped and the determination still proceeds; the alert is advisory. Header admits "incorrect determinations may result." Our evaluator must instead throw on unknown op/arity (already on the hardening list, #76) and mark the result `unavailable`.
- Persistence and Slack are fire-and-forget with swallowed errors; alert rate-limited per process (1/hr) so the second distinct skipped rule within an hour is never alerted.
- Cites 7 CFR 273.2(f) loosely (that paragraph is the verification/processing provisions).

### citationRegistry
- **Good:** citations are data (`program_jurisdiction_citations`: program, jurisdiction, notice_type, priority, is_override, is_active, code_url, source_type) with specific-before-general cascade (exact notice type → GENERAL → federal floor); ordered by priority so state rows beat federal; admin override without deploy.
- **Defects:** DB failure silently falls back to an in-process table (could show a stale citation on a legal notice; no staleness/verification metadata); no tier/verification/as-of on a citation; orderBy `isOverride asc` puts non-overrides first (overrides should win — likely inverted); `resolveNoticeCitationsFromDb` uppercases program without `normalizeProgramCode` (inconsistent with the other two); N+1 in `resolveCitationsBulk` despite its docstring ("single DB query").
- **Design implication:** our rule records already carry citation + tier; a notice builder should take citations from approved rule records only (no free-text fallback), and fail closed if none.

### complianceRules.service
- Thin CRUD: list/delete rules, list/acknowledge/resolve violations. Tag `@control(7CFR/273.15)` is decorative.
- **Defects:** hard `DELETE` of compliance rules (no soft delete/audit); raw SQL with no tenant predicate on violations list/ack/resolve (cross-tenant read/write); `acknowledge`/`resolve` take any id with no state precondition (can re-resolve, no SoD between who raised and who resolves); `LIMIT 100` with no paging; notice history read from `auditLogs` by free-text action strings (`NOTICE_SENT`, `notice_sent` — two spellings).

### securityExceptionExpiry
- **Good (pattern):** time-boxed accepted-risk register (owner, issueRef, rationale, expiresOn, addedOn); warning windows with catch-up semantics; dedup keyed (advisory, window) and **only recorded if a channel actually delivered** (the right fix for the "stamped sent when email not configured" defect in CAP alerts, Addendum 14); soft-archive of orphaned dedup rows with partial unique index.
- **Defects:** day diff via `Math.floor` on UTC midnights (OK) but uses server clock; unescaped HTML interpolation in the email body (stored-injection if the JSON is edited); exceptions live in a repo file read with `process.cwd()`; `loadExceptions` returns `[]` on read/parse failure → an expired-exception register that can't be read looks like "nothing expiring" (fail-open; the code does guard pruning but not alerting).
- **Design implication:** the same "accepted deviation with expiry + owner" shape fits our rule-record lifecycle (a tier-2 value allowed only until `reviewBy` date); worth reusing for stale-parameter gating (12-month staleness gate on the engineering list).

**Nothing promotable to tier 0/1.** New reusable patterns: (a) unevaluable-rule register with operator acknowledgement, (b) dedup recorded only after confirmed delivery, (c) citation cascade specific→general→federal floor as data, (d) time-boxed accepted exceptions.
