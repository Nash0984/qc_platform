# JAWN SNAP rules: qc-calc (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### C-014 QC calc sheet allotment
- **Category:** Calculation (QC)
- **Priority:** P0
- **Source:** `qcCaseReview.service.ts:550-595` (`calculateAllotment`).
- **Plain English:** The QC reviewer's calculation sheet computes the "thrifty food plan" (maximum allotment), 30% of net and the resulting benefit for the agency figure, the sample month figure and the corrected agency figure.
- **Specification:**
  - Given household size 1 and gross income $1,753.00
  - And the standard deduction is $209
  - And the earned rate is 0.20
  - When 30% of net is computed
  - Then the earned deduction is 350.60
  - And net is 1,753 − 350.60 − 209 = 1,193.40
  - And 30% is `round(358.02)` = $358
  - And the benefit is `max(0, 298 − 358)` = $0.
- **Parameters:** Max allotment, earned rate and standard deductions come from `snapBenefitConfig` as of the sample month (`policyAsOfForSampleMonth`). 30% is the literal `0.3`. Unit: dollars.
- **Edge cases handled:** Net floored at 0. The standard deduction table lookup fails closed with a config error.
- **Suspected defect:**
  1. The 20% is applied to total gross income (`gross * earnedIncomeRate`), not earned income only. This is wrong when unearned income exists.
  2. Shelter, medical, dependent care and SUA are all omitted, so QC "correct" benefits differ from the agency engine.
  3. `Math.round` is half-up, not the federal round-up of 30% of net.
  4. No minimum benefit.
  5. No gross or net test; a household over the limit still gets a computed benefit.
  6. Earned and unearned income cannot be separated from `totals`, which holds wages and self-employment only.
- **Confidence:** High.
- **SME question:** Is this sheet meant to replicate the Handbook 310 worksheet (lines 32-34), or only to illustrate? The PDF shows it as an "arithmetic computation (Lines 32-34)".

### C-015 QC error determination and variance
- **Category:** Calculation (QC)
- **Priority:** P0
- **Source:** `qcCaseReview.service.ts:597-617` (`calculateComparison`), `:1033-1048` (element variance, `isError: variance > 0`), `:1135-1155` (`determineFNS310ErrorType`), `:1157-1178`; `seedProgramParameters.ts:89-110`.
- **Plain English:** QC compares the agency's benefit with the sample-month benefit (Comparison 1) and with the corrected agency benefit (Comparison 2), and labels the result over-issuance or under-issuance.
- **Specification:**
  - Given an agency benefit of $212, a sample benefit of $200 and a corrected agency benefit of $212
  - When error type is determined
  - Then comp1 variance is $12 and comp2 variance is $0, so the type is COMP_I
  - Given agency $212 and corrected $150
  - Then the variance is $62 and the type is COMP_II.
  - Given any difference of $1
  - Then the result is still flagged as an error.
- **Parameters:** Seed: `income_variance_threshold_cents` = 5,000 ($50) and `fns_variance_threshold_cents` = 5,800 ($58), both effective 2023-10-01. Neither is read by the staged QC code.
- **Edge cases handled:** Result is "Correct Issuance" only if both comparisons are zero.
- **Suspected defect:**
  1. No tolerance threshold is applied. Any difference over 0 is an error, so $1 differences count as payment errors (federal QC ignores errors below the tolerance, $58 in FY2026 per my recollection; the seed uses $58 but with an FY2024 effective date).
  2. Over/under sign logic uses `comp1 > 0 || comp2 > 0` first, so a mixed result reports over-issuance regardless.
  3. Error classification looks at income only (`classifyFNS310Error`).
  4. The 'Comp I / Comp II' labels do not map to the Handbook 310 meaning.
- **Confidence:** High.
- **SME question:** What tolerance applies in each fiscal year, and should errors below it be excluded from the payment error rate?

### C-016 QC calc sheet demo data
- **Category:** Calculation input
- **Priority:** P0
- **Source:** `qcCaseReview.service.ts:472-483`.
- **Plain English:** When a case has no income records, the sheet silently fills in sample wage figures.
- **Specification:**
  - Given a case with no income records
  - When the sheet is built
  - Then wages of agency $1,267, sample $1,867, prior months $1,775/$1,753, and agency-correct $1,753 are used.
- **Parameters:** Those literal values.
- **Edge cases handled:** None.
- **Suspected defect:** Invented data flows into the allotment and error determination. A review could report a variance (the sample is $600 higher than the agency) on a case with no data. Treat as a defect that fabricates a QC finding.
- **Confidence:** High.

### C-017 Hybrid gateway net income
- **Category:** Calculation
- **Priority:** P0
- **Source:** `qcCaseReview.service.ts:855-871, 888`.
- **Plain English:** Before the Z3 cross-check, QC computes a simple net income and passes it to the eligibility engine.
- **Specification:**
  - Given a 4-person household with gross $2,000
  - When net is computed
  - Then net = 2,000 − 400 − 219 = $1,381 (size 4 falls in the "≤6" tier).
- **Parameters:** 0.2, 198 (size ≤3), 219 (size ≤6), 244 (else). Dollars.
- **Edge cases handled:** Net floored at 0.
- **Suspected defect:** Values are dollars but passed as `grossMonthlyIncomeCents` and `netMonthlyIncomeCents`, so the engine sees a hundredth of the real income. The tiers are not federal. Earned deduction is applied to total gross. `benefitCalculationAgreement` is hardcoded `true` (`:888`), so the "agreement" flag never reflects the computation. `jurisdictionCode` is hardcoded `'US'`.
- **Confidence:** High.

### C-018 Z3 benefit optimiser
- **Category:** Calculation
- **Priority:** P0
- **Source:** `z3Solver.service.ts:3402-3486`.
- **Plain English:** The solver picks between the SUA and actual utility expenses to maximise the benefit, then computes the benefit.
- **Specification:**
  - Given gross income of 200,000 cents, standard deduction $209 (20,900 cents), earned rate 0.2 and SUA 40,000 cents
  - When the solver runs
  - Then base deduction is 20,900 + 40,000 = 60,900
  - And with SUA netIncome = 200,000 − 60,900 − 40,000 = 99,100
  - And benefit = maxBenefit − `99,100 × 30 div 100` = maxBenefit − 29,730 (truncating division).
- **Parameters:** 30; earned rate; standard deduction fallback 204 dollars; SUA from `getSUAAmountCents`.
- **Edge cases handled:** If net ≤ 0, benefit equals the maximum. Benefit bounded between 0 and the maximum.
- **Suspected defect:**
  1. `div` truncates the 30%, which understates 30% of net and so overstates the benefit versus the federal round-up. The comment at `:3475` says truncation is "federal rule"; the executable code and the live `calculateMonthlyBenefit` (which uses ceil) disagree with that comment, so treat the comment as unsupported.
  2. `earnedIncomeDeduction = grossIncomeValue * earnedIncomeRate` uses total gross as earned income.
  3. SUA is subtracted from income directly. SUA is part of shelter costs and is subject to the half-income rule and the cap, so this overstates the deduction.
  4. The 20% term is computed in JavaScript floating point and rounded once with `Math.round`.
  5. `earnedIncomeRate` scale risk (see C-001): if it returns 20, the deduction is 20 times gross.
  6. Gross and net tests, assets, medical, dependent care and shelter cap are ignored.
  7. `maximize(benefitAmount)` picks the method with the larger benefit, with no check that the household elected SUA.
  8. When unsat, the failure branch reports every rule with a `z3Logic` as violated (`:3543-3554`), not the real unsat core.
- **Confidence:** High.

### C-019 Income variance and FNS tolerance parameters
- **Category:** Parameter
- **Priority:** P0
- **Source:** `seedProgramParameters.ts:89-110`.
- **Plain English:** Two thresholds are seeded: an income variance threshold and an FNS variance threshold.
- **Specification:**
  - Given a QC finding with a $55 difference
  - When compared against `fns_variance_threshold_cents` = 5,800
  - Then it is below the threshold (not counted) if the tolerance were applied.
- **Parameters:** 5,000 cents ($50), citing 7 CFR 273.12(a)(1); 5,800 cents ($58), citing "7 CFR Part 275". Both effective 2023-10-01.
- **Edge cases handled:** None.
- **Suspected defect:** 273.12(a)(1) is about reporting changes, not a $50 variance, so the citation does not support the value. Effective date 2023-10-01 means FY2024. The QC tolerance changes each fiscal year, so a single approved row is stale. The $58 value is plausible for FY2026 but not verifiable from the code.
- **Confidence:** Low.
- **SME question:** What does the $50 `income_variance_threshold_cents` represent, and what is the official QC tolerance for each fiscal year FY2024–FY2027?

### V-026 QC calc sheet (income and allotment)
- **Category:** Calculation, QC validation
- **Priority:** P0
- **Source:** `qcCaseReview.service.ts:362-411`, `413-486`, `511-527`, `529-548`, `550-617`.
- **Plain English:** The QC sheet totals sampled income, flags gross income above 130% (and 200%), and recomputes the allotment for agency, sample and agency-correct.
- **Specification:** Given sample wages $1,867 in a household of 1. When calculating, then net is (1867 − 20% − standard) and the allotment is the max allotment minus round(30% of net). `comparisonResult` is "Over-Issuance" if either comparison is positive.
- **Parameters:** `maxGross200 = round(limit × 200/130)`, rounding via `Math.round`, earned rate and standard deduction from config.
- **Suspected defect:**
  1. If a case has no income records, a hardcoded demo wage row (agency $1,267, sample $1,867, prior $1,775 / $1,753, correct $1,753) is injected (lines 472-483). Fabricated income can enter a QC result.
  2. Household size silently defaults to 1 on any error.
  3. Net income uses only the 20% earned deduction and the standard deduction, and treats all income as earned. Shelter, medical and dependent care are ignored, and the sheet uses `Math.round` where the engine uses ceil (V-005).
  4. The 130% warning ignores BBCE, and the over/under classification mixes signs of the two comparisons.
- **Confidence:** High

### V-027 QC error typing and review completeness
- **Category:** Validation
- **Priority:** P0
- **Source:** `qcCaseReview.service.ts:763-831`, `850-996`, `1028-1133`, `1135-1178`.
- **Plain English:** The error type is derived from allotment variances (NO_ERROR, COMP_I, COMP_II), and classified as agency or client error. Hybrid verification is advisory. `saveQCReview` writes an audit entry.
- **Specification:**
  - Given agency allotment $200, correct allotment $200, sample $180. When typed, then COMP_I.
  - Given agency $200, correct $230. When typed, then COMP_II, classified `agency_error` if the sample income equals the correct income.
  - Given any change to non-financial codes. When built, then `isError=false`.
- **Parameters:** Zero tolerance (any variance counts), hardcoded standard deductions 198 / 219 / 244 (lines 860-863), `jurisdictionCode='US'`.
- **Suspected defect:**
  - There is no QC dollar tolerance threshold.
  - Non-financial elements never produce errors (V-012).
  - `benefitCalculationAgreement` is hardcoded true (line 888).
  - `saveQCReview` creates a new random ID on every call and does not persist or validate completeness (`isComplete` is not enforced). Gateway failures are swallowed.
  - `caseType` is hardcoded `'active'`, so negative cases cannot be typed.
  - The standard deductions are stale, and the facts' `...Cents` fields receive dollar values.
- **Confidence:** High. SME question: what tolerance and COMP definitions apply under the current Handbook 310?

### V-028 QC review creation and tenant guards
- **Category:** Validation, authorization
- **Priority:** P1
- **Source:** `qcCaseReview.service.ts:163-185`, `194-243`, `694-750`.
- **Plain English:** Sample month must be `MM/YYYY` with month 1–12. Case and review access are checked against tenant and role, failing closed to false. A new review starts as `selected`, and the federal fiscal year rolls over in October.
- **Specification:**
  - Given sample month "13/2026". When resolving the policy as-of date, then it throws `POLICY_AS_OF_INVALID`.
  - Given the current month is October. When creating a review, then the fiscal year is the current year + 1.
- **Parameters:** FFY boundary (month index ≥ 9).
- **Suspected defect:** The date check lives only in `policyAsOfForSampleMonth`. `createQCReview` itself does not validate `sampleMonth`, and a duplicate review for the same case and month is not prevented.
- **Confidence:** High

### L-006 Comp I / Comp II error type and error classification
**Category:** Calculation / classification
**Priority:** P0
**Source:** `qcCaseReview.service.ts:104-106`, `qcCaseReview.service.ts:1135-1178`
**Plain English:** A review is "no error", "Comp I" (agency determination differs from the sample-month figure only) or "Comp II" (everything else). A found error is blamed on the agency or the client based on income values.
**Specification:**
```
Given final allotments agency=$300, sample=$250, agencyCorrect=$300
Then comp1Variance=50, comp2Variance=0 -> COMP_I

Given agency=$300, sample=$300, agencyCorrect=$250 (comp1=0, comp2=50)
Then COMP_II (falls through, since only comp1>0 && comp2==0 gives COMP_I)

Given agency=$300, sample=$250, agencyCorrect=$250
Then COMP_II

Given an error exists, agencyIncome != correctIncome and sampleIncome == correctIncome
Then 'agency_error'
Given sampleIncome != correctIncome
Then 'client_error'
Otherwise 'agency_error'
```
**Parameters:** there is no dollar tolerance. Equality is exact.
**Suspected defect:**
1. There is no error threshold. The federal QC tolerance, which has been $57 and is adjusted each fiscal year (7 CFR 275.12(f)), is not applied. Any $1 variance becomes an error.
2. The Comp I / Comp II meaning here is not the Handbook 310 one. Comp I is the agency-to-sample comparison and Comp II is agency-to-corrected.
3. `dollarVariance` and `isError` are strict inequalities.
4. When `sample != correct` the branch assigns `client_error`, even when the agency also erred.
5. `verifyWithHybridGateway` hardcodes `benefitCalculationAgreement = true` (`:888`) and never compares the gateway result to the deterministic result. The "Z3 cross-check" is a no-op.
6. The fallback demo data at `:472-483` (income $1,267, $1,867 and so on) is injected when a case has no income records. That produces fabricated QC findings for real cases.
7. The gross, net and standard-deduction numbers are hardcoded in the gateway call: 20% earned-income deduction and standard deductions of 198, 219 or 244 by household size (`:860-863`). These differ from the DB-driven values used at `:561`.
8. `stateOfResidence: 'US'` is also hardcoded.

**Confidence:** Medium
**SME question:** What is the current FY QC variance tolerance, and which comparison defines Comp I versus Comp II in your handbook version?

---

### L-007 Over/under-issuance result
**Category:** Calculation
**Priority:** P0
**Source:** `qcCaseReview.service.ts:597-617`, `qcCaseReview.service.ts:570-595`
**Plain English:** The comparison names the case Over-Issuance, Under-Issuance or Correct Issuance.
**Specification:**
```
Given agency allotment $400, sample $350, agencyCorrect $400
Then comp1=50, comp2=0, result 'Over-Issuance'
Given agency $400, sample $450, agencyCorrect $450
Then comp1=-50, comp2=-50 -> 'Under-Issuance'
Given comp1=+50 and comp2=-30 (mixed)
Then 'Over-Issuance' (the first branch wins)
```
**Parameters:** allotment = max(0, TFP − round(0.3 × net)), where net = gross − gross × earnedRate − standardDeduction.
**Suspected defect:**
1. The net-income formula only subtracts the earned-income deduction and standard deduction. It omits the dependent care, medical, excess shelter, and child support deductions.
2. It uses `Math.round` on the 30% figure.
3. Mixed-sign cases are labeled Over-Issuance.
4. It never applies the gross and net income eligibility tests, so it cannot produce an ineligible finding. Only the 130% gross test is computed, for a warning.
5. The 200% display figure is computed as `grossLimit × 200/130`. That is arithmetically a 200% FPL limit only if the DB limit is exactly 130% FPL.

**Confidence:** Medium
**SME question:** Is this simplified allotment intended as the QC reviewer's calc sheet, or should it mirror the full 273.10 budget?

---
