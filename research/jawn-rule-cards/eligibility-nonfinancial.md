# JAWN SNAP rules: eligibility-nonfinancial (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### V-006 Fail-closed config checks
- **Category:** Validation
- **Priority:** P0
- **Source:** `rulesEngine.service.ts:1060-1090`, `1140-1180`, `1275-1293`; `qcCaseReview.service.ts:375-383`, `561-568`.
- **Plain English:** Missing income limits, allotments, asset limits or standard deductions raise `DATABASE_CONFIG_ERROR` or `DATABASE_UNAVAILABLE` with "manualReviewRequired". No determination is produced.
- **Specification:**
  - Given no SNAP income limit row for household size 9. When calculating, then it throws `DATABASE_CONFIG_ERROR` and nothing is determined.
  - Given the QC gross-limit source is not `'database'`. When building the calc sheet, then it throws.
- **Parameters:** Error prefixes (`DATABASE_CONFIG_ERROR`, `DATABASE_UNAVAILABLE`).
- **Edge cases handled:** Federal (`US`) fallback rows are used where a state row is missing.
- **Suspected defect (inconsistent fail-closed):**
  - An empty deduction table silently uses stale defaults (V-004).
  - A min-benefit error falls to 0 (V-005).
  - A categorical lookup error is swallowed with "no bypass applied" (lines 1211-1215). That wrongly denies BBCE households instead of routing to manual review.
  - `evaluate()` is fail-open (V-008).
  - `getHouseholdSize` defaults to 1 on any error (V-026).
- **Confidence:** High

### V-007 Categorical eligibility lookup
- **Category:** Eligibility, bypass
- **Priority:** P0
- **Source:** `rulesEngine.service.ts:1182-1223`.
- **Plain English:** If the caller supplies a categorical code or name, the engine finds the matching active DB rule and applies its gross, net and asset bypass flags.
- **Specification:**
  - Given `categoricalEligibility="BBCE"` matches an active row with all three bypass flags true. When calculating, then the gross, net and asset tests are all bypassed.
  - Given the string matches no row. When calculating, then no bypass is applied and there is no warning or error.
- **Parameters:** Match key is `(code ?? name)`. Active rows only, ordered by `effectiveDate` descending.
- **Edge cases handled:** None for effective-date windows.
- **Suspected defect:**
  - The categorical status is a caller-asserted string. The engine does not verify that the household received a qualifying TANF-funded service or benefit.
  - There is no check of `endDate` or the effective window.
  - `categoricalRuleId` is looked up by `ruleCode` only, so name matches yield an undefined ID in the audit snapshot.
  - An unmatched string is a silent no-op.
- **Confidence:** High. SME question: who certifies categorical status upstream, and is the unmatched-string case a data error?

### V-008 Legacy `evaluate()` rule set
- **Category:** Eligibility (fallback and cross-validation)
- **Priority:** P0
- **Source:** `rulesEngine.service.ts:264-324` (rule definitions), `569-676` (evaluation). Callers are documented at lines 11-52.
- **Plain English:** A thin four-rule check (gross, asset, citizenship, household size). It is the fallback when Z3 throws, and it always runs for cross-validation.
- **Specification:**
  - Given a limit that is not preloaded. When evaluated, then the gross rule returns true and logs a warning.
  - Given assets $5,000 against the standard $3,000 limit for an elderly household. When evaluated, then asset fails, while `calculateEligibility` would allow $4,500.
- **Parameters:** Limits are pulled from `snap_asset_limits` and income limits. The asset limit is always the standard-household limit.
- **Edge cases handled:** None for elderly, BBCE or net.
- **Suspected defect:**
  - Missing limits pass (fail-open).
  - There is no net test, no elderly/disabled gross exemption, and no BBCE logic. This diverges systematically from `calculateSnapEligibility` and produces false divergence signals.
  - `isEligible` equals "no failed rules".
  - `HybridEligibilityResult` hardcodes `isResident: true` (line 1658) and `benefitGuardrail = null` (line 1682).
  - The facade call passes dollar amounts into `...Cents` field names.
- **Confidence:** High

### V-009 Citizenship and immigration status
- **Category:** Eligibility
- **Priority:** P0
- **Source:** `rulesEngine.service.ts:300-314`. Document requirement in `documentCompleteness.service.ts:40-72`.
- **Plain English:** The household passes if at least one member is a citizen or qualified alien, or has unknown status.
- **Specification:**
  - Given members [undocumented, undocumented]. When evaluated, then it fails.
  - Given members [undefined status]. When evaluated, then it passes.
  - Given members [citizen, undocumented]. When evaluated, then it passes.
- **Parameters:** Status strings `citizen` and `qualified_alien`.
- **Edge cases handled:** An empty member list passes.
- **Suspected defect:**
  - Eligibility is evaluated at household level, not per individual. Ineligible members should be excluded with pro-rated income.
  - "Qualified alien" is treated as eligible with no category check, no 5-year bar, and no reflection of P.L. 119-21 narrowing of eligible noncitizen categories.
  - Unknown status passes.
  - SNAP does not require `CITIZENSHIP_STATUS` in its document list.
- **Confidence:** Medium. SME question: which noncitizen categories does the post-OBBBA implementation recognize, and is it applied per member?

### V-010 Student exclusion
- **Category:** Eligibility
- **Priority:** P0
- **Source:** `federal-baseline.rules.ts:333-352`; `seedZ3FormalRules.ts:482` and 1648-1660.
- **Plain English:** Students aged 18–49 enrolled at least half-time in higher education are ineligible unless they meet an exemption. Z3 asserts `not studentEnrolled`.
- **Specification:**
  - Given a 20-year-old half-time student working 10 hours a week and no exemption flag. When the gateway sets `studentEnrolled=true`, then the assertion fails (ineligible).
  - Given the same student working 20 hours a week. When the gateway computes exemptions, then `studentEnrolled=false` and it passes.
- **Parameters:** Age range 18–49, 20 hours a week (from description text only).
- **Edge cases handled:** The gateway is said to pre-compute exemptions.
- **Suspected defect:** The Z3 rule is only the final boolean. The age band, half-time test and exemption logic are not in the staged executable code, only in the description. The description says "receiving TANF or general assistance", which is narrower than 273.5(b). The description also covers only "child under age 6".
- **Confidence:** Medium. SME question: where is the exemption logic that sets `studentEnrolled`, and is it tested against 273.5(b)?

### V-011 SSI "non-pass-through" exclusion
- **Category:** Eligibility
- **Priority:** P0
- **Source:** `federal-baseline.rules.ts:363-383`; `seedZ3FormalRules.ts:512`.
- **Plain English:** SSI recipients are ineligible for SNAP in states without a pass-through arrangement.
- **Specification:** Given an SSI recipient in a state where `receivingSsiInNonPassThroughState=true`. When the axiom is checked, then it fails (ineligible).
- **Parameters:** The predicate is gateway-injected.
- **Edge cases handled:** California is named as the pass-through state.
- **Suspected defect:** The premise appears inverted. SSI recipients are generally SNAP-eligible, and the California cash-out arrangement was the narrow exception. Applied literally to most states, this would deny SNAP to SSI recipients. Also, `crossProgramQC.service.ts:90-93` says "SSI recipients receiving Medicaid are categorically eligible for SNAP", which contradicts this axiom.
- **Confidence:** Low. SME question: what is the intended policy for SSI recipients, and which states does the predicate flag?

### V-012 SSN, residency, work registration and disqualifications
- **Category:** Eligibility (not implemented in the deterministic engine)
- **Priority:** P0
- **Source:** `qcCaseReview.service.ts:619-689` (data questions), `1109-1130` (non-financial element codes), `rulesEngine.service.ts:1527-1532` (SSN checklist), `1658`.
- **Plain English:**
  - SSN, work registration, IPV, fleeing felon, child support and E&T sanction are only placeholder QC questions. Their answers and `isError` are hardcoded (null / false).
  - The document checklist requires a physical Social Security card for every member.
  - Residency is hardcoded true.
- **Specification:** Given a member disqualified for failing to provide an SSN. When the QC element codes are built, then E120 is `isError=false` and the variance is null.
- **Parameters:** Element codes E100–E170.
- **Suspected defect:** There is no executable SSN requirement (applicant applies for or provides an SSN), no work-registration exemptions, and no residency test. QC cannot detect any non-financial error. Requiring the card itself exceeds 7 CFR 273.6.
- **Confidence:** High. SME question: are these handled in a module outside the staged files?

### V-018 Document completeness and staleness
- **Category:** Validation, review completeness
- **Priority:** P0
- **Source:** `documentCompleteness.service.ts:40-72`, `74-96`, `108-119`, `172-181`; axioms at `seedZ3FormalRules.ts:1353-1430`.
- **Plain English:** SNAP requires verified income, identity and residence documents. Income proof is stale after 30 days. Residence proof is stale after 90 days (MD 30, PA and PHL 60). Identity and citizenship proofs never go stale.
- **Specification:**
  - Given the latest valid income verification 31 days ago. When completeness is computed, then income is stale and completeness is under 100%.
  - Given no documents on the case. When computed, then all three are missing (0%).
- **Parameters:** `INCOME_VERIFICATION=30`, `RESIDENCE_VERIFICATION=90` (MD 30, PA/PHL 60), `IDENTITY_VERIFICATION=0` (never stale), unknown program defaults to the SNAP list.
- **Suspected defect:**
  - Staleness runs from `verifiedAt`, not the document date.
  - The state windows were authored for LIHEAP utility bills and are applied to SNAP residence.
  - `ABAWD_WORK_REQUIREMENT` and `SHELTER_DOCUMENT` types exist but are not required for SNAP.
  - 7 CFR 273.2(f)(1)(iii) does not set a 30-day proof recency window, and the 90-day utility citation (273.9(d)(6)(ii)) looks unsupported.
  - An unknown program silently inherits SNAP requirements.
- **Confidence:** Medium. SME question: what are the real income-verification and residence recency rules, and are they state options?

### V-019 Expedited service trigger
- **Category:** Eligibility, timeliness
- **Priority:** P0
- **Source:** `federal-baseline.rules.ts:512-533`; `seedZ3FormalRules.ts:661` and 1704-1716.
- **Plain English:** If gross income is below $150 and liquid resources are $100 or less, benefits must be issued within 7 days.
- **Specification:**
  - Given gross $120 and liquid resources $80. When checked, then `expeditedServiceGranted` is implied true.
  - Given gross $300 and liquid resources $50. When checked, then the rule does not trigger.
- **Parameters:** $150 / 15,000 cents, $100 / 10,000 cents, 7 days.
- **Suspected defect:** Only one of the expedited paths is encoded. The household whose combined income and resources are less than rent plus utilities, and the migrant/seasonal farmworker path, are missing. The rule is a one-way implication.
- **Confidence:** Medium

### C-023 Expedited service
- **Category:** Eligibility / timeline
- **Priority:** P0
- **Source:** `seedZ3FormalRules.ts:653-681` (`fr_fed_snap_expedited_service_compound`).
- **Plain English:** A household with monthly gross income under $150 and liquid resources of $100 or less must get benefits within 7 days.
- **Specification:**
  - Given gross income $120 (12,000 cents) and liquid resources $80 (8,000 cents)
  - When the axiom is evaluated
  - Then expedited service is required.
  - Given gross $120 and resources $150
  - Then no mandate from this rule.
- **Parameters:** 15,000 cents (strictly less than), 10,000 cents (at or below), 7 days.
- **Edge cases handled:** Both conditions must hold.
- **Suspected defect:** Federal rules also grant expedited service when shelter costs exceed income plus liquid resources, and to destitute migrant and seasonal farmworker households. Those paths are missing. The ≥$150 / >$100 boundaries match the rule.
- **Confidence:** Medium.
- **SME question:** Are the other two triggers handled elsewhere?
