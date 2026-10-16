# Review: seedPolicyVariables.ts, snapErrorRates.ts, snapIntelligence_routes.ts

Ledger: seedPolicyVariables 5901/5901 lines; snapErrorRates 2421/2421 (plus trailing blank line 2422); snapIntelligence_routes 803/803. Read in chunks; structural counts below were checked by a text-only parse script (no execution of the uploads).
"Verify" = from my recollection of FY2026 USDA COLA / statute; not checked against a live source.

## 1. seedPolicyVariables.ts

Scheme: `<programCode lowercased>_<noun>[_<suffix>]`, snake_case. Suffixes: `_cents` (integer cents), `_rate`/`_pct`/`_multiplier` (decimal fraction), `_months`, `_size`, `_enabled`, `_eligible` (boolean output). State variants use `md_snap_`, `pa_tanf_`, `phl_loop_`. Exceptions: the 3 `phl_wage_tax_*` keys do not match programCode PHL_WAGE_TAX_REFUND.
Counts: 292 keys, all unique, 56 programCodes/variable sets, no dangling dependsOn.

Registry holds metadata only. No numeric value is stored in any row. Dollar figures exist only inside `description`/`sourceNote` strings. State SNAP/TANF/Medicaid/LIHEAP/EITC/PHL values are "resolved at runtime" from other tables (categoricalEligibilityRules, standardUtilityAllowances, program_parameters, jurisdiction_eitc_rates), none of which are in these files.

### Federal SNAP keys (20), FY2026 (eff. Oct 1 2025) per text
Inputs: snap_household_size, snap_gross_earned_income_cents, snap_gross_unearned_income_cents, snap_shelter_cost_cents, snap_dependent_care_cost_cents, snap_medical_expense_cents, snap_has_elderly_or_disabled.
Thresholds: snap_gross_income_limit_cents (130% FPL, no number), snap_net_income_limit_cents (100% FPL, no number), snap_standard_deduction_cents, snap_max_allotment_cents, snap_excess_shelter_cap_cents, snap_earned_income_deduction_rate (20%), snap_minimum_benefit_cents.
Derived: snap_earned_income_deduction_cents, snap_excess_shelter_deduction_cents, snap_gross_income_cents, snap_net_income_cents, snap_thirty_percent_net_cents.
Output: snap_benefit_amount_cents.

| Item | Value in file (text only) | FY | Check |
|---|---|---|---|
| Standard deduction | $209 (1-3) to $299 (6+), 48 states | FY2026 | Matches my recollection (209/223/261/299). Intermediate tiers not stated. |
| Max allotment | $292 (1) to $1,756 (8) + $219 each add'l | FY2026 | VERIFY. These look like FY2025 (292...1,756, +220). FY2026 should be ~$298 (1) to $1,789 (8), +$218. Mislabeled vintage. |
| Excess shelter cap | $744 | FY2026 | Matches recollection (FY2025 was $712). |
| Minimum benefit | $24 | FY2026 | Matches (8% of $298). Inconsistent with the $292 max above ($23). |
| Earned income deduction | 20% | statutory | OK |
| Medical threshold | $35/month | n/a | Stated in description only. |
| Gross/net limits | 130% / 100% FPL, no dollar figures | FY2026 | No FPL value stored for SNAP. |
| Resource limits | none | n/a | GAP: no resource-limit variable exists ($3,000 / $4,500 elderly-disabled). |
| Medicaid MAGI limit (1 person) | ~$1,732/mo "138% of 2025 FPL $14,580" | FY2026 | VERIFY. $14,580 is the 2023 FPL; $1,732 matches 2024 FPL ($15,060). 2025 FPL ($15,650) gives ~$1,800. Arithmetic on stated inputs gives $1,677. Repeated in md_medicaid_income_limit_138fpl_cents. |
| QC error shares | earned income "23%", shelter "18%" of national dollar errors, "FNS QC Report FY2025" | FY2025 | VERIFY. snapErrorRates.ts says FY2025 not yet published. |

Design issues:
- Mixed FY2025/FY2026 figures within the same description block.
- snap_excess_shelter_deduction_cents says it uses 50% of adjusted income, but dependsOn omits gross income, standard deduction, earned deduction, dependent care and medical. Adding them naively creates a cycle with snap_net_income_cents. It needs an intermediate "income after non-shelter deductions" variable.
- Three input variables carry dependsOn, contradicting the stated convention: snap_has_elderly_or_disabled, in_medicaid_hip_contribution_required, md_eitc_federal_credit_cents.
- md_eitc_federal_credit_cents dependsOn ['tanf_eligible'] looks wrong (should reference the TAX_EITC output). No TAX_EITC variables exist.
- Benefit formula as written, MAX(min_benefit, MIN(max, max - 30% net)): applies the minimum to all household sizes and to a negative result. Only 1-2 person households get it, and only when eligible.
- Header says "all 12 benefit programs, full parity" and lists SSI, WIC, SECTION_8, CCDF, CHIP, SEBT, VITA, TAX_EITC/CTC/AOC/LLC/SAVERS. None has a variable set (only 56 sets, SNAP/TANF/MEDICAID/LIHEAP federal + states + PHL + EITC).
- Header vs row citation mismatches: PHL_TAX_FREEZE (§19-1303.4 vs §19-1306), PHL_BSRP (§9-3000 vs §9-1700), PHL_WAGE_TAX_REFUND (§19-1506 vs §19-509), PHL_SPLASH (§14-306).

Table / conflict keys:
- Table `policy_variables`. Insert columns: variable_key, variable_name, program_code, description, regulatory_citation, data_type, unit_label, depends_on (text[]), is_output_variable, is_input_variable, is_threshold_variable, jurisdiction_scope, source_note, is_active, created_at, updated_at.
- `ON CONFLICT (variable_key) DO UPDATE` sets everything except created_at. This needs a unique index on variable_key (not shown in these files). It forces is_active = true on every run, so it re-activates rows someone deactivated.
- Because it is DO UPDATE, rowCount is always 1, so "skipped" is never incremented and the inserted/skipped log is meaningless.
- No transaction; ~292 sequential round trips; a mid-run failure leaves a partial seed. Parameterized via drizzle `sql` (no injection concern).

## 2. snapErrorRates.ts

Structure: doc header; `SnapErrorRateEntry {jurisdiction, fiscalYear, paymentErrorRatePct, overpaymentRatePct, underpaymentRatePct, casesReviewed}`; helpers computeYoyTrend (0.05 pp dead band), buildSparklineData, formatSparklineAriaLabel; flat const `FNS_SNAP_ERROR_RATES` of 265 rows (53 jurisdictions x FY2020-FY2024). Over + under = total on every row (checked).

Sources claimed: FY2020/21 annual reports; FY2022/23 state PER PDFs (+CRS IF10860.7); FY2024 snap-fy24QC-PER.pdf (6/30/2025). FY2025 stated not published.

Concerns:
- National PERs in header: FY2020 9.35% and FY2021 9.30%. VERIFY: I recall ~9.11% and ~11.93%. FY2022 11.54, FY2023 11.68, FY2024 10.93 match my recollection.
- Synthetic/estimated rows (header admits approximate): FY2023 WA 11.0/9.5/1.5, WI 4.2/3.5/0.7, WY 5.0/4.3/0.7 are round numbers; VA 11.70/10.10/1.60 and WV 10.98 also suspect. FY2022 W-states are 2-decimal "from state records" though the PDF was cut off. WV FY2023 10.98 -> FY2024 9.43 and WV FY2022 5.68 look like unverified estimates.
- FY2024 casesReviewed: all 53 values are multiples of 4, and they differ wildly from FY2023 (CA 4512 vs 907, TX 4160 vs 0, NY 3864 vs 912, FL 3280 vs 1002). The comment calls them "FY2023-proximate estimates", which they are not. Treat as fabricated until sourced.
- FY2020/21 casesReviewed = 0 (all 106 rows); FY2022 17 zeros, FY2023 16 zeros. The top-of-file note says FY2022/23 are "set to 0", which contradicts the array (36-37 nonzero rows).
- Identical PER across consecutive years: ND FY2022 = FY2023 = 9.51 (different over/under splits), AZ FY2022 = FY2023 = 11.39. Possible copy error.
- Outliers: MD FY2022 35.56, NJ FY2023 35.70, AK 56.97/60.37. The NJ "backlog of incorrectly classified cases" explanation is unsourced. VERIFY NJ FY2023 and MD FY2022 against the official PDFs.
- Header says FY2023 rows were "corrected from fabricated estimates", i.e. earlier versions were invented.
- aria-label doc example shows AK FY2021 as 22.5%; data is 22.85.
- Unweighted state means (FY2020 9.79, FY2021 9.46, FY2022 11.86, FY2023 12.18, FY2024 9.81) are not comparable to the caseload-weighted national rates; fine, but don't present as national.
- Claim "FNS renamed FNA June 1, 2026": cannot verify.

## 3. snapIntelligence_routes.ts

Endpoints (router `snapIntelligenceRouter`; mount path not in file, comments say `/api/public`):
1. POST /hr1-intervention: zod {jurisdictionCode (2 chars), currentPer 0-1, annualIssuanceDollars >=0}. Calls calculateHR1CostShare.
2. GET /error-profile/:jurisdictionCode: regex ^[A-Z]{2}$; returns the same national FNS-380 element-weight breakdown for any code (disclosed as NATIONAL).
3. POST /intervention-plan: {jurisdictionCode, currentPer, targetTier clean|standard|elevated, platformInvestment <= $5M, annualIssuanceDollars}.

Auth: none, by design ("unauthenticated"). Only publicRateLimiter (100/60s per IP, per an invariant documented in publicDocuments.routes.ts, not provided).
Tenant scoping: none. No tenantId, no req.user, no DB access. Pure computation; ERROR_CATEGORY_DATA computed once at module load.
Z3: NO. No import or call of any solver. The "proofTrace" is a hand-assembled JSON object, not a solver output. Whether calculateHR1CostShare (documents/output/hr1CostShare, not provided) uses Z3 internally is unknown. The header claim "all math runs through JAWN's actual rules engine" is unverified here.

Issues:
- Tier model VERIFY: file uses <6% = 0%; exactly 6% = 5%; >6-8% = 10%; >8% = 15%. My recollection of OBBBA state match is <6% = 0%, 6-<8% = 5%, 8-<10% = 10%, >=10% = 15%. If so the 10%/15% bands and 8% boundary are wrong, and "exactly at threshold" for 5% is an odd artifact. Alaska 19.33%/21.33% is flagged in-file as inference (ADR-019).
- Section cites "H.R. 1 § 2(b)-(c)" do not look like OBBBA section numbers (state match is §10105, admin §10106). Mixed cites inside the file.
- adminMatchBaseline uses the pre-OBBBA 50% state share on an unsourced 10%-of-issuance admin-cost guess; the text says "pending enrolled text", but the Act is enacted (my recollection: federal admin share falls to 25% from FY2027).
- Tier constants 0.06/0.08/0.1933/0.2133 duplicated in tierEntryPer and deltaToElevated despite the "do not duplicate" comment.
- Jurisdiction code is any two letters (no whitelist); error-profile ignores it.
- Category shares divide by total spec weight but only mapped element codes are summed; unmapped elements (e.g. other 3xx deductions) make shares sum to <100% with no "Other" bucket. Docblock hardcodes "~7%" and "~39%" shares that are computed at runtime.
- Feasibility assumes 100% efficacy and treats element risk-weight share as dollar-PER share (disclosed as a proxy).
