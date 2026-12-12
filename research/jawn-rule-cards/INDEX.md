# JAWN SNAP rules: index

Extracted 2026-10-10 from uploads (`../jawn-reference/legacy/jawn`) and the live JAWN repo (read-only). Unverified against official text; nothing here is in `settings/rules` yet. Candidates go to `research/rules-staging/` as draft (see docs/rules-layout.md).

Cards: 79. Confidence: High 33, Medium 35, Low 11, unstated 0. Medium/Low need an SME answer (the question is in each card).
Instruction-shaped text in source: none found by the three extractors.

| File | Card | Priority | Confidence |
|---|---|---|---|
| abawd | C-020 ABAWD work-hours test and parameters | P0 | Medium |
| abawd | V-013 ABAWD 3-in-36 time limit | P0 | Medium |
| abawd | V-014 ABAWD exemptions and area waiver | P0 | Medium |
| abawd | V-015 SWICA wage cross-match, 240 hours | P0 | Medium |
| abawd | V-016 "Senior ABAWD Shield" (comment only) | P0 | High |
| abawd | V-017 ABAWD 80-hour document rule | P1 | Medium |
| calc-benefit | C-007 / V-001: Gross income test | P0 | Medium |
| calc-benefit | C-008 / V-002: Net income test | P0 | High |
| calc-benefit | C-009 / V-003: Resource test | P0 | Medium |
| calc-benefit | C-010 / V-005: Allotment (max minus 30% of net) | P0 | High |
| calc-benefit | C-011 / V-005: Minimum benefit | P0 | High |
| calc-benefit | C-012: Max allotment table | P0 | High |
| calc-deductions | C-001: Earned income deduction (20%) | P0 | Medium |
| calc-deductions | C-002 / V-004: Standard deduction | P0 | Medium |
| calc-deductions | C-003: Medical deduction (elderly/disabled) | P0 | Medium |
| calc-deductions | C-004: Dependent care deduction | P0 | Medium |
| calc-deductions | C-005: Excess shelter deduction | P0 | High |
| calc-deductions | C-006: Shelter cap and SUA year handling | P0 | High |
| calc-deductions | C-013: Annual-to-monthly conversion | P1 | High |
| eligibility-nonfinancial | V-006 Fail-closed config checks | P0 | High |
| eligibility-nonfinancial | V-007 Categorical eligibility lookup | P0 | High |
| eligibility-nonfinancial | V-008 Legacy `evaluate()` rule set | P0 | High |
| eligibility-nonfinancial | V-009 Citizenship and immigration status | P0 | Medium |
| eligibility-nonfinancial | V-010 Student exclusion | P0 | Medium |
| eligibility-nonfinancial | V-011 SSI "non-pass-through" exclusion | P0 | Low |
| eligibility-nonfinancial | V-012 SSN, residency, work registration and disqualifications | P0 | High |
| eligibility-nonfinancial | V-018 Document completeness and staleness | P0 | Medium |
| eligibility-nonfinancial | V-019 Expedited service trigger | P0 | Medium |
| eligibility-nonfinancial | C-023 Expedited service | P0 | Medium |
| governance | V-024 Rule-extraction pipeline gating | P0 | Medium |
| governance | V-025 Canonical RAC rule validation | P0 | High |
| governance | L-018 Rules-as-Code draft and publish lifecycle | P0 | High |
| governance | L-019 Migration journal gate for rule and schema versions | P1 | High |
| governance | L-020 Effective-date logic across rules | P0 | Low |
| governance | L-021 `ruleChangeLogs.routes.ts` is a read-only log | P2 | High |
| governance | L-023 `qc-capability.manifest.json` model identities | P2 | High |
| hr1 | C-021 OBBBA state benefit cost-share | P0 | Medium |
| hr1 | C-022 OBBBA administrative cost-share (75%) | P0 | Medium |
| hr1 | V-031 Internet-fee exclusion from shelter | P0 | High |
| hr1 | V-032 H.R. 1 §10103/§10104 axioms | P1 | Low |
| hr1 | V-033 IEVS discrepancy axiom | P1 | Low |
| qc-calc | C-014 QC calc sheet allotment | P0 | High |
| qc-calc | C-015 QC error determination and variance | P0 | High |
| qc-calc | C-016 QC calc sheet demo data | P0 | High |
| qc-calc | C-017 Hybrid gateway net income | P0 | High |
| qc-calc | C-018 Z3 benefit optimiser | P0 | High |
| qc-calc | C-019 Income variance and FNS tolerance parameters | P0 | Low |
| qc-calc | V-026 QC calc sheet (income and allotment) | P0 | High |
| qc-calc | V-027 QC error typing and review completeness | P0 | High |
| qc-calc | V-028 QC review creation and tenant guards | P1 | High |
| qc-calc | L-006 Comp I / Comp II error type and error classification | P0 | Medium |
| qc-calc | L-007 Over/under-issuance result | P0 | Medium |
| qc-lifecycle | L-001 QC review lifecycle (status field `qcReviews.reviewStatus`) | P0 | Medium |
| qc-lifecycle | L-002 Supervisor authorization of a sampled case | P0 | Medium |
| qc-lifecycle | L-003 115-day FNS review window | P0 | Low |
| qc-lifecycle | L-004 Sampling target of 60 | P0 | Low |
| qc-lifecycle | L-005 Federal fiscal year assignment | P0 | High |
| qc-lifecycle | L-008 Sample-month policy as-of date | P0 | High |
| qc-lifecycle | L-009 NSTR supervisor approval queue | P0 | Low |
| qc-lifecycle | L-010 Supervisor sign-off queue and overdue hours | P1 | Medium |
| risk-models | C-024 Programmatic error risk scorer | P1 | High |
| risk-models | C-025 Case risk score (rules A-D) | P1 | High |
| risk-models | C-026 SNAP error prediction (composite probability and fallback LAM) | P1 | High |
| risk-models | C-027 CART tree leaf means | P1 | Medium |
| risk-models | C-028 Desk aid FPL tables | P2 | High |
| risk-models | L-015 Prediction outcome labeling lifecycle | P1 | Medium |
| risk-models | L-016 Weight calibration and retrain gates | P1 | Medium |
| risk-models | L-017 Risk threshold resolution order | P1 | Medium |
| risk-models | V-029 QC outcome labeler | P1 | Medium |
| risk-models | V-030 Cross-program QC status and error rate | P1 | Medium |
| risk-models | L-022 Runbook checklist and policy-control enablement gate | P1 | Medium |
| state-options | V-020 State BBCE gross limits | P0 | Low |
| state-options | V-021 State resource limits (PA, MD) | P0 | Medium |
| state-options | V-022 `*_SNAP_RULES.json` encoding and CA ABAWD | P0 | Medium |
| state-options | V-023 Maryland SNAP extraction seed | P0 | High |
| timelines | L-011 Corrective action plan (CAP) lifecycle | P0 | Low |
| timelines | L-012 SNAP notice timelines and appeal-right flags | P0 | Medium |
| timelines | L-013 Fair hearing statutory window | P0 | Low |
| timelines | L-014 Labeling window and out-of-window alert | P1 | Medium |

## Cross-cutting findings
- Unit mixing: cents vs dollars; `qcCaseReview` puts dollars into fields named ...Cents.
- Mixed fiscal years in defaults ($198 FY2024, $204 FY2025, $744/$298 FY2026).
- QC engines (`qcCaseReview.calculateAllotment`, `z3Solver`) ignore shelter, medical and dependent care.
- No QC tolerance applied; any variance > 0 counts as an error.
- 115-day window anchored to the current month, not the sample month; sample size hardcoded at 60; FFY from creation date.
- Rounding conflicts (20% earned deduction, half adjusted income, 30% of net) need official text before import.
- OBBBA cost-share boundaries and the internet-fee exclusion citation are tier 2 until checked.

## Dropped / not imported
- Zen decision-table limits (FPL-derived, HH1 gross $1,580 vs USDA FY2026 $1,696).
- snapBenefitConfig dollar rounding (loses cents).
- Comment-only claims (V-016 Senior ABAWD Shield) kept as cards but flagged, not rules.

## Official-text check
See rounding-resolution.md: rounding of net income and of the 30% is a state option (273.10(e)(1)(ii), (e)(2)(ii)(A)); initial-month under-$10 rule and 8% minimum benefit confirmed; earned deduction citation is 273.9(d)(2).
