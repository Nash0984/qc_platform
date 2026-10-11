# JAWN SNAP rules: deductions (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn. `_live/*` files are cited by function name. Verified = I read the cited lines.

### C-001: Earned income deduction (20%)
**Category:** Calculation  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` applyDeductions; `rulesEngine.service.ts:1092-1127`; `_live/snapFallbackConstants.ts`
**Plain English:** 20% of earned income is deducted.
**Specification:** Given earned income 100,000 cents / When deductions run / Then deduction = floor(100000*20/100) = 20,000 cents.
**Parameters:** earnedIncomePercent 20 (engine) vs 0.2 (fallback constant); unit cents.
**Edge cases handled:** rate and amount come from DB rows.
**Suspected defect:** two scales for one parameter (20 vs 0.2); `z3Solver.service.ts:3449` multiplies gross by the rate as a decimal. Floors at the cent.
**Confidence:** Medium. SME: is `snap_deductions.percentage` stored as 20 or 0.20?

### C-002 / V-004: Standard deduction
**Category:** Calculation  **Priority:** P0
**Source:** `rulesEngine.service.ts:1092,1113-1116` (verified); `_live/snapFallbackConstants.ts`; `qcCaseReview.service.ts:858-863` (verified); `z3Solver.service.ts:3442-3447` (verified)
**Plain English:** Standard deduction depends on household size.
**Specification:** Given FY2026 fallback table / When size is 4 / Then $223; size 1-3 $209; 5 $261; 6+ $299.
**Parameters:** engine default 19,800 cents ($198, FY2024); QC hardcodes 198/219/244; z3 fallback $204 (FY2025).
**Edge cases handled:** table lookup by first row with maxHouseholdSize >= size.
**Suspected defect:** stale single default; DB loop overwrites on each match with rows ordered effectiveDate DESC, so the oldest row wins (verified); QC tiers 219/244 are not federal.
**Confidence:** Medium. SME: one `snap_deductions` row per size tier?

### C-003: Medical deduction (elderly/disabled)
**Category:** Calculation  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` applyDeductions; `rulesEngine.service.ts:1095`
**Plain English:** Medical expenses above $35 are deducted for elderly or disabled households.
**Specification:** Given $150 medical and threshold 3,500 cents / When elderly / Then 11,500 cents; non-elderly 0.
**Parameters:** 3,500 cents (engine); 35 dollars (fallback).
**Edge cases handled:** floored at 0.
**Suspected defect:** `hasElderly` and `hasDisabled` both set from one flag (`jawnBenefitCalculationEngine.service.ts:165-166`); no standard medical deduction option.
**Confidence:** Medium. SME: do supported states use SMD?

### C-004: Dependent care deduction
**Category:** Calculation  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` applyDeductions
**Plain English:** Dependent care costs are deducted in full.
**Specification:** Given 30,000 cents / When deductions run / Then 30,000 cents.
**Parameters:** none, no cap.
**Edge cases handled:** missing = 0.
**Suspected defect:** no work-related-purpose check; omitted from QC engines (C-014, C-018).
**Confidence:** Medium. SME: is the purpose check done upstream?

### C-005: Excess shelter deduction
**Category:** Calculation  **Priority:** P0
**Source:** `_live/SNAPCalculationModel.ts` applyDeductions
**Plain English:** Shelter cost above half of income after other deductions, capped unless elderly or disabled.
**Specification:** Given gross 1500, earned 1500, std 209, shelter 1200 / When run / Then half = floor(991/2)=495, excess 705, under cap 744, net 286.
**Parameters:** cap 74,400 cents ($744 FY2026; $712 FY2025).
**Edge cases handled:** no cap for elderly/disabled; internet fee excluded (P.L. 119-21 s.10104, tier 2).
**Suspected defect:** SUA and utilities never enter the production path; floor on half; income before shelter not floored at 0 so half can go negative.
**Confidence:** High on arithmetic, Medium on utility treatment.

### C-006: Shelter cap and SUA year handling
**Category:** Parameter  **Priority:** P0
**Source:** `rulesEngine.service.ts:1094,1122`; `seedProgramParameters.ts:145-157`
**Plain English:** The cap resets each October.
**Specification:** Given FY2027 starts 2026-10-01 / When the seed row expires 2026-09-30 / Then FY2027 values must exist.
**Parameters:** $744 (FY2026). qc-platform already holds FY2027 values.
**Edge cases handled:** none for rollover.
**Suspected defect:** no FY2027 seed in the files.
**Confidence:** High. SME: are FY2027 values loaded?

### C-013: Annual-to-monthly conversion
**Category:** Calculation  **Priority:** P1
**Source:** `jawnBenefitCalculationEngine.service.ts:148-181`
**Plain English:** Annual inputs are divided by 12 and rounded to cents field by field.
**Specification:** Given annual wages 18,000 and unearned 1,000 / When converted / Then earned 150,000, unearned 8,333, gross 158,333 cents.
**Parameters:** divisor 12.
**Edge cases handled:** missing values undefined.
**Suspected defect:** independent rounding can break gross = earned + unearned; no weekly/biweekly conversion.
**Confidence:** High.
