# qc-platform: Technical North Star (target-state specification)

Date: 2026-10-07; built-state items corrected 2026-10-20 from the code. Status: draft for Graham's review. Basis: verified federal rules, scope/MARKET_AND_PEERS.md, RESEARCH_LEDGER.md, REQUIREMENTS_TO_CODE.md, GRAND_SYNTHESIS.md, synthesis/01-04, the code in qc-platform as of this date. Nothing here is opinion: each requirement has a source and a verification method. Anything I could not source is in section 12 and was not assumed.

## 1. Definition

One white-label product that runs the SNAP quality-control review cycle (7 CFR 275, FNS Handbook 310) for a state agency and adds predictive analytics, deployed beside an eligibility system (sidecar) or inside it (embedded). One codebase; per-agency configuration only. It reads from the eligibility system and never writes back.

Target outcome in measurable terms: a state's QC unit can sample, review, determine, clear, dispute, and transmit every case for a fiscal year inside the platform, inside the 115-day clock, with every computation reproducible from stored inputs and every decision attributable to a named human.

## 2. Regulatory spine (verified; each is a hard requirement)

| Rule                                                                                      | Source                | Platform obligation                                                                              |
| ----------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| Review each sampled case; compute FNS-380 lines 1-34                                      | Handbook 310, FNS-380 | FNS-380 calculation; reproducible from inputs                                                    |
| Error counts only if strictly greater than tolerance (FY2025 $57, FY2026 $58, FY2027 $59) | PM 25-04, 26-05       | tolerance is a dated parameter; FY2027 $59 (PM 26-05) read from the FNA page, not yet signed off |
| Finalize and transmit within 115 days of end of sample month                              | 7 CFR 275.21(b)(2)    | deadline calculator, not a display field                                                         |
| Arbitration: 20 calendar days                                                             | Handbook Ch.14        | dispute workflow with clock                                                                      |
| Hearing request window 90 days                                                            | 7 CFR 273.15(g)       | notice templates; not the 10-day continuation window                                             |
| Cost share by PER: <6% 0; 6-7.99% 5%; 8-9.99% 10%; >=10% 15%; FFY2028; delay if >13.34%   | H.R.1 section 10105   | cost-share simulator on agency PER                                                               |
| FY2025 national PER 10.62%                                                                | FNS                   | benchmark data, cited                                                                            |
| 30% net income rounding is a state option, identical allotment either way                 | 273.10(e)(2)(ii)(A)   | agency option, tested for equivalence                                                            |
| Homeless deduction subtracted from net income, excludes excess shelter                    | 273.9(d)(6)(i)        | in calc; actual-cost option NOT modelled                                                         |
| FY2027 COLA values                                                                        | USDA memo             | loaded, verified                                                                                 |
| Reporting through SNAP-QCS; FNS-380-1 53 elements                                         | FNS                   | export module; layout unverified                                                                 |

## 3. Actors and permissions

State QC reviewer, QC supervisor (restored; clearance authority), second-party reviewer, QC director, state eligibility liaison, federal re-reviewer (read/respond role), system admin, auditor (read-only), API client (intake only). Permissions are data: role x action x office scope. Separation of duties SOD-1..3 and human-only gates HG-1..6 are enforced in the permission checks, not in the UI. Step-up MFA on clearance, transmission, rule publication, model promotion.

## 4. Logical architecture

1. **Agency config** (zod, validated at boot): identity, offices, fiscal parameters, options, branding. No customer names hard-coded in code or UI.
2. **Intake adapter**: POST /api/intake with intake:write key; batch file import (CSV/JSON) for states without an API; schema versioned. Idempotent by (agency, case ref, sample month).
3. **Sampling module** (7 CFR 275.11): stratified monthly draw from the state's frame, seeded and reproducible, with a stored frame hash and a stored seed. Active and negative strata. Partly built: server/domain/sampling.ts does the 275.11 sample-size and weighted-rate math and sample_service.ts stores frames, plans and sample lists (test/sampling.test.ts, 9 tests). The platform loads the list the agency draws. A platform-run draw (random start, interval, stored frame hash) is not built and 7 CFR 275.11(a)(4) does not require it unless the agency's FNS-approved sampling plan names the platform as its draw method.
4. **Case service**: lifecycle Assigned, Field work, Determination, File assembly, Supervisory review, Cleared, Released (server/domain/stages.ts); transitions guarded by permission checks; each transition audited.
5. **Calculation and validation rules**: calc.ts (lines 1-34), variance and Item 8 codes, finding validation against Handbook code tables. Pure functions, no DB access, parameters injected by effective date.
6. **Deadline calculator (built, backend: server/domain/deadlines.ts; 11 tests)**: computes the 115-day disposition date, days late, and the 20-day arbitration window (Handbook 310 ch.14: starts the day after the regional letter is received, reduced by days of late disposition, extended past weekends and federal/state holidays). Not yet built: per-case deadline fields in the case summary, persisted alerts, agency-defined internal clocks.
7. **Dispute and arbitration module**: federal re-review differences, state response, evidence packet, arbitrator decision, clock. Built 2026-10-09: server/domain/disputes.ts, 9 routes in server/routes/disputes.ts, test/disputes.test.ts (9 tests).
8. **CAP module**: state machine (trigger, draft, approve, submit, monitor, close), trigger from agency PER vs the 6% threshold only after the 275.16 definition is verified. Partly built: server/domain/corrective_actions.ts has the state machine and routes (5 tests). The trigger from agency PER is not built.
9. **Comparison II / FNS-245 and FNS-74A/B**: Comparison II logic is built in calc.ts (test/comparison2.test.ts, 11 tests). FNS-245 and FNS-74A/B are not built; layouts unverified.
10. **Document management**: case file assembly, checklist per element, evidence packets built in-house. Parsing adapter optional, off by default.
11. **Analytics service**: extra check list (routes in server/routes/second_look.ts, screens second_look_list.tsx and second_look_case_panel.tsx, back-test, fairness and publish code; training on real labelled data not confirmed), drift, fairness, cost-share what-if (costshare.ts, cost_scenarios.ts). See section 7.
12. **Reporting/export**: SNAP-QCS variable-length export, internal dashboards, PER by stratum with confidence interval.
13. **Audit service**: SHA-256 hash-chained log, DB trigger blocks update/delete, verifiable by a chain-verify job.
14. **Auth**: PBKDF2-HMAC-SHA-512 passwords (break-glass and demo only, per auth.localSignIn), TOTP, recovery codes, WebAuthn, OIDC; SAML (test/saml.verify.test.ts; no live check against a real provider yet); sessions, CSRF header, API keys.
15. **Notice templates and delivery**: templates with translation_status (machine_draft or human_reviewed with reviewer and date); plain-language lint at runtime.
16. **Front end**: React/Vite/Tailwind/shadcn built into public/. HOLD: no redesign until Graham sends updated screens. WCAG 2.1 AA audit pending approval.

Deployment: sidecar (own database, reads via intake) or embedded (OIDC/SAML into the host). Database: PGlite now; target a new, separate Neon Postgres. Hosting decided later.

## 5. Data contracts (minimum)

- **Case**: agency, case ref, sample month, stratum, household size, program flags, income and deduction inputs (typed, bounded), source system timestamp, intake hash.
- **Computation record**: inputs snapshot, parameter set id (with effective date and source), outputs for lines 1-34, calculation version, computed_at. Recomputing from the snapshot must reproduce outputs byte for byte.
- **Finding**: element, nature, agency/client responsibility, variance amount, Item 8 code, evidence refs, reviewer, validation result.
- **Parameter cell**: key, value, effective_date, expires_at, source_url, quote, verified (default false), verified_by, verified_at. No literal "approved" seeds.
- **Decision/gate record**: gate id, actor, role, MFA step-up evidence, timestamp, reason.
- **Prediction record**: agency, case, as_of, model id/version, score or `unavailable`, band, drivers, provenance label (`unvalidated_prior` until labelled data supports otherwise).

## 6. Rules as data

Every federal and state parameter lives in a dated, sourced table. Engine reads by as-of date. A parameter without a primary source renders an `unverified` badge and blocks transmission if it affects a determination. Publication of a parameter change is maker-checker (different humans, step-up MFA, snapshot digest, replay of the test corpus before activation). State options (BBCE, resource limits, SUA, rounding) are one versioned table with a source per cell.

## 7. Predictive analytics (what is allowed to ship)

- Output is a prioritisation aid for reviewer attention, never a finding. No score appears in a determination.
- A failed or low-data prediction returns `unavailable`, never `low`.
- Model labels come from federal QC findings and arbitration results, not from a state queue flag.
- Retraining: agency-scoped, hold-out evaluated, fairness measured within strata, approved by a different human than the trainer, promoted through the gate. Reporting samples used requires proof weights changed.
- Thresholds from synthetic cases are not calibration and are labelled as such.
- Estimates carry uncertainty (sampling variance of PER from the regression estimator, per Handbook method; formula to be verified before implementation).
- Current state: the earlier hand-weighted screen was deleted (commit 803ed08). Its rebuild on the Giannella snap_qc v2.7.0 rule lists is partly done (slices 1 to 5, services only; no routes or screens; no back-test against QC outcomes). Predictions are labelled `unvalidated_prior`.

## 8. Human-in-the-loop

Gates HG-1..6 are human-only: determination, supervisory review, dispute response, CAP approval, rule/parameter publication, model promotion. The API refuses these actions for API keys and for machine-generated drafts. Machine drafts (translation, document extraction, text suggestions) enter a review queue and carry provenance until a named person signs.

## 9. Integration surface

Inbound: intake API, batch import, OIDC/SAML. Outbound: SNAP-QCS export, evidence packet PDF, optional notice delivery adapter. Adapters (document parser, translation, SMS/email, error monitoring) are off by default, agency-enabled, and must not send PII to a vendor without a recorded customer decision. Inbound surface list for eligibility-system vendors: applications, documents, notices, hearings, work requirements, EBT claims (from the JAWN route inventory), used only to define what the extract must carry.

## 10. Non-functional requirements

Agency isolation on every query and every job. No customer-visible state names other than the agency's own (no Maryland in shared surfaces). Reproducible computation. Audit completeness (every state change, every read of case PII by role). Accessibility WCAG 2.1 AA. Plain-language notices (grade-level lint plus a meaning-preservation check). Backup and restore target set at hosting decision. Security checks deferred by instruction; not claimed.

## 11. Acceptance criteria and verification (what counts as done)

| Capability                     | Done when                                                          | Verification                                  | Status 2026-10-22                                                                                                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Calc lines 1-34                | Golden cases from Handbook/FNS examples reproduce; boundaries pass | calc tests (87) + primary-source checks       | Built, tested; earned-income 20% rounding unsourced                                                                                                                                                                                                                                        |
| Variance/findings              | Code tables enforced; Item 8 per Handbook                          | variance (25) + findings (44)                 | Built                                                                                                                                                                                                                                                                                      |
| Policy/gates                   | Every gate and SoD rule has allow and deny tests                   | policy tests (51)                             | Built                                                                                                                                                                                                                                                                                      |
| Extra check list               | Output labelled; unavailable path tested                           | screen tests (see docs/SECOND_LOOK_DESIGN.md) | Partly built: services, routes and two screens exist; back-test, fairness and publish code exist; training on real labelled data not confirmed                                                                                                                                             |
| Auth, audit, agency            | Login, MFA, chain verify, agency isolation tested                  | api/auth/workflow tests (15)                  | Built; SAML has a test, no live provider check                                                                                                                                                                                                                                             |
| Case lifecycle                 | All transitions guarded and audited                                | workflow tests                                | Built                                                                                                                                                                                                                                                                                      |
| Sampling 275.11                | Reproducible draw; stored seed and frame hash                      | tests with fixed seed; state plan needed      | PARTLY built. Sample-size math and stored sample lists exist (sampling.ts, sample_service.ts); seeded stratified draw, seed and frame hash do not                                                                                                                                          |
| 115-day deadline calculator    | Clock from sample month end, alerts                                | date-boundary tests incl. month/leap ends     | PARTLY built. Calculator and 20-day clock are built and tested (deadlines.ts, disputes.ts, Disputes page). Deadline alerts are stored rules (days_to_deadline, alerts.ts). Case summary still shows the single intake due date; the browser derives days-left from it                      |
| Dispute/arbitration            | 20-day clock, packet, decision recorded                            | scenario tests from Ch.14                     | Built (disputes.ts, 9 tests)                                                                                                                                                                                                                                                               |
| CAP                            | State machine with tests                                           | scenario tests                                | PARTLY built. State machine and routes exist (5 tests); trigger from agency PER not built                                                                                                                                                                                                  |
| Comparison II / FNS-245, 74A/B | Layout verified, outputs match                                     | needs forms                                   | PARTLY built. Comparison II logic built (11 tests); FNS-245 and 74A/B not built                                                                                                                                                                                                            |
| SNAP-QCS export                | Matches FNS-380-1 layout                                           | needs layout                                  | Built from unverified layout                                                                                                                                                                                                                                                               |
| Cost-share simulator           | Tier table matches 10105                                           | boundary tests                                | Built (costshare.ts, cost_scenarios.ts; boundary tests at 6, 8, 10)                                                                                                                                                                                                                        |
| Document management / notices  | Templates with truthful translation status                         | review queue tests                            | PARTLY built. Letters store translation_status and a reading-grade lint; a non-English template cannot be approved until a reader of that language reviews it (letters.ts:329); letters print as tagged PDFs (ad0cfff); 11 letter tests. Mail-house print format not confirmed (work A-66) |
| Accessibility                  | WCAG 2.1 AA audit zero critical                                    | audit report                                  | Not run                                                                                                                                                                                                                                                                                    |
| Real-person access             | Hosted or run locally from tarball                                 | live browser test                             | Only headless test in my workspace                                                                                                                                                                                                                                                         |

Tests declared 2026-10-22: 1,059 `test(` calls in 140 `test/*.test.ts` files (counted from the code, suite not run for this count).

## 12. Unverified or undecided (not assumed)

FY2027 error tolerance sign-off (read 2026-10-19, tier 1); earned-income 20% rounding rule; element 110 (Age) codability; FNS-380-1 record layout; FNS-388/810/811 and Comparison II/FNS-245/74A/B forms; 6% CAP trigger definition under 275.16; the PER variance estimator formula; RFP-specific requirement IDs for Delaware HSS-25-050, Florida RFQ, Georgia, Minnesota, Pennsylvania (trace in REQUIREMENTS_TO_CODE.md before any bid claim); competitor feature parity claims beyond COMPETITOR_PARITY.md; household option to use actual homeless costs; hosting; state sampling plan; labelled outcome data; Auth0 test account; the 8 integration questions in synthesis/04.

## 13. Build order implied by the spec

What is left, in order. The live, ordered work list with owners is the Work list on the QC Platform Build Status dashboard; this section names only the spec capabilities.

1. Deadline: case summary shows the 115-day clock from the sample month end.
2. Sampling to 275.11: a seeded draw only if the agency's sampling plan names the platform (ask the agency).
3. CAP trigger from the agency payment error rate (needs the 275.16 trigger definition, section 12).
4. FNS-245 and FNS-74A/B once the forms are supplied.
5. Accessibility audit to WCAG 2.1 AA.
6. Port or discard remaining JAWN items. The JAWN rows are on the Work list; the old CAPABILITY_ADOPTION_LIST.md went with the archive in b62e2bd.
   Front-end work waits on your updated screens.

Built since this list was first written: disputes and arbitration, the cost-share simulator, Comparison II, the CAP state machine.

## 14. Corrections to prior records

GRAND_SYNTHESIS said qcWeightCalibration.service was not supplied; it is in the uploads (7fc6e593-, f37023b4-) and is unread. It is the file qcPredictionBase claims updates the weights, so findings 9 and 2 in synthesis/03b stay open until it is read.

## Disputes and arbitration (built 2026-10-09)

Source: Handbook 310 ch.14, Oct 2021 edition, Change 1 (current edition Oct 2025 + PM26-04/06 not checked). Backend: server/domain/disputes.ts, table `disputes`, gate HG-6 (director, step-up, reason). UI: Disputes and arbitration page. 9 tests.
Unverified interpretations to confirm with the program: weekend/holiday extension applied after the late-disposition reduction; reduction also applied to a revised letter's new 20 days; the Handbook's Aug 3 example for an April sample month disagrees with 115-day arithmetic (Aug 23) and was not used.
