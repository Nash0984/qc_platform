# Extra check list: design (DRAFT for Graham's review)

Status, 2026-10-13: slices 6 (back-test), 7 (fairness and promotion gates, wired into settings approval) and 8 (routes and Extra check list page, without the case panel or assign screen) were built on 2026-10-14; slice 9 is not. Earlier: slices 1 (feature extraction), 2 (rule-list loader and case screening) 3 (prediction record, service, HG-2 suggestion) 4 (whole-file scoring, work list; service only) and 5 (governed settings; service only) are built and tested; slices 6 to 9 are not. The first line of this file was written when nothing was built. It rebuilds the risk screen (now the extra check list) deleted in commit 803ed08 (last present at 21b4b9d). Rows in the requirements specification: X-3.1 to X-3.5, X-16.1 to X-16.10, X-10, S-15.

## What it is for

A ranked list of cases that deserve a closer look, so people spend limited review time where errors are more likely. It is a prioritisation aid. It is never a finding, never changes a benefit, and never a reason to deny or delay anything for a household.

Scope, as decided by Graham on 2026-10-13: the cases already drawn for the monthly QC sample, and the state's entire monthly case file (active and historic cases). This is the agency-side use the FNS risk-assessment study describes. It must never choose, shrink or reorder the federal QC sample, which stays random (7 CFR 275.11 to 275.12; confirm the exact paragraphs). A test must prove the list has no path into sample selection.

## What the evidence says (so the build does not oversell)

- FNS/FNA study of state risk-assessment tools (surveyed 2024; 15 of 44 responding agencies use one, 3 dropped theirs): Kansas and Missouri tools missed error cases; Rhode Island's over-flagged; Minnesota's effect was unclear. Treat the list as a hypothesis to test in each state, not a proven benefit.
- Giannella (Georgetown Better Government Lab) `snap_qc` v2.7.0, Apache 2.0: ranked rule lists per state, mined on public QC data FY2022-24. Benchmark (mined 2022-23, scored on 2024): median state precision 0.318 at a 5% review budget and 0.298 at 10%, about 2.5 to 2.75 times the base rate. Public files show a state only 43% to 91% of its own error cases, so a state's own data decides. Upstream says expect deflation from the training numbers.
- Replit (jawnarch) has no learned model that is wired to labels. Its hand-picked weights have no source, its two scorers disagree, its FNS-310 check is a stub, its label join counts every "medium" prediction as wrong, and its calibration is circular (labels come from cases the model itself routed). Its 53 CART trees were transcribed from images, with unit errors noted in research/jawn-rule-cards/risk-models.md C-026 and C-027. None of it is to be copied. The ideas worth keeping are: the evidence contract (missing input means unavailable and manual review, never low), the promotion-gate shape, "database activates, code defines" model identity, and aggregate-only fairness reports.

## Method: three signals, none learned inside this product yet

1. **Rule list (primary).** The Delaware lists from `snap_qc` (vendored in `settings/screening/giannella-snap-qc`). Each rule is a plain condition on case features, with the upstream precision lower bound and the error elements it tends to involve. A case's screen result is the ordered rules it matches. Walk order is upstream `rank`; rules marked `core` fill the review budget, `buffer` rules are substitutes.
2. **Transparent checks (secondary).** A small set of explainable rules from the engine's own recalculation, for example the agency's computed allotment differing from the QC recalculation (sampled cases), income in the case that the eligibility worker did not count, or a shelter or utility amount that cannot be right for the state's standard. Each carries its citation. Weights are a labelled prior, never presented as calibrated.
3. **No third signal until labels exist.** No trained model, no tree ensemble, no forecast, no conformal intervals. The Replit chain, the NC-style model and anything else wait for outcome labels (see "Labels").

Output per case: band (`flagged`, `not flagged`, `unavailable`), the matched rules in order, the plain-language drivers, and the missing inputs when unavailable. No bare number is shown as if it were a probability. A numeric rank is shown only as "rule N of M".

## Evidence contract (X-16.9)

Features are read from the case as the agency certified it (the "agency" inputs), not from the QC reviewer's findings, so the list can run before review and on cases outside the sample. A required feature that is absent, not a finite number, or of the wrong type makes the result `unavailable` with the missing item named, and the case goes to manual review. `unavailable` is never shown as low. Defaults such as 0, false or today's date are not evidence.

Feature mapping (from `DATA_DICTIONARY.md`; each feature records its source field and unit):

| Upstream feature                                                                          | Our source                                                           | Notes                                                                              |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `HH_size_n`, `cert_HH_size_FS_n`                                                          | agency household size                                                | integer                                                                            |
| `earned_by_hh_size`, `unearned_by_hh_size`, `gross_by_hh_size`                            | agency earned, unearned income divided by household size             | monthly dollars; upstream is in 2026 dollars                                       |
| `total_deductions_by_hh_size`, `shelter_expenses_by_hh_size`, `medical_deductions`        | agency deductions as certified                                       | standard and homeless deductions counted in the total, as upstream does since v2.7 |
| `rawben_rel_max`                                                                          | agency allotment divided by maximum allotment for the household size | uses the rules in force for the sample month                                       |
| `unc_rawben_rel_max`                                                                      | uncapped agency allotment divided by maximum allotment               | needs the uncapped value from the calculation                                      |
| `utilities_sua`                                                                           | 0 none, 1 more than $10 below the state standard, 2 at or above      | needs the state's standard utility allowance for the review year                   |
| `bbce_state_i`                                                                            | state config                                                         | broad-based categorical eligibility regime                                         |
| `elderly_disabled_i`, `children_i`, `married`, `homeless`, `expedited_i`, `percent_abawd` | case members and flags                                               |                                                                                    |
| `months_since_cert_n`                                                                     | months since last certification                                      |                                                                                    |
| `count_divisible_by_100`                                                                  | count of income and deduction fields that are round hundreds         |                                                                                    |

Open: upstream dollar thresholds are in 2026 dollars (converted by CPI). The list needs a stated rule for FY2027 values, and a test that a threshold is applied in the dollars it was mined in. This is the same class of error as C-026 in the Replit code.

## Prediction record (NORTH_STAR_TECHNICAL section 5 and 7)

One append-only row per scored case and run: agency, case, as-of date, model id and version, source file and digest, result (flagged, not flagged, unavailable), matched rule ids, drivers, missing inputs, provenance label `unvalidated_prior`, and the person or job that ran it. Scores are not edited; a re-run writes a new row. Model identity is defined in code and a signed manifest (id, version, digest of the vendored list). A list whose digest does not match the manifest is refused (X-16.8). The database can activate an identity, never invent one.

## Human control

- Sampled cases: the result appears as a model suggestion on the case. A QC reviewer accepts or rejects it with a reason (HG-2); open suggestions block moving the case forward, as today.
- Whole monthly file: a supervisor works a ranked work list. Each flagged case needs a recorded disposition (reviewed and found no issue, reviewed and corrected, not reviewed with reason). No adverse action is taken on a flag alone, and the list shows nothing to the household.
- The list is always off for a state until a named person with the right role switches it on, with the review budget (5% or 10%) and list (blended or national-only) recorded as an access-style versioned change with two sign-offs.

## Fairness and regulatory guardrails

- Report flag rates and review burden by groups the state names (X-16.3), aggregate only, with minimum group size and an `insufficient_data` state. Use error-parity and flag-rate comparisons with a statistical test, plus the review burden each group carries. Do not use the employment four-fifths rule by default (the Replit version borrows 29 CFR 1607, which is for employment selection).
- Protected-class proxies (race, ethnicity, disability) are never model inputs. `elderly_disabled_i` and household composition are program features upstream; whether to keep them as inputs is a state decision with a recorded reason.
- Equal-treatment rule: a flag changes who looks at a case first, never what the household receives. Procedural rules: no flag may delay a notice, issuance or hearing.
- Federal AI governance: this is a rights-impacting use under the OMB AI memos (M-25-21 replaced M-24-10; read the primary text before citing). NIST AI RMF is the framework already named in S-15 and X-10. Requirement list to map: use-case inventory entry, impact assessment, human oversight, monitoring, notice and appeal path.
- SNAP data and FTI: nothing from tax data is a feature. If a state later adds FTI-derived features, that is a separate decision under Publication 1075.

## Labels, validation and promotion

Labels (X-16.1): join each score to the case's final QC result (error or not, direction, dollars) once the case is finalised. Only sampled cases get a QC result, and they are a random sample, so validation on them is unbiased for the whole file. Cases the list sent to extra review are never used as labels for the list (the circularity in the Replit calibration).

Back-test before go-live: score Delaware's historic sampled cases, as they stood at certification, and report precision, recall, lift over the base rate and dollar recall at the 5% and 10% budgets, with Wilson intervals. Compare the national-only and blended lists on the same cases, as upstream recommends. Hold out the latest year.

Promotion (X-16.4): a list or any weight change goes live only if accuracy meets the floor, fairness evidence is present at low or moderate risk with a stated minimum sample, health is green on labelled results, and the approver is not the person who prepared it. Replit's numbers (20 samples, one drift observation) are too weak and are not carried over; the minimum sample comes from a power calculation recorded in the rule record.

Recalibration (X-16.5): weights may change only from labelled outcomes, agency-scoped, pass the same gates, and never bypass them (the Replit nightly job writes weights with no gate).

Drift (X-16.2, X-16.10): track precision over time against labels with warning and alert levels, and re-check a set number of days after a flag.

## Build slices

1. Feature extraction with the evidence contract and unit tests, including a threshold-unit test and a missing-input test for every feature.
2. Rule-list loader: parse the vendored CSV rule text into a typed condition tree (no `eval`), digest check, manifest. Tests against upstream rows.
3. Prediction record table and service; suggestion creation on sampled cases; HG-2 wiring; the proof that the list cannot touch sample selection.
4. Whole-file scoring job and supervisor work list with dispositions.
5. Screen settings as a versioned change (budget, list, on or off) with two sign-offs.
6. Back-test report on Delaware history; labels join; precision, lift, dollar recall with intervals.
7. Fairness report and promotion gates as pure evaluators.
8. UI: case panel, work list, settings, back-test and fairness pages; gallery screenshots.
9. Correct ARCHITECTURE, NORTH_STAR_TECHNICAL, COMPETITOR_PARITY and test/README.rule-engine.md.

## Decisions (Graham, 2026-10-13)

- Default list for Delaware: **blended**, because SNAP rules apply as a federal base with a state layer on top. National-only stays loadable and is compared in the back-test (upstream found national-only at or above blended in most states; Delaware's blended list has 2 state rules of 65).
- No courtesy email to the author. Apache 2.0 is taken as enough for X-3.5.
- Scope: sampled cases plus the state's entire monthly case file, active and historic.

## What Delaware's own documents say

Read in full on 2026-10-13: RFI HSS-25-050 (June 6, 2025), Addendum #3 (July 25, 2025, 92 answers) and Addendum #4 (Aug 20, 2025, all 106 answers, 46 pages). Addendum #4 is headed "Date Due: September 5, 2025" and "Final response to ALL questions", which supports MARKET_AND_PEERS.md over spec O-5 on whether a due date existed; whether an RFP followed is still not shown by these documents.

What they say that bears on the list:

- **No requirement for predictive analytics, machine learning or risk scoring.** The stated objective is data and workflow automation of QC case review with real-time tracking (Q20, Q31).
- **Q25: permitted.** Vendors "can have access to available historical performance data" to train or fine-tune automation such as alerts and task prioritisation. This is the only answer that touches model training.
- **Q88: open but uncommitted.** On agentic AI for case assignment, client communications and knowledge delivery: "DHSS is not committed to any specific technology. We will evaluate each response separately."
- **Q10: supervisors only.** Performance dashboards and reviewer error metrics are visible only to supervisors. **Q24:** success is measured by error rates, review time, error reduction and staff turnover. **Q26:** the main pain point is no real-time tracking, which makes it "almost impossible to track and correct employee performance issues". This is in tension with our rule that screen output never feeds reviewer evaluation; the rule stands, and the list must not expose per-reviewer flag counts.
- **Q95, Q98: no integration with other government systems** "at this time". So the list can use only the case record the QC reviewer already has. No external data feed is assumed.
- **Q101: unstructured inputs.** Scanned documents and PDFs must be handled; the list reads only structured case fields, and a case with missing fields is `unavailable`.
- **Scale (Q64, Q91).** About 1,020 to 1,140 active and 540 to 780 negative reviews a year; about 40 users (11 supervisory, 20 Level I, 5 Level II). With about a thousand labelled active cases a year, a single-year back-test at a 5% budget has few flagged cases, so report Wilson intervals and pool years rather than quote point estimates.
- **Q30:** the federal system "at this time does not allow for any outside interface"; screen results stay inside the platform. Reporting expectations defer to FNS-310, which is updated each October (Q11, Q85).
- Roles (Q103): Administrator, Program Compliance Manager, QC Supervisor, Level II Reviewer, Level I Reviewer. Consequences: the list is an extension (X-3, X-16), not a Delaware requirement; DQ-5 and DQ-1 still apply.

## Open items for Graham

- Spec X-16.9 says missing evidence "scores high and goes to manual review". NORTH_STAR section 7 and this design say `unavailable`, never low. The Replit code that scored missing evidence as 1.0 "critical" mixed unknown with highest risk. Proposed: X-16.9 is reworded to `unavailable` plus manual review, so a missing input is never shown as a risk level either way.
- Replit pieces not yet read: drift detection, forecasting, churn, model registry, and the IEE neural, hybrid and conformal layers. Not needed for slices 1 to 3.
- Tools: Scite needs a paid plan; Hugging Face had nothing relevant; Firecrawl is out of credits (2026-10-13). TinyFish and WebSearch worked. No connector or plugin for ML exists in the catalogs; ML work uses Python in the workspace. Primary text of OMB M-25-21 still to read (only agency compliance plans quoting it so far).
- Whether Delaware issued an RFP after the RFI stays open; the addenda do not say.

## Research used (read as abstracts or page summaries unless noted)

Method and evaluation:

- Audit selection that keeps unbiased estimates: arXiv 2204.11910 (IRS). Keeps the federal sample random and uses the list only on the wider file.
- Fairness of audit models: arXiv 2206.09875 (IRS). Flexible ML shifted burden to middle incomes; classification versus dollar regression changes who is flagged; ROI focus hurts equity. Back-test reports burden by income and benefit level and compares error-count with dollar-weighted ranking.
- Fairness trade-offs: arXiv 1707.01195, 2002.07676, 2602.05144, 1906.08386. Error-rate measures are stable under prevalence shift; demographic parity drifts. We choose error-rate comparisons and record why.
- Conformal prediction and abstention: arXiv 2607.27143, 2512.12844, 2603.24704. Class-conditional (Mondrian) coverage for the rare class; abstain and defer under a review budget (our `unavailable` state and the 5% and 10% budgets).
- Interpretable rule lists: arXiv 1909.03977 (FairCORELS), 2609.23780 (falling trees). Candidates for re-mining Delaware's own rules once labels exist.
- Drift with late labels: arXiv 2110.06177, 2012.04759, 2604.17836, and PMC12278811 (alerts change later labels).
- Not read in full: IRS AI survey (2509.16294), Austrian predictive analytics study (2507.15379).

National practice (OBBBA cost share, error rate above 6% from FY2028 costs):

- APHSA with Urban Institute, State Strategies to Improve SNAP Payment Accuracy (July 2026; 39 of 50 states): 21 states use predictive analytics for high-risk cases, 15 more considering; 16 use flagging tools; 82% implementing or considering AI or automation; 35 have root-cause analysis; 40% reduced focus on timeliness.
- US Digital Response and partners, "Is This Working?": risk scoring for QA targeting, simple threshold flags as fallback, even/odd case-number randomisation, error rate lags 2 to 3 months, guardrails on timeliness and denials. Date not confirmed. It does not address model fairness testing.
- USDR playbook (Route Fifty, 2026-04-07): rule-based automation, case tagging, wage data behind 43% of erroneous payments; Riverside County AI assistant.
- Beeck Center, State Responses to H.R. 1 (2025-10-10, updated 2026-03-17): Virginia target below 6%, California SB 146 ($3.2M).
- Better Government Lab, SNAP QC Error Viewer (Digital Government Hub, 2026): not opened.
- Nava Pennsylvania contract (2025-12-23): no analytics detail.
- Giannella and Georgetown, "Reducing SNAP Error Rates: Initial Observations from Modeling Public QC Data" (Digital Government Hub, 2026-05): the source of the vendored lists.

Governance:

- OMB M-25-21 via SSA, GSA, VA, HUD, DHS, SEC and EEOC compliance plans: high-impact means output is a principal basis for a decision with legal or material effect; minimum practices include impact statement, real-world test plan, independent evaluation and contestability. Binds federal agencies; for Delaware it is a reference framework. Our list is advisory with a recorded human disposition, so it likely falls outside the definition, but we record the determination.

Design consequences taken from these sources: (1) add timeliness, denial rate and workload as guardrail measures beside the list's yield; (2) run the list first as a randomised test (even and odd case numbers or staggered offices) before relying on it; (3) track precision with sequential tests because QC labels arrive months late; (4) report flag burden by benefit level and household type; (5) pool years in the back-test because Delaware reviews about a thousand active cases a year.

## Replit jawnarch: second read (2026-10-13)

Read: research/ml-predictive-analytics-governance-notes.md, agent-reports/qc-product-map-20260831.md, and the QC and IEE ML code (snapErrorPrediction, predictionAvailability, qcWeightCalibration, riskLogic, proactiveProfiling, mlPipeline, predictiveAnalytics and its safety test, unifiedRiskEngine).

Keep:

- Per-case outcome flag `predictionStatus: available | unavailable` with a reason code. Calibration and history queries count only `available` rows. A missing prediction never becomes low (safety test: `deriveOverallBand(null, 0.01) === 'unknown'`).
- Weight calibration produces a candidate only. A model owner approves a versioned revision; nothing activates itself. Minimum 30 labelled rows before any candidate.
- Proactive profiling writes only `pending_review` rows with a required human accept or dismiss and a recorded reason.

Bring in anyway, fixing on the way (Graham, 2026-10-13: copy directly or take the pattern; do not drop for being imperfect):

- The two Replit engines disagree on missing evidence. The QC service returns `unavailable` plus manual review. The IEE `scanAndScore` returns riskScore 1, band critical, and a hard hold. This is the origin of the X-16.9 conflict.
- Heuristic weights in `riskLogic` (45/30/15/10 points; 0.45/0.30/0.25 strata) have no cited evidence. The tree-to-probability sigmoid and the fixed error-dollar tiers are invented constants. The Bayesian step mixes in a single `program_rules` weight.
- Calibration labels come from the model's own element probabilities, so the loop is circular.
- Risk thresholds default to 0.72 / 0.5 in code, 0.6 in the registry, 0.65 in the PER scorer.

Replit's own governance notes agree: no conformal prediction exists in standalone QC; conformal gives marginal coverage only; M-24-10 was replaced by M-25-21 and repo claims citing M-24-10 are stale; no evidence of real-world validity or subgroup calibration; QC sampling and official findings cannot be altered by a risk score.

Hidden agent memory (.agents/memory) shows the owner's own standing decisions, which match this design:

- qc-prediction-availability-contract: missing evidence = `unavailable` + band `unknown`, never `low`. Tests must assert this on every fallback path.
- prediction-approval-bootstrap: deployment and seed migrations must never mark a model approved or grant jurisdiction coverage; an authorised owner records approval for the exact program, jurisdiction and model version.
- governed-conformal-partitions: the calibration/held-out split must come from approved, scoped configuration; if missing, report coverage as `unavailable`.
- snap-qc-threshold-semantics: the QC error tolerance (annual dollar threshold) and state payment error rates are aggregate measures; keep them separate from case-level model thresholds.
- qc-cross-product-case-access: QC reviewers read only assigned cases; supervisors read their agency and jurisdiction; automated scoring needs its own service-only scope.
  Routes pattern worth copying: POST predict dispatches by program, returns 422 with `unavailable` and a reason, 409 when no governed model config, 503 when the case-data contract is down; drift, fairness and forecast are report-scope GETs.
  Still unread: jawn-benefits-portal source, IEE routes, modelPromotion.gates.ts, qcModelConfig.service.ts, fairnessAnalysis detail, outputs/ and scripts/.

## Replit jawnarch: third read (2026-10-13)

Primary sources already captured in Replit research/sources, now confirmed usable: FNS SNAP advanced-automation guidance (Feb 2025: bots create flags and tasks for merit workers; states must summarise how individual automated actions are audited); USDA AI framework (Apr 2024: AI must not directly make adverse decisions; annual reporting; bias evaluation before use and at least annually; quick disable); CDT human-in-the-loop (Sep 2025: reviewers need authority, time and information; revert-to-human fallback; publish performance across demographics); NHeLP ADS principles (validity evidence before use, ongoing monitoring, plain-language notices); 7 CFR 275.10-.12 and .23 text; OMB M-25-21 primary text (read: high-impact = output is a principal basis for a decision with legal, material, binding or significant effect, whether or not a human is involved; minimum practices are pre-deployment testing, impact assessment, human oversight with fail-safe, appeal path, end-user feedback).

Design consequence for M-25-21: the list's output must never be the principal basis for a decision about a household. It ranks cases for a human supervisor and the QC sample stays random. Write that determination down (who, when, why) and re-check it if the list ever feeds a household-facing action.

Patterns to copy directly:

- Model card record per model: modelId, version, type, purpose, ombClassification, rightsImpacting, hitlRequired + note, geographicScope, temporalScope, trainingDataProvenance, performanceMetrics with `metricProvenance` ('prior' until validated), qcElements with regulatory basis, prohibitedUses, knownLimitations, fairnessAssessment {status, concern, structuralMitigation}, regulatoryBasis, reviewDueDate. Our Giannella list gets one, marked `prior`.
- Prohibited uses to carry over verbatim in spirit: never automatically reduce or delay benefits; never ground for a fraud referral without independent worker review; never raise verification requirements for an individual household; never evidence in a fair hearing; geographic or county bands for QC allocation only and never a proxy for race or national origin.
- Maryland model card: county bands as inputs raised an unresolved race-proxy concern (Baltimore City). Decision for our build: no county or ZIP feature enters the Delaware screen unless a stratified selection-rate test passes first.
- Promotion gate evaluator (pure function returning reasons): accuracy floor, reviewer differs from trainer, reason required, fairness evidence present with enough samples, drift green with labelled observations. Keep the shape; raise the minimums and replace accuracy with precision at the review budget.
- Outcome-starvation check: flag any model with many predictions (500) and few matched outcomes (10).
- Conformal-gate stats and empirical coverage scoped by agency, jurisdiction, program and as-of date, 503 when no approved configuration exists.
- Supervisor routes: sampling-status and per-sample authorisation (7 CFR 275.11), NSTR approval queue, sign-off queue with 115-day window. Our workflow already covers these; check parity.
- Lapse-risk queue ranks by churn score then time urgency: shows the same ranking pattern for the work list.
- Known defects to fix on the way in: lapse-risk and risk-gate routes bind thresholds in code; monthly projected-annual-rate formula in qcRiskGate is not a valid rate; Maryland-only gate returns "low" for non-MD cases (must be `unavailable`).

Also read: IEE riskScorer (two-tier weight lookup: per-element base weight by fiscal year with prior-year fallback and a logged stale-weight warning, then a state coefficient table with a federal default row). Pattern to copy: weights and state coefficients live in versioned tables, not code. Defects to fix on the way in: it averages element scores (dilutes a single serious element), and `requiresHitlReview` is hard-coded false.

## National peer groups: learning-community read (2026-10-13)

Sources: APHSA/Georgetown/Code for America "SNAP Payment Accuracy Peer Learning Community" deck and notes (12 Feb 2026), the 19 Feb 2026 APHSA resource email, and the Feb 2026 thread with Code for America. Georgetown Civic Stack and Digital Benefits Digest newsletters (Oct 2025 to Sep 2026) were scanned by subject and snippet: they cover form design, accessibility and digital identity, not risk models, so they add nothing here.

What bears on the list:

- FNS Risk Assessment Report (case-study states CT, KS, RI, UT, VA, WI) names six marks of a sound risk-assessment tool: robust data analysis, collaborative design, transparent programming and design, substantial testing, continual monitoring, and in-depth ongoing user training. Our slices map to these: back-test (1, 6), reviewer and supervisor design input (4, 8), digest plus model card (2), promotion gates (7), drift and outcome checks (7), training copy in the UI (8). Add a training note to slice 8.
- Colorado asked peers which household criteria are high-risk. Our rule lists answer that for Delaware, but the answer must be shown as "pattern seen in past errors", not "cause".
- Giannella's rule thresholds (for example $300) can be re-run on local data by district. New York is county-administered and needs district-level analysis. Delaware is state-run, so a single statewide list is right now. Keep a `district` field out of V1 and record it as a later option.
- Washington's Division of Program Integrity shared a root-cause analysis. Day Manoli (Code for America) is planning journey mapping of why errors happen, using the Georgetown dashboard's shelter-expense and income-verification drivers as the starting point. The list finds where to look; root cause stays a human step. The supervisor disposition list in slice 4 should capture a free-text reason so later root-cause work has data.
- APHSA State Agency Characteristics resource (31 states) and the QC Primer (APHSA and Social Finance) are state-staff-only; cite by name, do not copy.
- Giannella confirmed the dashboard is public data only, so it sees 43 to 91 percent of a state's error cases. That is why local back-testing on Delaware's own file (slice 6) is required before any list goes live.
- Sub-jurisdiction use: the NY point sharpens the existing tension. Keep the rule that screen output never feeds reviewer evaluation; any use by office or district is a separate decision for Graham.

## Decision: missing evidence (Graham, 2026-10-13)

When a case lacks the evidence the list needs, the list shows `unavailable` with a reason and flags the case for manual review. It never shows low, and it does not score high. Spec row X-16.9 is to be reworded to match. This agrees with the QC service's availability contract in Replit and its tests.

## Best-example benchmark (2026-10-13)

Two public examples are the closest to what this screen is. The design now takes from both.

1. Connecticut randomized trial, AEA registry AEARCTR-0019325 (Lollo and Wallace, Yale; runs 14 Aug to 31 Dec 2026). A model-ranked top 60 cases a week goes to state QA review; the control arm is the state's existing benefit-amount ranking; households are split 1:1 by a pseudorandom number, about 2,500 households. Outcomes: dollars corrected per case, share of cases changed, share at or above the federal error threshold. Taken: the work list (slice 4) carries a built-in randomized comparison. A small share of each list is ordered by the supervisor's existing method instead of the list, chosen by seeded pseudorandom draw and recorded, so lift is measured in production, not assumed from the back-test. This touches only the supervisor review list, never QC sample selection.
2. FNS "Introduction to Risk Assessment" guide (Westat). Taken: (a) leave out fields that are often corrected in interviews, so every feature carries a provenance note and only the certified case record feeds it; (b) log the case ID of every flagged case and the benefit amount before any review; (c) stratified confusion matrices, including family and parental status; (d) prefer interpretable models (our rule lists qualify); (e) set the flag threshold by review capacity (our budget of 5 or 10 percent); (f) track the hit share of flagged cases in real time and reassess after caseload or policy change; (g) decide whether local offices may customise the tool (answer for V1: no).

Not available to us: the Connecticut analysis plan and models are restricted. Nothing was copied from them.

## Built so far (2026-10-13)

Slice 1, `server/domain/second_look_features.ts`: 19 features from the agency's certified figures only, in dollars; each is a number or `unavailable` with the inputs it needed. Review fixes: a household-member list shorter than the household is unavailable (never padded); a null or non-numeric rent or utility is unavailable and named; ratios are never infinite. An empty list of income and deduction amounts means "the record was read and has none" and counts as zero; callers pass `null` when the record has not been loaded.

Slice 2, `server/domain/second_look_rules.ts`: reads a rule as `feature op number` terms joined by `&` (four operators, no `eval`), checks the file's SHA-256 against `MANIFEST.json`, and screens a case. Rules:

- A rule that fired is certain, whatever else is missing. A rule with one definitely-false condition is false even if another input is missing.
- `not_flagged` only when at least one active rule exists for the household's size band, every one could be checked, and none fired. Otherwise `unavailable`, naming the inputs.
- A list with nothing for a household's band is `unavailable` (`no_rules_for_band`), never `not_flagged`. The delivered-list loader also refuses a list with no core rule in any band.
- Active rules are `core` by default; `buffer` rules are substitutes. Roles cannot be empty.
- Limits: file 1 MB, 10,000 rows, 60 columns, 2,000 characters a field, 12 conditions a rule. Numbers must be plain decimals in range; quotes must be well-formed; repeated column names, a bad UTF-8 file or a file that is not a regular file are refused. Error text never contains the file path or the real digest.
- The digest proves the file is the one on record. It proves nothing about who wrote it unless the manifest comes from a separate, trusted place. When lists become admin-supplied (slice 5) the digest must come from a signed or two-person-approved change, not from the upload.

Until the case-record plumbing supplies months since certification, expedited status, member ABAWD status and the like, most real cases will read `unavailable`. That is the contract working, not a bug.

Review of slices 1 and 2: an independent test file written only from the upstream README, data dictionary and rows (199 tests) found one disagreement with the implementation (an empty band, resolved above); an adversarial security pass found 11 items, all fixed or recorded here; a CodeRabbit-style review found the member-list padding and the missing loader tests, both fixed. CodeRabbit may rate-limit, so it runs once per slice, not per edit.

Slice 3, `server/db/schema.sql` and `server/domain/second_look_service.ts`: scoring a sampled case writes one row to `second_look_predictions` and nothing else except, when flagged, one HG-2 suggestion.

- The table is append-only: updates, deletes and truncates are refused by database triggers. Each row records the model id and version, list file, list SHA-256, budget, roles, result (`flagged`, `not_flagged`, `unavailable`), the reason when unavailable, fired ranks, what was missing, the features used, and `provenance = unvalidated_prior`. A check keeps `unavailable` and its reason together.
- A flagged case opens one HG-2 task of kind `second-look` for the case's reviewer, with the plain-language note "This case matches a pattern seen in past payment errors. It is a reason to look closely, not a finding." A second run on the same list does not open a second task. Only a qc_reviewer can accept or reject, a reason is required, and an open suggestion blocks the case from moving past determination.
- The audit entry holds result, reason, model, version and list digest, not the figures.
- Proof the list cannot affect which cases get sampled (7 CFR 275.11 to 275.12): the list modules and migration never name any sample table or sampling code (static scan), and the sample tables and cases hash the same before and after scoring (test). 12 tests.
- Case-record facts (months since certification, ABAWD, expedited and so on) come from `certFacts()`, which now reads the case's canonical IEE record (`data.iee`, see `docs/IEE_ADAPTERS_DESIGN.md`) when it has one and returns nothing otherwise, so a case with no IEE record still reads `unavailable` for those features. Routes and screens for loading extracts are not built yet.
- CodeRabbit is signed out on this machine (needs `coderabbit auth login`). Review for this slice used the engineering code-review skill and an independent test pass instead.

Slice 4, `server/db/schema.sql`, `server/domain/second_look_service.ts`, `server/domain/second_look_rules.ts`: whole-file scoring and a supervisor work list. Service only; no routes or screens yet.

- Speed: rules are indexed once by household band (`indexRules`, `secondLookIndexed`; `secondLookCase` gives the same answers). A checked list is reused only while the list file and manifest keep the same inode, size and modification time; any change re-checks the digest.
- `scoreFile(month, model, runBy)` scores every case in a sample month as a `file_run` row in `second_look_predictions` (no per-case HG-2 tasks) and builds the work list: every flagged case plus an equal number of randomly chosen not-flagged cases (the comparison group), in shuffled order so position says nothing about risk. `unavailable` cases are never listed. If fewer unflagged cases exist than flagged, the group is whatever there is and the counts show the shortfall. The seed is stored, so the same run reproduces.
- Blind: the person working the list does not see which group a case is in, or which rules fired, until they record a decision. Viewers with `analytics:read:state` see both.
- Dispositions (reviewed with no issue, reviewed and corrected, not reviewed) are append-only; the newest counts; "not reviewed" needs a reason of at least 10 characters. Runs, work-list rows and dispositions cannot be edited or deleted.
- Permissions (Graham, 2026-10-13), added to `settings/policy/base.json`: `second_look:run` (State QC Director; the scoring job runs under its own service account), `second_look:work` (QC Supervisor and QC Reviewer), `second_look:read` (State QC Director, policy staff, FNS reviewer; named `read` because the config check lets a read-only role hold only permissions with a `read` segment), `second_look:configure` (System admin proposes, Director signs off; used in slice 5). Denials are audited.
- Delegation: a supervisor (`second_look:work` plus `case:assign`) gives individual cases to a QC reviewer who reports to them (`second_look_assignments`, append-only, newest wins). A reviewer sees and decides only the cases given to them and stays blind to the group until they decide. Report readers see the whole list unblinded but cannot decide or assign.
- Open: a supervisor sees the whole list, not only their own unit's cases; routes and UI are slice 8.
- 16 tests in `test/second_look_worklist.test.ts`.

Slice 5, `server/db/schema.sql`, `server/domain/second_look_settings.ts`: the list's on/off switch, rule list and rule roles are a governed, versioned setting. Service only; no routes or screens yet.

- With nothing approved the list is off. Both `SecondLookService.runAs` (a person with `second_look:run`) and `runJob` (the scheduled job, which must be named `job:...`) refuse to run unless the active settings say enabled, and each run records the settings version it ran under (`second_look_runs.settings_version`). `scoreFile` stays as the low-level call that tests and the back-test (slice 6) use with an explicit model.
- Propose: System admin (`second_look:configure`), with `enabled`, a delivered list file (its name must match the budget pattern and it must load and match its manifest digest), `core` or `core,buffer`, and a reason of at least 10 characters.
- Approve or reject: new gate HG-10 (State QC Director, human, AAL2, step-up, note of at least 10 characters). SOD-5: the proposer cannot decide. The list is checked again at approval. Approval is refused as `stale` if the active version moved since the proposal; the active version becomes `superseded` and the new one takes the next version number in one transaction. Rolling back is a new proposal. Only the proposer can withdraw.
- `second_look_settings` is append-only in the way that matters: a trigger refuses any edit to the settings columns, deletes and truncates, and allows status to move only forward (proposed to active, rejected or withdrawn; active to superseded).
- Open: there is no fast "off" for an emergency; it takes a proposal and a Director's step-up approval. If Graham wants an immediate switch-off by one role, it needs its own decision (and its own audit). Budget is taken from the list file name, so there is no separate budget setting. Routes and UI are slice 8.
- 8 tests in `test/second_look_settings.test.ts`; `test/policy.test.ts` now expects ten gates.

### Code-review findings still open (engineering code-review skill, 2026-10-13)

1. `homeless` coding is unverified. Upstream builds it as `homeded != 1` (a homeless-deduction code), so it means "a homeless shelter deduction was applied". Our `ew.homeless` is "household is homeless" and the household may choose actual costs instead (`homelessActual`). Until checked against the FNS tech documentation, derive it as `homeless && !homelessActual` and test it. Only 4 rules use it (all `homeless <= 0`).
2. `unc_rawben_rel_max` for an ineligible household: our computation still yields a number. Upstream may not include such cases in that column. Check against the tech documentation before back-testing (slice 6).
3. Dollar year: thresholds are in upstream's 2026 dollars; our FY2027 amounts are one year later. The CPI question is still open for Graham.
4. Performance and reuse: `secondLookCase` scans every rule on every call (fine for one case; for the whole monthly file in slice 4, pre-index rules by band once) and `loadRuleList` reads and hashes the file each call (load once per list change and cache the result with its digest).
5. `topRank` is the lowest rank that fired; it is a display aid, not a score. The UI must say "matches a pattern seen in past errors", never a probability.
