# Stage 1 notes: qc-extraction/BUSINESS_RULES.md (read in full, 2026-10-07)

Read status: **all 161 cards read.** 108 non-tree cards read card by card; the 53 tree cards were read in the file (DC, MD, AR, DE, GA, IL, KY, MA, MS, NE, NV shown in full) and the remaining 42 processed programmatically (every leaf, case count and threshold pulled and summarised). RULE-161 is a one-line pointer (first constant only) to the Medicaid PERM element catalog; the catalog source file (medicaidPermElements.ts) IS in the uploads but is not yet read.

## What the cards say, grouped

### A. Prediction scaffolding (RULE-127 to 150)
- 127 case risk signal 0-100: min(30, income changes 60d x10) + round(instability x25) + min(20, prior denials x10) + ABAWD months (15 if >=2, 8 if >=1) + shelter ratio (10 if >=0.99, 5 if >=0.5), capped 100. Hand weights, verified on 4 cases.
- 128 primary error signal: first match in fixed order; hides larger risks behind earlier ones.
- 129 queue entry at score >=35 (critical >=80, high >=60, else medium); deadline = now + 30 days written to BOTH `statutory_deadline` and `fns310_deadline`. This is the wrong clock (7 CFR 275.21 gives 115 days from the end of the sample month). Matches the earlier finding.
- 130 pipeline scores up to 500 open cases from the last 7 days; extra cases silently dropped.
- 131 poverty line hard-coded 1255 + 438 x (size-1) monthly. 132 worker error rate (person-level feature; fairness and labor concern; uses a column the table stub lacks). 133/134 income and address change counts from free-text audit-log action names; failure returns 0. 135 dependent aging-out = any member aged 18 or 19.
- 136-139 Medicaid composite = weighted average (weights M01..M10 .22 .16 .13 .10 .09 .17 .06 .04 .02 .01, sum 1.0) plus bump 0.07/0.04 for income changes. One certain error (M01=1.0) scores 0.22 = low. Band cut 0.55 high, 70% of that medium. Dollar bases 13200/7800/3600/900 with multipliers, unit unclear ("Cents"). "Confidence" = min(0.92, 0.55 + 0.37 x composite) is not a confidence.
- 140 failure / no-evidence default returns **low risk, probability 0, confidence 0**: failure looks like safe. 141 Z3 second opinion only when composite >= 0.7; null and failure look the same.
- 142 error direction from top 5 elements (missing probability treated as 0 when sorting, 1 when filtering).
- 143 calibration: >=30 labeled rows, empirical weight = mean element probability among confirmed-error rows only, blended with prior N=50. Learns what appears in errors, not what separates errors from non-errors. 144 starting weights and thresholds for 11 programs; SNAP weights only for E01-E06 (sum 1.0) although many more SNAP codes are emitted.
- 145-148 Section 8, SSI, CCDF, EITC starting parameters and interaction multipliers (1.2/1.1 cap 1.5; 1.25 with mixed treated as overpayment; 1.2; 1.3).
- 149 training job lifecycle: completion and deploy are separate statements without a transaction, deploy is automatic with no approval. 150 labeled count.

### B. Element rules (RULE-001 to 073)
- 001-021 are the **older per-program SNAP extractor that the exported service actually uses**. Codes are real FNS-380 element numbers (111, 130, 151, 161, 211, 214, 221, 311, 312, 331, 343, 362, 363, 365, 520, 540, 542, 560) with probabilities that are fixed constants or hand formulas.
- 022-049 are the **newer policy-driven builder using E01-E22 codes**, whose only caller is an unexported function. Reachability unknown; may be dead code.
- **Two taxonomies in the same file** (federal codes vs E01-E22) confirmed at card level.
- **Element code mismatches against the Handbook** (to verify, per our earlier table: 363 shelter, 364 SUA, 365 medical): the code labels 365 "Telephone Standard / Excess Shelter Deduction" and 343 "Medical Deductions". Treat the code labels as wrong until checked against FNS-380 element list.
- Rules that fire on absent data: E03 work registration, E05 SSN, E06 residency, T06, M03, M04, M05 are written "not <flag>", so a missing flag counts as an error risk. Numeric comparisons do the opposite (missing means no fire). Inconsistent missing-data policy confirmed.
- E12 can emit twice (substantial earned income and income variance). E17 and V01-V05 are always emitted.
- E15 net income approximation omits shelter, medical and dependent-care deductions, so it can overstate net income.
- Hard-coded dollar thresholds in cents: earned income 150000, unearned 80000, MAGI 50000, resources 0.8 x limit.
- TANF T01-T07: household >6, earned >150000, unearned >80000, work hours 0 / <20 / activity missing, federal time limit remaining 0 / <=2 / <=5, categorical basis missing, benefit above state max. Medicaid M01-M06 incl. renewal overdue (0.92) and renewal due <=30 days without ex parte (0.70). VITA V01-V05 always emitted.
- The description text hard-codes the poverty percentage by state (MD 200%, PA 160%, otherwise 130%) while the numeric limit comes from policy lookup, so text and number can disagree.

### C. Decision trees (RULE-074 to 126)
- 53 jurisdictions, 4 leaves each = 212 leaves, 195,935 cases in total. Model period literal "FY2017-2023".
- Features: earned_by_hh_size (52 trees), deductions_by_hh_size (40), shelter_expenses (13), cert_HH_size_FS_n (9), unearned_by_hh_size (8), gross_by_hh_size (8), shelter_to_gross_income_ratio (5), rawben_rel_max (3), children_j (1).
- `earned_by_hh_size` thresholds run from 0.042 (DC) to 909 (HI): same name, units clearly differ. `deductions_by_hh_size` 0.15 to 661.
- Leaf means $0.10 to $130 (max by IA $130, GU $120, MD $111). Smallest tree support VI 1,113 cases; largest SC 7,467.
- Missing input silently takes the "otherwise" branch (DC with no inputs returns $24.30 from 531 cases).
- Provenance of leaves unknown. Presented as predicted mean error dollars, so these are a lookup, not a validated model.

### D. Constants inventories (RULE-151 to 161), logic NOT extracted
- Drift: PSI 0.1 minor / 0.2 significant, outcome check delay 7 d, baseline 30 d, impact 0.05.
- Fairness: `STATE_FIPS_BLACK_POPULATION_PCT` keyed by Maryland county FIPS (ACS 2023), majority-minority threshold 0.3. **Contains Maryland-specific data; must not reach customer-visible surfaces.**
- Churn: logistic coefficients default (intercept -1.2 etc.), MIN_LABELED_OUTCOMES 100, baseline churn 0.21, ABAWD surge multiplier 3.0, risk thresholds 0.6 / 0.8, capacity 1000. ACI weights .30 .25 .20 .15 .10, FPL cliff 100-133, threshold 0.5, confidence 0.65.
- Proactive EITC: state credit rate fallbacks (MD 0.5, DC 0.7 ...). Historical ingestion: FPL 2024 table in cents, WIC 1.85, LIHEAP 1.5, SSI FBR 94300 cents, resources 200000/300000, CCDF 0.85 SMI, EITC max income 6,300,000 cents. Hard-coded 2024 values.
- VITA weights V01 .20, V02 .25, V03 .22, V04 .18, V05 .15, high threshold 0.65.
- Monitored models registry has `metricProvenance: 'prior'` on churn models: a model card that says its metrics are priors, not measured. Good pattern to adopt (label provenance).

## Gaps the file itself lists as not provided
qcPredictionBase.ts (the shared calc for Section 8/SSI/CCDF/EITC/SEBT/WIC), snapQcFeatureVector.ts, fnsElementLookup.ts, qcOutcomeLabeler.service.ts, qcModelConfig.service.ts, jawnApiCaseContract.ts, qcEvaluator.ts, qcRegressionTrees.ts, routes, UI, SQL migrations. Verified in the uploads: qcPredictionBase.ts, fnsElementLookup.ts, qcOutcomeLabeler.service.ts, qcModelConfig.service.ts, snapQcFeatureVector.ts, medicaidPermElements.ts and qcRegressionTrees.routes.ts ARE present (some in duplicate), so this list is stale. They must be read against these cards (queued after the ledgers).

## Implications for qc-platform (what to build, what to refuse)
1. **Do not port** the weights, probabilities, tree leaves, composite formulas or the "confidence" formula as facts. Port as `unvalidated_prior` with provenance labels.
2. **Adopt** the structure: per-program element catalog + per-state parameter pack + effective dates; review-queue priority tiers; PSI drift thresholds; blend-with-prior calibration (but fit on error AND non-error cases); "unavailable is never low".
3. **Fix on port**: failure returns `unavailable` (RULE-140); deadlines from sample month +115 days (RULE-129); compute risk from real federal element codes only; one missing-data policy (missing = unknown, surfaced, never silent); no person-level worker feature without governance review (RULE-132); no automatic model deploy without approval and quality gate (RULE-149).
4. **Strip** Maryland FIPS/county data and any state names from customer surfaces.
5. Use the 53 trees only as a *baseline to beat* once labeled outcomes exist.
