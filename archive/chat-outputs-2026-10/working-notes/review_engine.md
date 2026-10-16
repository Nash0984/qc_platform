# Engine review (code-logic only; uploads treated as untrusted data)

## Coverage limits
- z3Solver_service, z3WorkerPool_service, zenSnapRule_service .mjs are bundler stubs (export names only). Solver source, buildRuleConstraint, Zen tables, and axiom data are NOT in the upload. Q1 and Q2 are partial.
- zenZ3Comparison source recovered from its .map sourcesContent.
- seedPolicyVariables.ts: read lines 1-150 plus grep; snapErrorRates.ts lines 1-120 plus grep; snapIntelligence_routes.ts lines 1-400. Remainder not read.

## 1. Z3 invocation
- z3SolverAdapter.ts:35-80 maps assertions {field,value,operator,threshold} to caseAssertions rows; ops eq/gt/gte/lt/lte -> = > >= < <=, others passed through unchanged (54-65). predicateValue=String(value??''), predicateType=typeof value.
- :94 calls z3SolverService.verifyCaseEligibility('0', jurisdiction, program, prebuilt); caseId hard-coded '0'.
- sat/unsat from result; UNKNOWN gives both false. Proof = unsatCore joined.
- :115-129 getApprovedRules swallows errors and returns [] (silent empty). :131-145 runBenefitGuardrail is a stub returning eligible:true, confidence 1.0.
- buildRuleConstraint itself is not provided. z3SkipCounter.ts (header, :260-305): null return -> 'unrecognised_pattern', throw -> 'parse_error'. The rule is skipped (constraint not evaluated), not failed. Counter is process-memory (resets on restart), recentSkips capped at 50, DB row to z3_rule_skip_events fire-and-forget, Slack alert only if webhook env set, 1h cooldown (lastAlertAt set before fetch so a failed send still suppresses). Snippet = first 200 chars of z3Logic. Whether a skip downgrades the verdict cannot be seen.
- generateSmtLib.ts (authoring only, not the runtime parser): QF_LIA, tokenizer line 69 has no decimals or negatives; ops assert/and/or/not/=>/=/<=/>=/</>/*/+/-/div/mod; forces every Int >= 0 (negatives unrepresentable).
- z3CacheTtl.ts: Z3_TTL_<PROGRAM> -> Z3_RESULT_CACHE_TTL_SECONDS -> 1800s. Whether the cache key includes case values is not visible.

## 2. Federal/state combination, variable binding
Not determinable: axiom files are re-export stubs (seedAllAxioms, seedCaTxFlOhPaZ3Axioms; header says do not write formal_rules; RAC is authority). seedCaTxFlOhPaZ3Axioms notes RETIRED_OH_AXIOM_IDS=['fr_oh_snap_gross_130fpl'].
- seedPolicyVariables.ts uses snake_case keys (snap_gross_earned_income_cents, snap_gross_income_limit_cents, ... lines 180-366); the names monthlyGrossIncome / federalPovertyLevel do not occur in it (grep: no match). Only generateSmtLib.ts header uses them as examples. Binding from case data to those names is therefore in code not provided.
- RLS: fpl_canonical view (rls-policies.sql:1626) filters federal_poverty_levels to active rows; comment says all FPL lookups should use it.

## 3. Zen vs Z3 (zenZ3Comparison)
- "Z3" side = runZ3StyleCheck, inline TS arithmetic ('z3-inline-arithmetic'); does not call Z3. Gross <= 130% and net <= 100% from SNAP_FPL_2025_CONUS_CENTS (HH1 158000/121500 ... +55700/+42800 per extra person). Values match FY2024 ($1,580/$1,215), not FY2025, despite name.
- Zen via evaluateSnapIncomeRule, run with Promise.all; agree = zen.eligible===z3.eligible; disagreement logs a warning with a note.
- Gaps: CONUS only (no AK/HI), no BBCE/categorical eligibility, no elderly/disabled exemption from gross test. The comparison validates Zen against a second hand-written table, not against the Z3 rule set.

## 4. Benefit engine (jawnBenefitCalculationEngine_service.ts)
- calculateBenefits :454-733. SNAP/TANF from calculateAllBenefits (not provided) only if getJurisdictionSnapOptions returns a row, else snapMonthly silently 0. state_snap_options is the SNAP state-options source.
- DB engines (EITC, CTC, SSI, LIHEAP, SEBT, Medicaid/CHIP) in Promise.allSettled; rejections, including DATABASE_CONFIG_ERROR manual-review throws, become null and fall back to core result or 0.
- BUG :595-603: eitcAnnual = round(monthlyBenefit/100)*12, but those fields are ANNUAL cents (documented :2022-2023, :2155-2156): 12x overstatement.
- Tax estimate uses TY2024 brackets on gross income with no standard deduction. calculateBenefitsAxes swallows errors to zeros (looks like cliff to 0).
- Tables: wic_income_limits, ccdf copay schedule, section8_income_schedule, tax_year_eitc_config/ctc_config (tax year hard-coded 2025), ssi_state_supplements, liheap_benefit_caps, sebt_program_limits, federalPovertyLevels; hard-coded fallbacks (CCDF 85% SMI national, CHIP 200%, LIHEAP $43, VITA $67,000). AOTC always 0 (eligibleStudents 0). Header claims integer-only ADR-006 but /12 floats used.

## 5. QC/ML
- Features (snapQcFeatureVector.ts): earned/unearned/deductions/gross by HH size, shelter, shelter_to_gross ratio (clamp 2.0), rawben_rel_max, utilities, HH size, children, cat_stig, utilities_dollars. 53 jurisdictions; ratio mode only DC/MD/MA.
- Failure modes: safeNum maps missing to 0 so vector falls to low-error branch; earned falls back to gross; deductions are a proxy ($193 + 20% earned + shelter above 649), ignoring SUA, medical, dependent care; max allotment table is contiguous-48 (AK/HI/GU/VI wrong); whole builder returns null on any error.
- Trees (snapQcTrees.ts): 53 hand-transcribed 2-level CART trees from images, 4 leaves, mean dollar error (not probability); unregistered state returns national fallback $19, leafN 0. Original 5 (DC, MD, PA, NM, VA) have different precision/provenance than others. FL/NJ/SD/TN trees use utilities_dollars (defaults 0).
- Service (snapErrorPrediction_service.ts): fail-closed governed model identity check (ml_models) else GOVERNED_MODEL_AUTHORITY_UNAVAILABLE. Tree mean x100 = predicted cents. Band from tree: <10 low, <=30 medium, >30 high (cfg.treeThresholds). Composite probability (:1627-2008) = bandBase 0.05/0.15/0.35 plus ~30 additive factors, FNS-310 pool capped, cap 0.95; many factors default to 0 when feature absent (silent). Fallback when tree fails: MD-calibrated constants (labels say $, units cents). Confidence = rolling mean of last 100 labelled rows, clamp 0.5-0.95, cold start 0.85 prior (uncalibrated). Outer catch -> getUnavailableResult('PREDICTION_FAILED') (:2042).
- PR is in SUPPORTED list but has no tree/QC config; STATE_BAND_MAP (:2099-2158) has no GU/VI/PR so unknown states get 'low', 6.5% default. Those state rates are labelled approximate hand values, not copied from snapErrorRates.ts (not cross-checked).
- Geo signal is state-level (county removed for Title VI race-proxy reason, Task #5413); MD county table is display only. Claim "<2pp AUC delta" is asserted in a comment, not demonstrated.
- unifiedRiskEngine_service.ts: shouldBlockForHITL hard-codes blocked=false (dead branch except missing-evidence path); Z3 runs only if score>=50 and verifies an explanation, not case numbers.
- snapErrorRates.ts header: FY2020-21 casesReviewed 0; FY2022/23 0; FY2024 estimates; W-states (VA, WA, WI, WV, WY) approximate (raster PDF). FY2025 not published.
- snapIntelligence_routes.ts: public, unauthenticated, rate-limited endpoints (hr1-intervention at :296, others :475, :590); Alaska 21.33% tier boundary flagged as statutory inference (ADR-019). Admin match baseline assumes 10% of issuance.

## 6. seedStateSnapOptions vs axioms
- Cannot compare to axiom values (not provided). Internal: BUG line 927 ON CONFLICT (jurisdiction_code) but PK is state_code (statement fails); upsert forces is_active=true and overwrites created_at. Territories share identical placeholder values; several flagged provisional (AK, HI, NJ, RI, DC, GU, VI, PR, MP, AS). Multi-tier states collapsed. OH BBCE 160% in seed vs retired OH 130% axiom (consistent with retirement). seedPolicyVariables comments: MD BBCE 200%, PA 160%, but seedStateSnapOptions sets PA 200% (conflict) while MD 200% matches.
- has_bbce=false for many states (e.g. TX, FL, GA...) is not verified here; treat as needing review.

## 7. RLS (rls-policies.sql, 2154 lines)
- Not a migration; production provisioning only. Context via app.tenant_id GUC; helper app_current_tenant_matches (varchar and uuid overloads) rejects NULL, '', '*'.
- ~190 tables get tenant_isolation (direct or join via cases/users/qc_reviews/per_review_queue/fns_error_reports). Final catch-all DO block (:1934-1965) enables+forces RLS on every public table with tenant_id and adds a policy WITH CHECK only if none exists.
- Gaps and risks:
  1. Almost all explicit policies are USING-only; with no WITH CHECK Postgres applies USING to writes, so inserts are constrained, but explicit WITH CHECK is absent (only in catch-all). Join-based policies (e.g. household_members :982) allow writes with NULL tenant_id if parent matches.
  2. ENABLE without FORCE (table owner bypass): adverse_action_notices, fair_hearing_requests, hearing_* (8), efile_acknowledgments, prediction_history, analytics_aggregations, predictive_profiles, fti_access_logs, signature_requests, the 15 Phase 2208-F tables, program_parameters. The final tenant_id catch-all later FORCEs those with a tenant_id column, but program_parameters and any without the column stay non-FORCEd.
  3. NULL-tenant permissive policies: user_program_scopes, notice_generation_templates, x12_transaction_log, api_keys, caseload_twin_runs, monitoring_metrics, cms_bb_tokens (Medicare OAuth tokens), fhir_resource_log, community_referrals: NULL rows visible to every tenant.
  4. program_parameters has three overlapping permissive policies (jawn_jurisdiction_read/write using app.jurisdiction_id, then program_parameters_tenant_isolation via tenants.jurisdiction_code, and policy_reference_read); the earlier DROP block only drops named policies so jawn_jurisdiction_* policies remain alongside, widening visibility (permissive OR). The RESTRICTIVE jawn_jurisdiction_isolation announced at :1492-1507 is never created; only the function jawn_current_jurisdiction_matches exists.
  5. Reference tables claimed excluded (formal_rules, benefit_programs...) but benefit_programs gets tenant RLS at :2112; tables fns_310_* are DISABLEd and listed as no tenant_id, yet the inventory header lists them with tenant_id varchar (inconsistent comment).
  6. Policy-sweep DO block (:253-279) drops every policy on any table that has a tenant_id column, then re-creates only the listed ones; any hand-made restrictive/extra policy is lost on each reload.
  7. Several tables listed in the header lack an ENABLE (e.g. persons note, income_records is enabled; client_cases ok). Unverified: tables with no tenant_id and no policy (e.g. eligibility_determinations handled; others not enumerated).
  8. tenants policy is self-view only; platform_admin must impersonate (no bypass). env_health_checks RLS disabled. jawn_iee_app is granted CRUD on ALL TABLES (:2015), so any table without RLS is fully open to the app role.
  9. Pool reset: header says RESET app.tenant_id on checkout; set_config(...,false) is session-scoped, so pinned-client discipline is an application dependency, not enforced here.
- api_keys lookup bootstrap policy (:1699-1703) is exact-hash only, good.
