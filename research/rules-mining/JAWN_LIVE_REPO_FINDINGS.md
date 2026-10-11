# JAWN live repo: SNAP rule versions found (read-only walk, 2026-10-10)

Repo: jawnarch (replId 3855e926-7544-4cae-93b9-5aa23f10343f). Nothing was edited.

## Where SNAP logic lives (each is a separate version)
| # | Path (under artifacts/jawn-iee/source) | Form | Notes |
|---|---|---|---|
| 1 | programs/snap/SNAPCalculationModel.ts | TypeScript, whole dollars | floor on 20% earned deduction; floor on half of adjusted income; ceil on 30% net; cap skipped for elderly/disabled; internet fee excluded (cites P.L. 119-21 s.10104) |
| 2 | programs/snap/snapBenefitConfig.service.ts | DB loader (snap_allotments, snap_deductions, standard_utility_allowances) | stores cents, then `Math.round(cents/100)` to dollars, so cents are lost; fail-closed on missing rows |
| 3 | engine/policy/zenRuleEngine/snapIncomeRule.decision-table.json + zenSnapRule.service.ts | GoRules Zen decision table, cents | gross/net limits labeled "2025 CONUS" built from FPL x 1.30 / x 1.00; HH1 gross 158000 |
| 4 | engine/policy/governedRules/*-snap.rules.ts | Z3 axioms per state (e.g. MA BBCE 200% FPL) | citation per axiom, effective FY2026 |
| 5 | engine/policy/rules/snapQualityControlRules.service.ts | QC risk flags E01-E22 | weights unsourced; resource limits 2750/4250 hardcoded; heuristic only |
| 6 | quality-control/prediction/ml/riskLogic.service.ts | not yet read | |
| 7 | workbook sheets 002/031/018/032/004/033/073/074/075 | TSV | see earlier notes |

## Conflicts to resolve against official text (do not pick by preference)
1. Rounding of the 20% earned deduction: version 1 floors; ours rounds half-up to the cent (line 12 in whole dollars?). Needs FNS-380 / 273.10 text.
2. Half of adjusted income: version 1 floors to dollars; ours rounds half-up to cents.
3. Gross/net limits: version 3 derives from FPL (HH1 1,580), which does not match USDA's published FY2026 gross limit for HH1 (1,696) used in our tier-0 rules. The "2025" label looks like 2024 FPL. Do not import.
4. Version 2 drops cents. Not compatible with integer-cents rule.
5. Version 1 skips the shelter cap for elderly/disabled but lets them bypass the gross test only; matches our rule? verify.
6. Internet fee exclusion: claimed statutory (P.L. 119-21 s.10104). Tier 2 until verified.

## Useful to import
- Rule envelope fields (provenance sourceDigest, effective/expiration, replay evidence) from lib/domain-contracts rulesAsCode.ts.
- Per-state Z3 axiom citations (SNAP only) as candidates.
- Fail-closed behavior on missing rows.

## Compared with the uploaded files (2026-10-10)
- Uploaded zenSnapRule.service.ts (10,828 B) has the same FPL "2025" table (HH1 gross 158000). Same defect as live.
- Uploaded rulesEngine.service.ts line ~1324 passes `minBenefit: minBenefitDollars * 100` (cents) into `determineSNAPEligibility`, whose `calculateMonthlyBenefit` compares it with a benefit in whole dollars. CORRECTION: the engine works in integer cents and snap_allotments.max_monthly_benefit is stored in cents (rulesEngine.service.ts:1159), so this is NOT a unit bug. Real issues: minimum benefit skipped when computed benefit is 0, and lookup failure silently sets minimum to 0.
- SNAPCalculationModel is not in the uploads. The seeds seedFederalBenefitParams / seedMdSnapParams / seedQcPolicyParameters are no-ops; the real numbers live in migrations (20260722120000, ...120003, ...120004) which are not uploaded, and the live repo's migrations folder shows only a baseline and journal. Values for those parameters are still unseen.
- federal-baseline.rules.ts exists in 3 uploaded copies (75,692 / 75,692 / 75,561 B); the differences seen are formatting and an import path, not content.
- Uploaded jawnBenefitCalculationEngine.service.ts takes SNAP from `coreResult.snap.monthlyAmount`; that core module is not uploaded either.
- Uploaded state *_SNAP_RULES.json (CA, AZ, AK) are text plus pseudo-logic, no numbers; useful only as citation candidates.

## Seeds / migrations / constants: where SNAP numbers actually live (scattered)
Live repo, artifacts/jawn-iee:
- migrations/meta/_journal.json: 37 entries (0000 baseline .. 0036). Migration .sql files are not listed in the repo view. The 20260722* seed migrations named in the stubs are NOT in this journal (squashed into the 0000 baseline or in the retired lineage).
- source/engine/policy/parameters/*.yaml (14 files, 238 rows, "mined from api/db/seeds/seedProgramParameters.ts", 2026-07-05). snap.yaml: ABAWD hours, resource limits (WV, KY, MO, LA, SC, AL only), $58 tolerance, $50 materiality, 130/100 pct, max_allotment_1person 29800 only, BBCE pct by 25 states.
- source/api/db/seeds/: ~120 files (seedStateSnapOptions, seedPolicyVariables, seedManualSections, seedCategoricalRules, seedAllAxioms, per-state Z3 axiom seeds, seedProgramParameters lives at api/db/authority/sources).
- source/api/db/authority/ (programParameters.ts, formalEligibilityRules.ts, referenceReconciliation.ts, rulesAsCodeSourceRegistry.ts, racCoverageReport.ts) and sources/.
- source/api/config/: federalBenefitTables.ts (>100 KB, too large to read via the connector), snapFallbackConstants.ts, smiThresholds.ts, riskProfiles.ts.
- source/shared/: snapPolicyConstants.ts, qcConstants.ts, snapErrorRates.ts, abawdPolicyConstants.ts, constants/.
- source/engine/policy/: schema/, fiscalYearParams.service.ts, snapLimitLookup.service.ts, policyAsOf.ts.

New versions of SNAP numbers found:
- snapFallbackConstants.ts (FY2026, dollars): shelter cap 744, medical threshold 35, std deductions 209/223/261/299 for sizes <=3/4/5/6+, additional person 224, max allotments 298,546,785,994,1183,1421,1571,1789, resources 3000/4500, earned rate 0.2. Needs checking against our tier-0 FY2026 rules.
- snapPolicyConstants.ts: a single constant per limit (130/100/200 pct, 1-person max 29800).
- seedProgramParameters (uploaded): fns_variance_threshold_cents 5800 with effectiveDate 2023-10-01, wrong for FY2024 ($56) and FY2025 ($57); tolerance is per fiscal year.
