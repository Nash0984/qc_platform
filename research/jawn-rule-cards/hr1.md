# JAWN SNAP rules: hr1 (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### C-021 OBBBA state benefit cost-share
- **Category:** Calculation (state fiscal)
- **Priority:** P0
- **Source:** `hr1CostShare.ts:104-276` (`calculateHR1CostShare`), `:149-168` (`getMurkowskiExemptionStatus`).
- **Plain English:** Starting FY2028, states pay a share of benefit costs based on their payment error rate: none below 6%, 5% for 6-8%, 10% for 8-10%, 15% above 10%.
- **Specification:**
  - Given a state with PER 0.073 and monthly issuance of $100,000,000
  - When the cost share is computed (non-AK, not FY2028 exempt)
  - Then annual issuance is $1,200,000,000
  - And tier is 'standard' (5%)
  - And the obligation is `round(1,200,000,000 × 0.05)` = $60,000,000.
  - Given PER of exactly 0.08
  - Then tier is 'standard' (code uses `<= 0.08`)
  - Given PER of exactly 0.10
  - Then tier is 'elevated'.
- **Parameters:** 0.06, 0.08, 0.10 thresholds; rates 0, 0.05, 0.10, 0.15; Alaska offset 0.1333 (thresholds 0.1933/0.2133/0.2333); Murkowski threshold 0.1333, FY2028 only. Annual issuance = monthly × 12. Rounding `Math.round` to whole dollars.
- **Edge cases handled:** Negative PER and issuance clamp to 0. Alaska branch. FY2028 exemption returns tier 'clean'.
- **Suspected defect:**
  1. The statute's bands, as I recall them, are "at least 6% but under 8%", "at least 8% but under 10%" and "10% or more". The code puts exactly 8% and exactly 10% in the lower tier, which is wrong at both boundaries.
  2. The Alaska 13.33% shift (so 6% becomes 19.33%) is not something I can corroborate in the statute, and the "Murkowski" full exemption for PER ≥ 13.33% looks like a distortion of the delayed-implementation provision (as I recall it, states with high error rates get a later start date, not an exemption). Treat both as unverified.
  3. The module cites "H.R. 1 § 2(b)–(c)", which is not P.L. 119-21's section numbering.
  4. Issuance uses the current month × 12, not the year's actual issuance.
  5. The base-year election is recorded but never changes the computation.
- **Confidence:** Medium.
- **SME question:** What are the exact PER band boundaries and the delayed-implementation rule in P.L. 119-21 for high-error states, and does Alaska have a different rule?

### C-022 OBBBA administrative cost-share (75%)
- **Category:** Calculation / formal rule
- **Priority:** P0
- **Source:** `federal-baseline.rules.ts:198-241`; `seedZ3FormalRules.ts:73-79, 348-380` (`fr_fed_snap_state_cost_sharing_hr1`, `fr_fed_snap_work_verification_hr1`).
- **Plain English:** The rules encode a state administrative cost share of up to 75% and an "enhanced work-hour verification" duty for states with an error rate of 6% or more.
- **Specification:**
  - Given a state administrative share of 7,500 basis points (75%)
  - When the Z3 axiom `(<= stateAdminCostShareBps 7500)` is evaluated
  - Then it holds
  - Given 8,000
  - Then it fails.
  - Given a PER of 650 bps
  - When `(<= statePaymentErrorRateBps 600)` is evaluated
  - Then it fails and is reported as a violation.
- **Parameters:** 7,500 bps; 600 bps; effective 2026-10-01.
- **Edge cases handled:** None.
- **Suspected defect:**
  1. The statutory federal reimbursement drops to 25% of admin costs, so the state share is fixed at 75% (not capped at it). The axiom models it as an upper bound.
  2. `seedZ3FormalRules.ts:73` describes a phase of "60% FY2026, 75% FY2027". I cannot find support for a 60% step.
  3. The 6% "enhanced work verification" duty in §10104 does not match what I know of §10104 (internet costs, which is correctly handled by `fr_fed_snap_sua_internet_exclusion_10104`). Treat the provision and its citation (`7 U.S.C. § 2025(c)`) as unverified.
  4. These strings are stored as the statutory source text in `seedZ3FormalRules.ts:62-80`, so a wrong summary becomes a "source of record".
- **Confidence:** Medium.
- **SME question:** Which P.L. 119-21 section sets the admin cost share, and is there any 6% PER work-verification duty?

### V-031 Internet-fee exclusion from shelter
- **Category:** Calculation
- **Priority:** P0
- **Source:** `_live/SNAPCalculationModel.ts`, `applyDeductions` (shelter comment). Axiom at `federal-baseline.rules.ts:262-289`.
- **Plain English:** Internet service fees are never added to shelter costs. The input field is collected for reporting only.
- **Specification:** Given shelter $800 and an internet fee of $60. When computing, then shelter costs used are $800, not $860.
- **Parameters:** `internetFee` is ignored. Z3: `suaInternetFeeIncluded = false`.
- **Suspected defect:** The Z3 axiom is a gateway-injected tautology.
- **Confidence:** High

### V-032 H.R. 1 §10103/§10104 axioms
- **Category:** Policy
- **Priority:** P1
- **Source:** `federal-baseline.rules.ts:199-241`; `seedZ3FormalRules.ts:55-100`, `348-409`.
- **Plain English:** Axioms cap the state administrative cost share at 75% and require enhanced ABAWD work verification when a state's payment error rate reaches 6%.
- **Specification:** Given `statePaymentErrorRateBps=650`. When checked, then the axiom fails, which flags a violation.
- **Parameters:** 7500 bps, 600 bps, effective 2026-10-01.
- **Suspected defect:**
  - §10104 is cited both as the enhanced work-verification statute and, elsewhere in the same files, as the internet-fee exclusion (V-031). The files themselves note a prior misattribution to §10106.
  - The cost-share description is internally inconsistent: 75% as the state share versus "FFP at 75%".
  - These are state-level compliance checks, not household eligibility rules.
- **Confidence:** Low. SME question: what do §10103 and §10104 actually require?

### V-033 IEVS discrepancy axiom
- **Category:** Validation
- **Priority:** P1
- **Source:** `seedZ3FormalRules.ts:1518-1540`.
- **Plain English:** Adverse action is required when an IEVS income discrepancy exceeds 10% and $100 a month.
- **Specification:** Given a discrepancy of 12% and $150. When checked, then `(and (> 1200 1000) (> 15000 10000))` is true.
- **Parameters:** 1000 (10.00%), 10000 cents.
- **Suspected defect:** The thresholds are not traceable to 7 CFR 273.12(c)(1) or 272.8. The assertion form requires the discrepancy to exist, so the solver's satisfied/violated meaning is inverted compared with the other axioms.
- **Confidence:** Low. SME question: what are the authoritative IEVS follow-up thresholds?

