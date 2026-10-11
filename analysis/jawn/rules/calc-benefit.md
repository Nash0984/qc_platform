# JAWN SNAP rules: income tests, allotment, minimum benefit

### C-007 / V-001: Gross income test
**Category:** Eligibility  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` evaluateGrossIncomeTest; `rulesEngine.service.ts:264-281`
**Plain English:** Gross income must be at or below the limit; elderly/disabled households and categorical bypass skip it.
**Specification:** Given no bypass, gross over limit / Then fails; with elderly or disabled member / Then passes.
**Parameters:** 130% (BBCE 200% constant); cents in the calculator, dollars in `evaluate()`.
**Edge cases handled:** boundary is <=; missing limit passes in `evaluate()`.
**Suspected defect:** `bypassGross` skips the test with no state ceiling (165/185/200%); two paths with different units.
**Confidence:** Medium. SME: where is the BBCE ceiling enforced?

### C-008 / V-002: Net income test
**Category:** Eligibility  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` applyDeductions, evaluateNetIncomeTest
**Plain English:** Net income must be at or below the net limit; elderly/disabled status does not bypass it.
**Specification:** Given net over limit and no bypass / Then fails.
**Parameters:** 100%.
**Edge cases handled:** net floored at 0.
**Suspected defect:** limit table not staged.
**Confidence:** High.

### C-009 / V-003: Resource test
**Category:** Eligibility  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` evaluateAssetTest; `rulesEngine.service.ts:1218-1298`
**Plain English:** Resources at or below $3,000 ($4,500 elderly/disabled); BBCE or sentinel limit skips it.
**Specification:** Given $3,200, standard household, no bypass / Then fails.
**Parameters:** 300,000 / 450,000 cents; sentinel 999,999,900 = no limit.
**Edge cases handled:** state row then US row; missing row throws.
**Suspected defect:** missing asset value passes (fail-open); magic sentinel; US row query has no ORDER BY.
**Confidence:** Medium.

### C-010 / V-005: Allotment (max minus 30% of net)
**Category:** Calculation  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` calculateMonthlyBenefit; `z3Solver.service.ts:3475-3482` (verified)
**Plain English:** Benefit = maximum allotment minus 30% of net, never below 0.
**Specification:** Given net 28,600 cents, max 29,800 / Then 30% = ceil(8,580) = 8,580, benefit 21,220 cents.
**Parameters:** 30%; max allotments FY2026 298,546,785,994,1183,1421,1571,1789; +224 per extra person.
**Edge cases handled:** floored at 0.
**Suspected defect:** rounds up to the next CENT; the federal rule rounds 30% up to the next whole dollar (our qc-platform rule l33 does this). The z3 optimiser truncates (`div`) and calls that the federal rule in a comment.
**Confidence:** High.

### C-011 / V-005: Minimum benefit
**Category:** Calculation  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` calculateMonthlyBenefit; `rulesEngine.service.ts:1300-1306` (verified)
**Plain English:** Eligible 1-2 person households get at least the minimum benefit.
**Specification:** Given computed $10, minimum $24 / Then $24. Given computed $0 / Then $0.
**Parameters:** minimum read in dollars then *100 to cents; engine is in cents, so units match (earlier suspicion withdrawn).
**Edge cases handled:** size <= 2 only.
**Suspected defect:** `benefit > 0` guard denies the minimum when 30% of net meets the max; a lookup error silently sets the minimum to 0 (verified).
**Confidence:** High. SME: is the zero guard intended?

### C-012: Max allotment table
**Category:** Parameter  **Priority:** P0
**Source:** `_live/snapFallbackConstants.ts`; `seedProgramParameters.ts:145-157`
**Plain English:** Maximum benefit by size resets each October.
**Specification:** Given FY2026 / Then 298, 546, 785, 994, 1183, 1421, 1571, 1789.
**Parameters:** seed holds only the 1-person row (29,800 cents, expires 2026-09-30).
**Edge cases handled:** none.
**Suspected defect:** exact-size lookup, so sizes above the seeded rows throw.
**Confidence:** High on values.
