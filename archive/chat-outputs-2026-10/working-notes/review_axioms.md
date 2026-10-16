# Review: axiomData/ and citationData/

Method: all files read in full; CSV built by scripts/tools/parse_axioms.py (python3 -I, scripts outside data dir). Files treated as untrusted data.
CSV: scratchpad/axioms_all.csv, 408 rows. Reconciliation: 416 `id:` lines across 48 *.rules.ts, minus 8 interface lines (ga 2, in, ca-ny-pa-wa, cross-enrollment, federal-baseline, mt-id-...-ri, tx-fl-oh-il 1 each) = 408. Exact match. NOT in CSV (not literal in this dir): CA_AXIOMS spread in ca-ny-pa-wa (6), TX/FL/OH spread in tx-fl-oh-il (18), 6 WIC rules imported into federal-baseline, HIGH_GAP_AXIOMS import in high-gap-candidates (filtered to 2 ids), md-pa composition (0 literal).

## 1. Type and FY2026 (ga.rules.ts)
- `export const FY2026 = new Date('2025-10-01');`
- `export interface StateAxiomSeed { id; tenantId; jurisdictionCode; programCode; ruleName; description; eligibilityDomain; ruleType; z3Logic; statutoryCitation; effectiveDate: Date }`; also `StateAxiom` (no tenantId/effectiveDate, optional taxYear).
- ga.rules.ts holds 5 axioms (INDEX/earlier note of 7 counted the 2 interfaces).
- The type is redeclared locally in 6 files (in, ca-ny-pa-wa, tx-fl-oh-il, federal-baseline, cross-enrollment, mt-id-...-ri); `in.rules.ts` has its own private FY2026; also MD_FY2026, FED_FY2026.

## 2. Coverage (rows by jurisdictionCode)
us 60 + US 1, phl 22, cook 17, pa 16, fl 13, oh 13, tx 13, md 12, ny 11, ca 10, il 10, wa 10, chi 9, 5 each: al ar az co ct de ga ia ks ky la ma mn mo ms nc ne nj nv ok or sc tn wi wv; in 6; 4 each: ak hi id me mt nd nh ri sd vt wy; nyc 4; 12 rows (cross-enrollment) have empty jurisdictionCode and no tenantId.
Programs: per-state `<st>_snap/_tanf/_medicaid`; 11-state file has snap+tanf only (no Medicaid, no resource axiom); md_*/MD_* (SNAP, TANF, MEDASSIST, OHEP, LIHEAP, CCAP); PA_* (SNAP, TANF, MEDICAID, CHIP, LIHEAP); municipal CHI_*, COOK_*, PHL_*; federal SNAP, TANF, MEDICAID, CHIP, SSI, LIHEAP, CCDF, LIFELINE, SEBT, WIC, TAX_* (EITC, CTC, AOC, LLC, SAVERS, DEPENDENT_CARE), CROSS_ENROLLMENT_*.
Casing of programCode is mixed: lowercase (md.rules, pa.rules) vs uppercase (pa-programs, md-programs).
tenantId absent: federal-baseline 61, phl 22, chi-supplemental 16, cross-enrollment 12, pa-programs 6, md-programs 5. effectiveDate absent in 116 rows (federal-baseline 55, phl 22, chi-supplemental 16, cross-enrollment 12, pa-programs 6, md-programs 5).

## 3. SNAP gross-income percent / resource limit (cents)
Gross multiplier from `(* 100 monthlyGrossIncome) (* M federalPovertyLevel)`; every state file also has resource row where noted.
| Jur | Gross % | Resource |
|---|---|---|
| us | 130 | none |
| GA, AL, AR, KS, KY, LA, MO, MS, NC, NE, OK, SC, TN, TX, WV, FL | 130 (FL and TX also net 100) | 275000 |
| PA | 160 | 275000 in pa.rules; none in pa-programs |
| AZ, CT, NJ, OR | 185 | waived (<= 999999999) |
| CA, CO, DE, MA, NV, WA, WI, NYC | 200 | waived |
| IA | 160 | waived |
| MN | 165 | waived |
| NY | 200 and 150 and 130 asserted together | waived |
| MD | 200 (two ids) | `(assert true)` |
| OH | 200 and 130 (second from tx-fl-oh-il) | `(= ohSnapAssetTestApplies 0)` |
| IL | 165 | none |
| MT, ND, AK, HI | 200 | none |
| ID, WY, SD | 130 | none |
| VT, NH, ME, RI | 185 | none |
| IN | none here (net 100 only; gross lives in STATE_ENERGY_AXIOMS elsewhere) | none |
11-state and IL rows also assert net income 100.

## 4. z3Logic shapes (408 rows)
152 cross-multiply `(<= (* N V) (* N V))`; 114 `(<= V N)`; 25 `(<= V V)`; 21 `(= V true)`; 17 `(>= V N)`; 15 `(or (= V N) (= V N))`; 9 `(or (> V N) (= V N))`; 8 `(= V N)`; 6 `(> V N)`; 3 `(=> (and V V) V)`; 3 three-term sum `(<= (+ (* N V) V N) (* N V))`; implications with or-antecedent (2+1); nested `(=> V (=> V V))` x2; `(= V (div ...))` x2; derived-boolean `(= V (and ...))` x2; `(and ..)`, `(not V)`, bare `(assert V)`, `(assert true)`, `(or V ...)`, `(or V (<= (* ..)(* ..)))`, `(or (= V N) (<= V (- V V)))`, `(=> (not V) (<= ..))`, `(=> (< V N) (= V true))`, `(= V false)` and a few singletons (38 distinct shapes total).
Likely unsupported by a one-assert, no-declare parser as documented in fed.rules.ts (single assert; implication, compound, not, cross-multiply, recursive tokenToBool): `div` equalities (cross-enrollment), derived-boolean equalities `(= chipEligible (and ...))`, 3-arg `+` and `-` arithmetic inside `<=`, `(= V N)`/`(= V false)` constant equality (may parse as boolean token only), `(or flag (<= ...))` mixed boolean/arithmetic or, `(and (>= V N) V)`. fed.rules.ts says an earlier unified axiom using declare-const/`ite` was silently skipped, so silent-skip is the failure mode. Treat as UNVERIFIED: I did not run the production parser (not in the dir).

## 5. Defects
Always-true or vacuous:
- `fr_md_snap_resource_test_waived_bbce` `(assert true)`; `fr_chi_citykey_universal_eligibility` `(assert (<= 0 999999999))`.
- 15 `*_snap_resource_waived_bbce` rows `(<= resourceCents 999999999)` (az ca co ct de ia ma mn nj nv ny nyc or wa wi): vacuous for any realistic value.
- Guard-style `(or (= flag 0) ...)` and `(=> ...)` rows pass when antecedent is false.
Duplicate ids across files (literal): fr_md_medassist_magi_138fpl (md, md-programs); fr_pa_snap_gross_income_160fpl, fr_pa_tanf_income_185fpl, fr_pa_tanf_lifetime_limit, fr_pa_medicaid_magi_138fpl (pa, pa-programs; programCode case and domain/ruleType differ for the lifetime limit). Same MD SNAP 200% rule exists under two ids. Spread overlaps (CA, TX/FL/OH) are compositions, not duplicate literals; the seeder must dedupe.
Conflicts (same jurisdiction+program+variable, different multiplier, from script):
- md TANF 185 vs 200; ny SNAP 200/150/130 asserted conjunctively (effective 130, dead tiers); oh SNAP 130 vs 200 (oh.rules says 130 retired; tx-fl-oh-il reintroduces).
- pa SNAP resource 275000 vs omitted in pa-programs (BBCE exempt).
- Description vs logic: ma and nc time limit described as 24 months but assert 60; ks 36-month no-children limit not encoded; ms "one of two remaining non-expansion states" contradicts the set.
- chi: Cook senior exemption/freeze cap duplicated with different variable names; UBR cite 11-12-565 vs 11-12-545, emergency aid 2-200-010 vs 2-50-040.
- federal-baseline: ssi asset `countableResources 200000` vs `resourceCents 200000`; AOC/CDCC duplicated with different variable names; SSI FBR looks like FY2025 value; IEVS rule asserts the violation condition (inverted convention); net income uses `(<= monthlyNetIncome federalPovertyLevel)` not cross-multiply; fr_fed_ievs row has jurisdictionCode 'US' (rest 'us').
- md-programs.rules.ts stale comment says CHI must be uppercase, contradicting ADR-097 (lowercase); MD_OHEP cites PA DHS plan; refers to missing id fr_md_ohep_60smi. chi-supplemental says 15 axioms, has 16. INDEX.md lists 29 files, omits many; claims ga holds GA_AXIOMS and type.
Variable-name inconsistencies (168 distinct vars): FPL = federalPovertyLevel / annualFederalPovertyLevel / fplCents / fplMonthlyCents / annualFplCents; income = monthlyGrossIncome / annualHouseholdIncome(Cents) / grossAnnualIncomeCents / grossMonthlyIncomeCents / grossIncomeCents / countableIncome; time counters tanfCountableMonths / caWorksCountableMonths / tcaCountableMonths / owfCountableMonths / snaCountableMonths + 11 state-prefixed; assets countableAssets / countableResources / paCaCountableResources / owfCountableAssets / workFirstCountableResources / resourceCents; applicantAge vs age; isHomeowner vs isOwnerOccupied; sanction flags per state.
External-fact caveats (my recollection, verify against the Master Register, not from the files): FL, GA, AR, KY likely operate BBCE contrary to "no BBCE" comments; Cook senior exemption has no income cap (freeze does); several OBBBA section cites (§10103/§10104, §4001, §2001/§3101) look off.

## 6. federal-baseline and high-gap-candidates
- federal-baseline: 61 literal rows (+6 imported WIC): cross-program federal floors (SNAP 130/net 100, ABAWD with ABAWD_MAX_AGE=64, TANF, Medicaid, CHIP 200, SSI, LIHEAP 150, CCDF 85 SMI, Lifeline 135, SEBT, EITC/CTC/AOC/LLC/Saver's/dependent care, doc-recency windows including PA 60d and MD 30d, IEVS). Mixed 'us'/'US', no tenantId, many without effectiveDate; introduces dates 2025-07-04, 2026-10-01, 2027-01-01.
- fed.rules.ts: split of WIC adjunct and 185 FPL rules (2 rows) due to parser limits.
- cross-enrollment: 12 rows (9 + CHIP 2 + ACA 1), derived variables and div math, no jurisdiction/tenant, no merged export.
- high-gap-candidates: zero literal axioms; imports HIGH_GAP_AXIOMS from seeds/seedHighGapAxioms (absent), filters to fr_us_wic_adjunct_eligible_categorical and fr_us_eitc_childless_eligible_workers_gate, strips effectiveDate. Adds 2 candidates whose z3Logic is not auditable here.
- md-pa: pure composition, omits MD_STATE_PROGRAM and PA_AXIOMS, mixes programCode case.

## citationData (4 files read)
- ada.citations.ts: 3 ADA/508 deadline cites (28 CFR 35.200 twice; 36 CFR 1194).
- chi-programs.citations.ts: CHI_UBR MCC 11-12-565, CITYKEY 2-8-130, EMERGENCY_AID 2-200-010; tenant cite joins them. Matches chi.rules.ts but not chi-supplemental (11-12-545, 2-50-040).
- jurisdiction-profiles.citations.ts: 45 keys (uppercase except `nyc`; US has only liheap). Missing despite having axioms: AZ, CO, DE, GA, MA, NC, NJ, WA. Present with no axioms: DC, MI, NM, UT, VA. FL, IL, OH, TX lack the 7 CFR 273.2 / 42 CFR 435.119 suffixes. Keys are case-inconsistent with ADR-097 lowercase codes.
