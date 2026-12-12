# JAWN SNAP rules: abawd (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### C-020 ABAWD work-hours test and parameters
- **Category:** Eligibility
- **Priority:** P0
- **Source:** `abawdVerification.service.ts:20-31, 218-245, 476-527`; `seedProgramParameters.ts:52-83`; `federal-baseline.rules.ts:157-174` (`fr_fed_abawd_3month_limit`); `seedZ3FormalRules.ts:1431-1446`.
- **Plain English:** Able-bodied adults without dependents aged 18 through 64 get 3 months of benefits in 36 months unless they work 80 hours a month or meet an exemption. The system checks SWICA wage-record hours.
- **Specification:**
  - Given an ABAWD with 250 SWICA hours across the three prior quarters
  - When verified
  - Then status is `auto_verified` (250 ≥ 240).
  - Given 200 hours
  - Then `insufficient_hours`.
- **Parameters:** 20 hours/week, 80 hours/month, 240 hours/quarter (the seed holds them as text, effective 2018-02-07). Age ceiling 64 (OBBBA, July 4, 2025). 3 months in 36.
- **Edge cases handled:** All-stub wage records route to manual review.
- **Suspected defect:**
  1. The test sums hours across a window of three quarters but compares the total to 240, which is one quarter's worth. Nine months of hours would pass at 240 total (about 27 hours a month).
  2. Federal rule is 80 hours in each month, so a quarterly total hides monthly gaps.
  3. SWICA wage data is dollars per quarter, usually without hours. `hoursWorked` may be derived.
  4. The seed's `effectiveDate` 2018-02-07 and its 54-year age ceiling are not in the seed rows (the ceiling is only in `federal-baseline.rules.ts`).
  5. Citation "OBBBA § 3101" and "P.L. 119-21 § 2001" (`seedZ3FormalRules.ts:1440,1445`) do not match § 10102.
  6. OBBBA also narrowed exemptions (veterans, homeless, former foster youth) and added parent-of-child-14+ rules, none of which is modelled here.
- **Confidence:** Medium.
- **SME question:** Should the hours test be monthly (80 each month) with a rolling 3-month check, and which constant is canonical (`shared/abawdPolicyConstants.ts` is not staged)?

### V-013 ABAWD 3-in-36 time limit
- **Category:** Eligibility, time limit
- **Priority:** P0
- **Source:** `federal-baseline.rules.ts:157-174`; `seedZ3FormalRules.ts:306-318` and 1592-1602.
- **Plain English:** Non-exempt ABAWDs aged 18–64 who are not working 80 hours a month get 3 countable months of SNAP in 36 months.
- **Specification:**
  - Given `abawdCountableMonths=3`. When checked, then it passes.
  - Given `abawdCountableMonths=4`. When checked, then it fails.
- **Parameters:** Limit 3, window 36 months, `ABAWD_MAX_AGE=64` (used only in description text).
- **Edge cases handled:** Description claims exempt populations and waived areas are excluded.
- **Suspected defect:** The assertion is unconditional on the count, so exemptions, waivers and compliant months must be excluded from the count before it reaches Z3. That logic is not in the staged files. The 64-year age ceiling is only a description string and a constant, not an executable guard.
- **Confidence:** Medium. SME question: where is `abawdCountableMonths` computed, and does it exclude exempt and waived months?

### V-014 ABAWD exemptions and area waiver
- **Category:** Eligibility, exemption
- **Priority:** P0
- **Source:** `federal-baseline.rules.ts:391-408` (compound), `451-471` (area waiver); `seedZ3FormalRules.ts:540`, 600.
- **Plain English:**
  - A person who is both disability-verified AND enrolled in E&T is exempt.
  - In an FNS-waived area, anyone meeting the ABAWD definition is time-limit exempt.
- **Specification:** Given `disabilityVerified=true` and `inEtProgram=false`. When checked, then the compound axiom does not conclude `abawdExempt`.
- **Parameters:** Predicates `disabilityVerified`, `inEtProgram`, `areaWaiverActive`.
- **Suspected defect:**
  - Both rules are implications (`=>`), so they can only conclude an exemption. Nothing forbids `abawdExempt` being asserted false.
  - A disability that makes the person unfit for work should exempt them on its own, so the conjunctive condition is too narrow.
  - The waiver chain does not reflect the P.L. 119-21 §10102 limits on waivers.
  - The list of mandatory exemptions (child-in-household age threshold, pregnancy, and others) is not encoded. The CA text uses "child under 6" (V-022).
- **Confidence:** Medium. SME question: which exemption list does the product intend, and who sets `abawdExempt`?

### V-015 SWICA wage cross-match, 240 hours
- **Category:** Validation, work verification
- **Priority:** P0
- **Source:** `abawdVerification.service.ts:401-568`; threshold at 523-527; constant at 14 and 31.
- **Plain English:** Wage records from the state wage system are totaled. At 240 hours or more the person is auto-verified. Below 240, the result is "insufficient hours". Stub data goes to manual review. A missing adapter or an adapter error returns "no_adapter".
- **Specification:**
  - Given live SWICA records totaling 312 hours across the three look-back quarters. When cross-matched, then `auto_verified`.
  - Given live records totaling 200 hours. When cross-matched, then `insufficient_hours`.
  - Given all records flagged `stub:true`. When cross-matched, then `manual_review`.
  - Given an adapter that throws. When cross-matched, then `no_adapter`.
- **Parameters:** `ABAWD_MIN_HOURS_PER_QUARTER=ABAWD_REQUIRED_QUARTERLY_HOURS` (assumed 240, file not staged). Look-back is the 3 completed quarters (lines 218-245).
- **Edge cases handled:** The `stub` flag, the empty list, and missing `hoursWorked` (treated as 0). Audit write failures are swallowed.
- **Suspected defect:**
  1. The test sums hours across up to 3 quarters (9 months) and compares against 240. That is about 27 hours a month, not 80 hours in each month. A person could pass with a single month of work.
  2. Quarterly wage data normally carries wages, not hours.
  3. An empty record list maps to `insufficient_hours`, not manual review.
  4. An adapter error maps to `no_adapter`, which hides the failure.
  5. `auto_verified` could bypass worker review.
- **Confidence:** Medium. SME question: is the 240 threshold meant per month (80) or per quarter, and may SWICA data alone auto-verify?

### V-016 "Senior ABAWD Shield" (comment only)
- **Category:** Eligibility, exemption
- **Priority:** P0
- **Source:** `abawdVerification.service.ts:100-116` (doc comment only).
- **Plain English:** The comment describes a function that exempts members aged 55–64 under 7 USC 2015(o)(3)(B). No function body follows the comment.
- **Specification:** Given a household member aged 58. When the comment is read, then it implies exemption, but no executable code does this.
- **Parameters:** Ages 55–64.
- **Suspected defect:** The behavior is supported only by a comment, and it contradicts the file's own other sources. The Z3 baseline says the age ceiling moved from 54 to 64 (P.L. 119-21 §10102), so 55–64 is now subject to the rule. If the function exists elsewhere, it would wrongly exempt that cohort.
- **Confidence:** High that no executable code exists in this file. SME question: is there an implementation elsewhere, and what age does it use?

### V-017 ABAWD 80-hour document rule
- **Category:** Validation
- **Priority:** P1
- **Source:** `seedZ3FormalRules.ts:1431-1445`; `federal-baseline.rules.ts` equivalent.
- **Plain English:** Work verification documents must show at least 80 hours of qualifying work, workfare or E&T in the benefit month.
- **Specification:**
  - Given `verifiedHours=79`. When checked, then it fails and routes to worker review.
  - Given `verifiedHours=80`. When checked, then it passes.
- **Parameters:** 80 hours, age 18–64.
- **Suspected defect:** The citation "P.L. 119-21 § 2001 (OBBBA § 3101)" does not match the §10102 used elsewhere. It also conflicts with V-015's 240-hour quarterly threshold.
- **Confidence:** Medium

