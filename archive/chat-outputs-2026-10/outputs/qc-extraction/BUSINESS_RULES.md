# Business rules: quality-control module (jawn_qc)

Extracted from the code files supplied on 2026-10-06 (26 unique files, about 15,000 lines). Rules come from executable code only; comments were not used as evidence. Authority citations are quoted as written in the code and were not checked against the regulations.

**Totals:** 161 rule cards. By category: Validation 76, Calculation 70, Lifecycle 3, Policy 12. By priority: P0 85, P1 76. By confidence: Medium 28, High 122, Low 11. Needing SME confirmation: 152.

## How this was verified

- **Decision trees:** 53 trees, 212 leaves. Every leaf was reached and matched the real function; 212,000 random inputs produced 0 mismatches. All 212 cited lines contain the leaf's value and case count.
- **Element rules in the four builders (SNAP, TANF, Medicaid, VITA):** all 52 rules have their cited lines confirmed; running the real functions on 60,000 random inputs each, every rule fired at least once and the code produced no (element, probability) pair that the extraction does not account for.
- **Formulas:** the risk signal score matched 4 of 4 hand-computed cases; the Medicaid scoring methods were run directly and match the specifications (examples in the cards).
- **Hand-written cards:** each cited line range was checked for its key tokens by script; any failure is stated on the card.
- **Not executed:** element rules in a non-exported function covering the other programs (LIHEAP, SSI, WIC, CCDF, Section 8, SEBT, EITC, PHL), and every file under 'Constants inventory'. They are marked Medium or Low.

## Global findings

1. In SNAP, TANF and Medicaid every element probability is a fixed constant chosen by the author (SNAP E17 has two values); VITA probabilities are small hand-tuned formulas of a few inputs. None is estimated from data.
2. Weights for each program sum to 1, so composites are weighted averages; one certain error cannot raise a case to high risk (verified on the Medicaid code).
3. Missing data is handled inconsistently: rules written as 'not verified' fire when the data is absent (fail toward risk), but tree comparisons, numeric thresholds and many queries treat missing data as low (fail toward no risk, and queries return 0 on error).
4. Several policy values are hard-coded (poverty line, limits in text, base dollar amounts, deadlines) instead of coming from governed policy data.
5. Calibration learns only from confirmed-error rows, so it cannot learn what separates errors from non-errors.
6. Thresholds for the same tree feature differ by orders of magnitude between states: earned_by_hh_size: 0.042 (DC) to 909 (HI); deductions_by_hh_size: 0.15 (DC) to 661 (RI).
7. Element rules that are always emitted (no triggering condition): E17@3408, V01@3682, V02@3690, V03@3709, V04@3718, V05@3730: SNAP E17 (0.28, or 0.42 for households of 4 or more) and all five VITA elements.

8. Two parallel implementations of the element logic exist in featureEngineering.service.ts. The exported service uses the older per-program extractors (SNAP elements built inline, TANF via extractTanfFeatures, Medicaid via extractMedicaidFeatures, and so on). A newer path with policy-driven thresholds (_extractProgramFeaturesQc, calling the four builders) is not called by anything in the supplied files. The same element code can differ between them: SNAP E01 is min(0.9, 0.05 x household size) in the older path and 0.72 / 0.48 by household-size tier in the builder; SNAP E11 means income-change frequency in the older path and gross income over the limit in the builder.

## Summary table

| ID | Name | Category | Priority | Source | Confidence |
| --- | --- | --- | --- | --- | --- |
| RULE-001 | SNAP E01: Household composition verification | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2609-2616` | Medium |
| RULE-002 | SNAP E11: Earned income verification | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2624-2631` | Medium |
| RULE-003 | ? 542: Expired Certification Period | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2637-2644` | Medium |
| RULE-004 | ? 214: Substantial Lottery or Gambling Winnings | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2650-2657` | Medium |
| RULE-005 | ? 362: Homeless Shelter Deduction | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2662-2669` | Medium |
| RULE-006 | ? 540: Missing Reports (IR/SAR overdue) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2674-2681` | Medium |
| RULE-007 | ? 151: Recipient Disqualification (IPV/drug felony/trafficking) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2688-2695` | Medium |
| RULE-008 | ? 221: Real Property (non-principal-residence) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2700-2707` | Medium |
| RULE-009 | ? 520: Arithmetic Computation Error (high benefit variance) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2713-2720` | Medium |
| RULE-010 | ? 560: Reporting System Error (APT violation jurisdiction) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2725-2732` | Medium |
| RULE-011 | ? 311: Wages and Salaries (income change / CW wages error rate) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2743-2756` | Medium |
| RULE-012 | ? 312: Self-Employment Income | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2761-2768` | Medium |
| RULE-013 | ? 331: Unearned Income (SSI/SSDI/pension/child support) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2773-2780` | Medium |
| RULE-014 | ? 211: Gross Income Test (income approaching 130% FPL limit) | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2786-2793` | Medium |
| RULE-015 | ? 363: Shelter Deduction (high shelter ratio / CW shelter error rate) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2799-2812` | Medium |
| RULE-016 | ? 161: Identity Verification Pending | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2817-2824` | Medium |
| RULE-017 | ? 130: Citizenship/Immigration Status (docs pending) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2830-2837` | Medium |
| RULE-018 | ? 111: Social Security Number not on file | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2842-2849` | Medium |
| RULE-019 | ? 343: Medical Deductions (elderly/disabled household) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2855-2865` | Medium |
| RULE-020 | ? 365: Telephone Standard / Excess Shelter Deduction | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2871-2878` | Medium |
| RULE-021 | ? code: Prior FNS 310 flag: ${code} | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2894-2901` | Medium |
| RULE-022 | SNAP E01: Very large household composition | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3112-3118` | High |
| RULE-023 | SNAP E01: Large household composition | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3120-3126` | High |
| RULE-024 | SNAP E02: Alien member benefit eligibility | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3130-3136` | High |
| RULE-025 | SNAP E14: Immigration documentation verification | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3137-3143` | High |
| RULE-026 | SNAP E03: Work registration requirement | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3147-3153` | High |
| RULE-027 | SNAP E03B: ABAWD time-limit exhausted (7 CFR 273.24) | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3158-3164` | High |
| RULE-028 | SNAP E03B: ABAWD time-limit approaching — 2 of 3 countable months used | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3166-3172` | High |
| RULE-029 | SNAP E04: Student member eligibility | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3177-3183` | High |
| RULE-030 | SNAP E05: SSN verification required | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3187-3193` | High |
| RULE-031 | SNAP E06: Residency verification required | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3197-3203` | High |
| RULE-032 | SNAP E07: Resources exceed program limit | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3208-3214` | High |
| RULE-033 | SNAP E07: Resources approaching program limit | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3216-3222` | High |
| RULE-034 | SNAP E11: Gross income exceeds ${fplPct} FPL (${jCode // 'federal'} limit) | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3230-3236` | High |
| RULE-035 | SNAP E12: Substantial earned income | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3240-3246` | High |
| RULE-036 | SNAP E12: High income variance | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3250-3256` | High |
| RULE-037 | SNAP E13: Significant unearned income | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3260-3266` | High |
| RULE-038 | SNAP E18: Shelter docs present but zero cost claimed | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3270-3276` | High |
| RULE-039 | SNAP E19: Shelter cost verification needed | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3280-3286` | High |
| RULE-040 | SNAP E20: Elderly or disabled member deductions | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3290-3296` | High |
| RULE-041 | SNAP E21: Dependent care deduction verification | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3300-3306` | High |
| RULE-042 | SNAP E08: Vehicle resource — potential non-exempt asset | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3313-3320` | High |
| RULE-043 | SNAP E09: Recent resource transfer — potential disqualifying transfer | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3327-3334` | High |
| RULE-044 | SNAP E10: Categorical eligibility basis — BBCE / expanded categorical | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3344-3351` | High |
| RULE-045 | SNAP E15: Net income exceeds 100 % FPL — potential ineligibility | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3368-3375` | High |
| RULE-046 | SNAP E15: Net income within 10 % of 100 % FPL limit — elevated risk | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3377-3384` | High |
| RULE-047 | SNAP E16: Earned income deduction — 20 % verification | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3392-3399` | High |
| RULE-048 | SNAP E17: Standard deduction — tier verification | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3408-3415` | High |
| RULE-049 | SNAP E22: Transitional benefit — TANF-exit eligibility verification | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3422-3429` | High |
| RULE-050 | TANF T01: Large household composition | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3454-3460` | High |
| RULE-051 | TANF T02: Substantial earned income | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3464-3470` | High |
| RULE-052 | TANF T03: Significant unearned income | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3474-3480` | High |
| RULE-053 | TANF T04: Zero work activity hours reported | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3485-3491` | High |
| RULE-054 | TANF T04: Insufficient work activity hours | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3493-3499` | High |
| RULE-055 | TANF T04: Work activity type not documented | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3504-3510` | High |
| RULE-056 | TANF T05: Federal time limit fully exhausted | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3516-3522` | High |
| RULE-057 | TANF T05: Federal time limit nearly exhausted | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3524-3530` | High |
| RULE-058 | TANF T05: Federal time limit approaching | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3532-3538` | High |
| RULE-059 | TANF T06: Categorical eligibility basis not documented | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3543-3549` | High |
| RULE-060 | TANF T07: Benefit amount exceeds state maximum | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3554-3560` | High |
| RULE-061 | Medicaid M01: MAGI income exceeds ${fplPct} FPL (${mJCode // 'federal'} Medicaid limit) | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3593-3599` | High |
| RULE-062 | Medicaid M01: Income variance warrants verification | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3604-3610` | High |
| RULE-063 | Medicaid M02: Large MAGI household composition | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3614-3620` | High |
| RULE-064 | Medicaid M03: Immigration status not verified | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3624-3630` | High |
| RULE-065 | Medicaid M04: Residency verification basis not documented | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3634-3640` | High |
| RULE-066 | Medicaid M05: MAGI deductions not applied | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3644-3650` | High |
| RULE-067 | Medicaid M06: Renewal period overdue | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3655-3661` | High |
| RULE-068 | Medicaid M06: Renewal due soon without ex parte attempt | Validation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3663-3669` | High |
| RULE-069 | VITA V01: Filing status verification — affects EITC, standard deduction, and brackets | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3682-3688` | High |
| RULE-070 | VITA V02: EITC eligibility verification — qualifying child, income, and investment income  | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3690-3707` | High |
| RULE-071 | VITA V03: Form 1040 line-item errors — arithmetic, carry-forward, credits applied to wrong | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3709-3716` | High |
| RULE-072 | VITA V04: Dependent verification — qualifying child/relative tests and tie-breaker rules | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3718-3728` | High |
| RULE-073 | VITA V05: Income source verification — W-2/1099 reconciliation and unreported income | Validation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3730-3737` | High |
| RULE-074 | SNAP error-dollar decision tree: DC | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:56-102` | High |
| RULE-075 | SNAP error-dollar decision tree: MD | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:108-154` | High |
| RULE-076 | SNAP error-dollar decision tree: AR | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:167-213` | High |
| RULE-077 | SNAP error-dollar decision tree: DE | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:220-266` | High |
| RULE-078 | SNAP error-dollar decision tree: GA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:273-319` | High |
| RULE-079 | SNAP error-dollar decision tree: IL | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:326-372` | High |
| RULE-080 | SNAP error-dollar decision tree: KY | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:379-425` | High |
| RULE-081 | SNAP error-dollar decision tree: MA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:433-481` | High |
| RULE-082 | SNAP error-dollar decision tree: MS | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:488-534` | High |
| RULE-083 | SNAP error-dollar decision tree: NE | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:541-587` | High |
| RULE-084 | SNAP error-dollar decision tree: NV | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:594-640` | High |
| RULE-085 | SNAP error-dollar decision tree: NY | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:647-693` | High |
| RULE-086 | SNAP error-dollar decision tree: OH | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:700-746` | High |
| RULE-087 | SNAP error-dollar decision tree: SC | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:753-799` | High |
| RULE-088 | SNAP error-dollar decision tree: TN | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:806-852` | High |
| RULE-089 | SNAP error-dollar decision tree: PA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:862-908` | High |
| RULE-090 | SNAP error-dollar decision tree: NM | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:914-960` | High |
| RULE-091 | SNAP error-dollar decision tree: VA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:966-1012` | High |
| RULE-092 | SNAP error-dollar decision tree: AL | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1019-1065` | High |
| RULE-093 | SNAP error-dollar decision tree: AK | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1072-1118` | High |
| RULE-094 | SNAP error-dollar decision tree: AZ | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1124-1170` | High |
| RULE-095 | SNAP error-dollar decision tree: CA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1177-1225` | High |
| RULE-096 | SNAP error-dollar decision tree: CO | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1231-1277` | High |
| RULE-097 | SNAP error-dollar decision tree: CT | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1283-1329` | High |
| RULE-098 | SNAP error-dollar decision tree: FL | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1335-1381` | High |
| RULE-099 | SNAP error-dollar decision tree: GU | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1387-1433` | High |
| RULE-100 | SNAP error-dollar decision tree: HI | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1440-1486` | High |
| RULE-101 | SNAP error-dollar decision tree: ID | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1492-1538` | High |
| RULE-102 | SNAP error-dollar decision tree: IN | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1544-1590` | High |
| RULE-103 | SNAP error-dollar decision tree: IA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1597-1647` | High |
| RULE-104 | SNAP error-dollar decision tree: KS | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1653-1699` | High |
| RULE-105 | SNAP error-dollar decision tree: LA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1705-1751` | High |
| RULE-106 | SNAP error-dollar decision tree: ME | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1758-1804` | High |
| RULE-107 | SNAP error-dollar decision tree: MI | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1810-1856` | High |
| RULE-108 | SNAP error-dollar decision tree: MN | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1862-1908` | High |
| RULE-109 | SNAP error-dollar decision tree: MO | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1914-1960` | High |
| RULE-110 | SNAP error-dollar decision tree: MT | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1966-2012` | High |
| RULE-111 | SNAP error-dollar decision tree: NH | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2018-2064` | High |
| RULE-112 | SNAP error-dollar decision tree: NJ | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2070-2116` | High |
| RULE-113 | SNAP error-dollar decision tree: NC | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2122-2168` | High |
| RULE-114 | SNAP error-dollar decision tree: ND | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2174-2220` | High |
| RULE-115 | SNAP error-dollar decision tree: OK | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2226-2272` | High |
| RULE-116 | SNAP error-dollar decision tree: OR | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2278-2324` | High |
| RULE-117 | SNAP error-dollar decision tree: RI | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2332-2380` | High |
| RULE-118 | SNAP error-dollar decision tree: SD | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2386-2432` | High |
| RULE-119 | SNAP error-dollar decision tree: TX | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2438-2484` | High |
| RULE-120 | SNAP error-dollar decision tree: UT | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2491-2537` | High |
| RULE-121 | SNAP error-dollar decision tree: VT | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2543-2589` | High |
| RULE-122 | SNAP error-dollar decision tree: VI | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2595-2641` | High |
| RULE-123 | SNAP error-dollar decision tree: WA | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2648-2694` | High |
| RULE-124 | SNAP error-dollar decision tree: WV | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2700-2746` | High |
| RULE-125 | SNAP error-dollar decision tree: WI | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2752-2798` | High |
| RULE-126 | SNAP error-dollar decision tree: WY | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2804-2850` | High |
| RULE-127 | Case risk signal score (0 to 100) | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:952-973` | High |
| RULE-128 | Primary error signal for a flagged case | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:976-1006` | High |
| RULE-129 | Review-queue entry and priority | Lifecycle | P0 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:1018-1056` | High |
| RULE-130 | Feature pipeline run: which cases are scored | Lifecycle | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:1058-1118` | High |
| RULE-131 | Poverty-line ratio used as a feature | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:308-312` | High |
| RULE-132 | Worker error rate used as a feature | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:282-295` | Medium |
| RULE-133 | Income-change count over 60 days | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:419-439` | High |
| RULE-134 | Address-change count over 90 days | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:447-465` | High |
| RULE-135 | Dependent aging-out flag | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:378-386` | High |
| RULE-136 | Medicaid composite error probability | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:256-275` | High |
| RULE-137 | Medicaid risk band | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:277-281` | High |
| RULE-138 | Medicaid predicted error amount | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:283-318` | High |
| RULE-139 | Medicaid 'confidence' value | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:320-323` | High |
| RULE-140 | Medicaid failure and no-evidence default | Validation | P0 | `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:102-120` | Medium |
| RULE-141 | Medicaid second-opinion check (Z3) | Validation | P1 | `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:195-200` | Medium |
| RULE-142 | Error direction from element attribution | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/deriveErrorDirection.ts:27-52` | High |
| RULE-143 | Weight calibration from labeled outcomes | Calculation | P0 | `artifacts/jawn-quality-control/source/ml/qcWeightCalibration.service.ts:143-250` | High |
| RULE-144 | Starting element weights and thresholds by program | Policy | P0 | `artifacts/jawn-quality-control/source/ml/qcWeightCalibration.service.ts:37-133` | High |
| RULE-145 | Section 8 starting parameters and interaction | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/section8ErrorPrediction.service.ts:28-48` | Medium |
| RULE-146 | SSI starting parameters and interaction | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/ssiErrorPrediction.service.ts:21-64` | Medium |
| RULE-147 | CCDF starting parameters and interaction | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/ccdfErrorPrediction.service.ts:37-66` | Medium |
| RULE-148 | EITC starting parameters and interaction | Calculation | P1 | `artifacts/jawn-quality-control/source/ml/eitcErrorPrediction.service.ts:43-72` | Medium |
| RULE-149 | Model training job lifecycle | Lifecycle | P1 | `artifacts/jawn-quality-control/source/ml/mlPipeline.service.ts:54-99` | High |
| RULE-150 | Count of labeled outcomes | Validation | P1 | `artifacts/jawn-quality-control/source/ml/mlPipeline.service.ts:110-119` | High |
| RULE-151 | Constants inventory (logic not yet extracted): Drift detection (PSI) and outcome starvatio | Policy | P1 | `artifacts/jawn-quality-control/source/ml/driftDetection.service.ts:1595-2480` | Low |
| RULE-152 | Constants inventory (logic not yet extracted): Fairness analysis (z-test, four-fifths rule | Policy | P1 | `artifacts/jawn-quality-control/source/ml/fairnessAnalysis.service.ts:161-1505` | Low |
| RULE-153 | Constants inventory (logic not yet extracted): Churn prediction (logistic) | Policy | P1 | `artifacts/jawn-quality-control/source/ml/churnPrediction.service.ts:95-543` | Low |
| RULE-154 | Constants inventory (logic not yet extracted): Churn tracking and interventions | Policy | P1 | `artifacts/jawn-quality-control/source/ml/churnTracking.service.ts:36-40` | Low |
| RULE-155 | Constants inventory (logic not yet extracted): Administrative churn index | Policy | P1 | `artifacts/jawn-quality-control/source/ml/administrativeChurnIndex.service.ts:61-80` | Low |
| RULE-156 | Constants inventory (logic not yet extracted): Proactive EITC profiling | Policy | P1 | `artifacts/jawn-quality-control/source/ml/proactiveProfiling.service.ts:40-164` | Low |
| RULE-157 | Constants inventory (logic not yet extracted): Historical QC outcome ingestion | Policy | P1 | `artifacts/jawn-quality-control/source/ml/historicalCaseIngestion.service.ts:151-331` | Low |
| RULE-158 | Constants inventory (logic not yet extracted): Benefit desert analytics | Policy | P1 | `artifacts/jawn-quality-control/source/ml/analyticsSnapshot.service.ts:148-205` | Low |
| RULE-159 | Constants inventory (logic not yet extracted): Monitored model registry | Policy | P1 | `artifacts/jawn-quality-control/source/ml/monitoredModels.config.ts:33-118` | Low |
| RULE-160 | Constants inventory (logic not yet extracted): VITA error prediction | Policy | P1 | `artifacts/jawn-quality-control/source/ml/vitaErrorPrediction.service.ts:35-61` | Low |
| RULE-161 | Constants inventory (logic not yet extracted): Medicaid PERM element catalog | Policy | P1 | `artifacts/jawn-quality-control/source/ml/medicaidPermElements.ts:47-128` | Low |

## Calculation rules

### RULE-074: SNAP error-dollar decision tree: DC
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:56-102`
**Plain English:** Predicts the average SNAP payment error in dollars for a DC case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, rawben_rel_max.
**Specification:**
```
Given a SNAP feature vector for jurisdiction DC
  When  fv.earned_by_hh_size >= 0.042 AND fv.rawben_rel_max > 0.9
  Then  predicted mean error = $38.40, based on 289 cases (model period FY2017-2023)   [line 63]
  When  fv.earned_by_hh_size >= 0.042 AND !(fv.rawben_rel_max > 0.9)
  Then  predicted mean error = $18.70, based on 412 cases (model period FY2017-2023)   [line 72]
  When  !(fv.earned_by_hh_size >= 0.042) AND fv.deductions_by_hh_size > 0.15
  Then  predicted mean error = $52.10, based on 198 cases (model period FY2017-2023)   [line 84]
  When  !(fv.earned_by_hh_size >= 0.042) AND !(fv.deductions_by_hh_size > 0.15)
  Then  predicted mean error = $24.30, based on 531 cases (model period FY2017-2023)   [line 93]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, rawben_rel_max; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-075: SNAP error-dollar decision tree: MD
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:108-154`
**Plain English:** Predicts the average SNAP payment error in dollars for a MD case by following a small decision tree on cert_HH_size_FS_n, earned_by_hh_size, shelter_to_gross_income_ratio.
**Specification:**
```
Given a SNAP feature vector for jurisdiction MD
  When  fv.earned_by_hh_size < 0.42 AND fv.cert_HH_size_FS_n > 3
  Then  predicted mean error = $111.00, based on 315 cases (model period FY2017-2023)   [line 115]
  When  fv.earned_by_hh_size < 0.42 AND !(fv.cert_HH_size_FS_n > 3)
  Then  predicted mean error = $50.00, based on 428 cases (model period FY2017-2023)   [line 124]
  When  !(fv.earned_by_hh_size < 0.42) AND fv.shelter_to_gross_income_ratio > 0.45
  Then  predicted mean error = $71.00, based on 187 cases (model period FY2017-2023)   [line 136]
  When  !(fv.earned_by_hh_size < 0.42) AND !(fv.shelter_to_gross_income_ratio > 0.45)
  Then  predicted mean error = $8.30, based on 492 cases (model period FY2017-2023)   [line 145]
```
**Parameters:** features: cert_HH_size_FS_n, earned_by_hh_size, shelter_to_gross_income_ratio; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-076: SNAP error-dollar decision tree: AR
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:167-213`
**Plain English:** Predicts the average SNAP payment error in dollars for a AR case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction AR
  When  fv.earned_by_hh_size < 0.1 AND fv.shelter_expenses < 954
  Then  predicted mean error = $2.50, based on 2152 cases (model period FY2017-2023)   [line 174]
  When  fv.earned_by_hh_size < 0.1 AND !(fv.shelter_expenses < 954)
  Then  predicted mean error = $8.50, based on 1435 cases (model period FY2017-2023)   [line 183]
  When  !(fv.earned_by_hh_size < 0.1) AND fv.deductions_by_hh_size < 54
  Then  predicted mean error = $14.00, based on 708 cases (model period FY2017-2023)   [line 195]
  When  !(fv.earned_by_hh_size < 0.1) AND !(fv.deductions_by_hh_size < 54)
  Then  predicted mean error = $30.00, based on 472 cases (model period FY2017-2023)   [line 204]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-077: SNAP error-dollar decision tree: DE
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:220-266`
**Plain English:** Predicts the average SNAP payment error in dollars for a DE case by following a small decision tree on cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction DE
  When  fv.earned_by_hh_size < 0.5 AND fv.cert_HH_size_FS_n < 4
  Then  predicted mean error = $8.00, based on 879 cases (model period FY2017-2023)   [line 227]
  When  fv.earned_by_hh_size < 0.5 AND !(fv.cert_HH_size_FS_n < 4)
  Then  predicted mean error = $14.00, based on 586 cases (model period FY2017-2023)   [line 236]
  When  !(fv.earned_by_hh_size < 0.5) AND fv.deductions_by_hh_size < 124
  Then  predicted mean error = $86.00, based on 266 cases (model period FY2017-2023)   [line 248]
  When  !(fv.earned_by_hh_size < 0.5) AND !(fv.deductions_by_hh_size < 124)
  Then  predicted mean error = $32.00, based on 398 cases (model period FY2017-2023)   [line 257]
```
**Parameters:** features: cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-078: SNAP error-dollar decision tree: GA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:273-319`
**Plain English:** Predicts the average SNAP payment error in dollars for a GA case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction GA
  When  fv.earned_by_hh_size < 0.13 AND fv.deductions_by_hh_size < 48
  Then  predicted mean error = $7.00, based on 1781 cases (model period FY2017-2023)   [line 280]
  When  fv.earned_by_hh_size < 0.13 AND !(fv.deductions_by_hh_size < 48)
  Then  predicted mean error = $17.00, based on 1187 cases (model period FY2017-2023)   [line 289]
  When  !(fv.earned_by_hh_size < 0.13) AND fv.deductions_by_hh_size < 81
  Then  predicted mean error = $95.00, based on 494 cases (model period FY2017-2023)   [line 301]
  When  !(fv.earned_by_hh_size < 0.13) AND !(fv.deductions_by_hh_size < 81)
  Then  predicted mean error = $32.00, based on 741 cases (model period FY2017-2023)   [line 310]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-079: SNAP error-dollar decision tree: IL
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:326-372`
**Plain English:** Predicts the average SNAP payment error in dollars for a IL case by following a small decision tree on cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction IL
  When  fv.earned_by_hh_size < 0.23 AND fv.cert_HH_size_FS_n < 7
  Then  predicted mean error = $5.50, based on 1742 cases (model period FY2017-2023)   [line 333]
  When  fv.earned_by_hh_size < 0.23 AND !(fv.cert_HH_size_FS_n < 7)
  Then  predicted mean error = $12.00, based on 1162 cases (model period FY2017-2023)   [line 342]
  When  !(fv.earned_by_hh_size < 0.23) AND fv.deductions_by_hh_size >= 65
  Then  predicted mean error = $26.00, based on 691 cases (model period FY2017-2023)   [line 354]
  When  !(fv.earned_by_hh_size < 0.23) AND !(fv.deductions_by_hh_size >= 65)
  Then  predicted mean error = $65.00, based on 460 cases (model period FY2017-2023)   [line 363]
```
**Parameters:** features: cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-080: SNAP error-dollar decision tree: KY
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:379-425`
**Plain English:** Predicts the average SNAP payment error in dollars for a KY case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction KY
  When  fv.earned_by_hh_size < 0.33 AND fv.deductions_by_hh_size < 42
  Then  predicted mean error = $3.50, based on 2426 cases (model period FY2017-2023)   [line 386]
  When  fv.earned_by_hh_size < 0.33 AND !(fv.deductions_by_hh_size < 42)
  Then  predicted mean error = $7.50, based on 1618 cases (model period FY2017-2023)   [line 395]
  When  !(fv.earned_by_hh_size < 0.33) AND fv.deductions_by_hh_size < 66
  Then  predicted mean error = $40.00, based on 532 cases (model period FY2017-2023)   [line 407]
  When  !(fv.earned_by_hh_size < 0.33) AND !(fv.deductions_by_hh_size < 66)
  Then  predicted mean error = $16.00, based on 799 cases (model period FY2017-2023)   [line 416]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-081: SNAP error-dollar decision tree: MA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:433-481`
**Plain English:** Predicts the average SNAP payment error in dollars for a MA case by following a small decision tree on earned_by_hh_size, shelter_expenses, shelter_to_gross_income_ratio.
**Specification:**
```
Given a SNAP feature vector for jurisdiction MA
  When  fv.earned_by_hh_size < 1.3 AND fv.shelter_expenses < 2466
  Then  predicted mean error = $4.50, based on 2215 cases (model period FY2017-2023)   [line 440]
  When  fv.earned_by_hh_size < 1.3 AND !(fv.shelter_expenses < 2466)
  Then  predicted mean error = $9.00, based on 1477 cases (model period FY2017-2023)   [line 449]
  When  !(fv.earned_by_hh_size < 1.3) AND fv.shelter_to_gross_income_ratio < 1.0
  Then  predicted mean error = $23.00, based on 518 cases (model period FY2017-2023)   [line 463]
  When  !(fv.earned_by_hh_size < 1.3) AND !(fv.shelter_to_gross_income_ratio < 1.0)
  Then  predicted mean error = $52.00, based on 346 cases (model period FY2017-2023)   [line 472]
```
**Parameters:** features: earned_by_hh_size, shelter_expenses, shelter_to_gross_income_ratio; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-082: SNAP error-dollar decision tree: MS
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:488-534`
**Plain English:** Predicts the average SNAP payment error in dollars for a MS case by following a small decision tree on cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction MS
  When  fv.earned_by_hh_size < 0.13 AND fv.cert_HH_size_FS_n < 4
  Then  predicted mean error = $4.00, based on 2168 cases (model period FY2017-2023)   [line 495]
  When  fv.earned_by_hh_size < 0.13 AND !(fv.cert_HH_size_FS_n < 4)
  Then  predicted mean error = $8.00, based on 1445 cases (model period FY2017-2023)   [line 504]
  When  !(fv.earned_by_hh_size < 0.13) AND fv.deductions_by_hh_size >= 61
  Then  predicted mean error = $22.00, based on 886 cases (model period FY2017-2023)   [line 516]
  When  !(fv.earned_by_hh_size < 0.13) AND !(fv.deductions_by_hh_size >= 61)
  Then  predicted mean error = $65.00, based on 590 cases (model period FY2017-2023)   [line 525]
```
**Parameters:** features: cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-083: SNAP error-dollar decision tree: NE
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:541-587`
**Plain English:** Predicts the average SNAP payment error in dollars for a NE case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction NE
  When  fv.earned_by_hh_size < 0.64 AND fv.deductions_by_hh_size >= 41
  Then  predicted mean error = $1.50, based on 1636 cases (model period FY2017-2023)   [line 548]
  When  fv.earned_by_hh_size < 0.64 AND !(fv.deductions_by_hh_size >= 41)
  Then  predicted mean error = $4.00, based on 1091 cases (model period FY2017-2023)   [line 557]
  When  !(fv.earned_by_hh_size < 0.64) AND fv.deductions_by_hh_size >= 56
  Then  predicted mean error = $10.00, based on 867 cases (model period FY2017-2023)   [line 569]
  When  !(fv.earned_by_hh_size < 0.64) AND !(fv.deductions_by_hh_size >= 56)
  Then  predicted mean error = $28.00, based on 578 cases (model period FY2017-2023)   [line 578]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-084: SNAP error-dollar decision tree: NV
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:594-640`
**Plain English:** Predicts the average SNAP payment error in dollars for a NV case by following a small decision tree on earned_by_hh_size, shelter_to_gross_income_ratio, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction NV
  When  fv.earned_by_hh_size < 0.19 AND fv.unearned_by_hh_size < 52
  Then  predicted mean error = $3.00, based on 2038 cases (model period FY2017-2023)   [line 601]
  When  fv.earned_by_hh_size < 0.19 AND !(fv.unearned_by_hh_size < 52)
  Then  predicted mean error = $10.00, based on 1358 cases (model period FY2017-2023)   [line 610]
  When  !(fv.earned_by_hh_size < 0.19) AND fv.shelter_to_gross_income_ratio < 1.0
  Then  predicted mean error = $18.00, based on 893 cases (model period FY2017-2023)   [line 622]
  When  !(fv.earned_by_hh_size < 0.19) AND !(fv.shelter_to_gross_income_ratio < 1.0)
  Then  predicted mean error = $50.00, based on 595 cases (model period FY2017-2023)   [line 631]
```
**Parameters:** features: earned_by_hh_size, shelter_to_gross_income_ratio, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-085: SNAP error-dollar decision tree: NY
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:647-693`
**Plain English:** Predicts the average SNAP payment error in dollars for a NY case by following a small decision tree on cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction NY
  When  fv.earned_by_hh_size < 0.36 AND fv.cert_HH_size_FS_n < 2
  Then  predicted mean error = $5.50, based on 1875 cases (model period FY2017-2023)   [line 654]
  When  fv.earned_by_hh_size < 0.36 AND !(fv.cert_HH_size_FS_n < 2)
  Then  predicted mean error = $11.00, based on 1250 cases (model period FY2017-2023)   [line 663]
  When  !(fv.earned_by_hh_size < 0.36) AND fv.deductions_by_hh_size >= 73
  Then  predicted mean error = $24.00, based on 621 cases (model period FY2017-2023)   [line 675]
  When  !(fv.earned_by_hh_size < 0.36) AND !(fv.deductions_by_hh_size >= 73)
  Then  predicted mean error = $60.00, based on 414 cases (model period FY2017-2023)   [line 684]
```
**Parameters:** features: cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-086: SNAP error-dollar decision tree: OH
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:700-746`
**Plain English:** Predicts the average SNAP payment error in dollars for a OH case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction OH
  When  fv.earned_by_hh_size < 0.094 AND fv.deductions_by_hh_size >= 43
  Then  predicted mean error = $4.00, based on 1858 cases (model period FY2017-2023)   [line 707]
  When  fv.earned_by_hh_size < 0.094 AND !(fv.deductions_by_hh_size >= 43)
  Then  predicted mean error = $9.00, based on 1239 cases (model period FY2017-2023)   [line 716]
  When  !(fv.earned_by_hh_size < 0.094) AND fv.deductions_by_hh_size >= 56
  Then  predicted mean error = $20.00, based on 824 cases (model period FY2017-2023)   [line 728]
  When  !(fv.earned_by_hh_size < 0.094) AND !(fv.deductions_by_hh_size >= 56)
  Then  predicted mean error = $52.00, based on 549 cases (model period FY2017-2023)   [line 737]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-087: SNAP error-dollar decision tree: SC
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:753-799`
**Plain English:** Predicts the average SNAP payment error in dollars for a SC case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction SC
  When  fv.earned_by_hh_size < 0.23 AND fv.shelter_expenses < 843
  Then  predicted mean error = $3.00, based on 3019 cases (model period FY2017-2023)   [line 760]
  When  fv.earned_by_hh_size < 0.23 AND !(fv.shelter_expenses < 843)
  Then  predicted mean error = $8.00, based on 2013 cases (model period FY2017-2023)   [line 769]
  When  !(fv.earned_by_hh_size < 0.23) AND fv.deductions_by_hh_size >= 58
  Then  predicted mean error = $17.00, based on 1461 cases (model period FY2017-2023)   [line 781]
  When  !(fv.earned_by_hh_size < 0.23) AND !(fv.deductions_by_hh_size >= 58)
  Then  predicted mean error = $45.00, based on 974 cases (model period FY2017-2023)   [line 790]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-088: SNAP error-dollar decision tree: TN
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:806-852`
**Plain English:** Predicts the average SNAP payment error in dollars for a TN case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, utilities_dollars.
**Specification:**
```
Given a SNAP feature vector for jurisdiction TN
  When  fv.earned_by_hh_size < 0.056 AND (fv.utilities_dollars ?? 0) < 321
  Then  predicted mean error = $3.50, based on 2127 cases (model period FY2017-2023)   [line 813]
  When  fv.earned_by_hh_size < 0.056 AND !((fv.utilities_dollars ?? 0) < 321)
  Then  predicted mean error = $9.00, based on 1418 cases (model period FY2017-2023)   [line 822]
  When  !(fv.earned_by_hh_size < 0.056) AND fv.deductions_by_hh_size >= 62
  Then  predicted mean error = $20.00, based on 796 cases (model period FY2017-2023)   [line 834]
  When  !(fv.earned_by_hh_size < 0.056) AND !(fv.deductions_by_hh_size >= 62)
  Then  predicted mean error = $52.00, based on 531 cases (model period FY2017-2023)   [line 843]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, utilities_dollars; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-089: SNAP error-dollar decision tree: PA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:862-908`
**Plain English:** Predicts the average SNAP payment error in dollars for a PA case by following a small decision tree on earned_by_hh_size, shelter_expenses, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction PA
  When  fv.earned_by_hh_size < 80 AND fv.unearned_by_hh_size > 0
  Then  predicted mean error = $31.20, based on 423 cases (model period FY2017-2023)   [line 869]
  When  fv.earned_by_hh_size < 80 AND !(fv.unearned_by_hh_size > 0)
  Then  predicted mean error = $17.80, based on 298 cases (model period FY2017-2023)   [line 878]
  When  !(fv.earned_by_hh_size < 80) AND fv.shelter_expenses > 500
  Then  predicted mean error = $24.60, based on 187 cases (model period FY2017-2023)   [line 890]
  When  !(fv.earned_by_hh_size < 80) AND !(fv.shelter_expenses > 500)
  Then  predicted mean error = $9.40, based on 604 cases (model period FY2017-2023)   [line 899]
```
**Parameters:** features: earned_by_hh_size, shelter_expenses, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-090: SNAP error-dollar decision tree: NM
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:914-960`
**Plain English:** Predicts the average SNAP payment error in dollars for a NM case by following a small decision tree on cat_stig, children_j, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction NM
  When  fv.earned_by_hh_size < 65 AND fv.children_j > 1
  Then  predicted mean error = $44.80, based on 312 cases (model period FY2017-2023)   [line 921]
  When  fv.earned_by_hh_size < 65 AND !(fv.children_j > 1)
  Then  predicted mean error = $28.10, based on 419 cases (model period FY2017-2023)   [line 930]
  When  !(fv.earned_by_hh_size < 65) AND fv.cat_stig === 1
  Then  predicted mean error = $21.30, based on 189 cases (model period FY2017-2023)   [line 942]
  When  !(fv.earned_by_hh_size < 65) AND !(fv.cat_stig === 1)
  Then  predicted mean error = $11.70, based on 387 cases (model period FY2017-2023)   [line 951]
```
**Parameters:** features: cat_stig, children_j, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-091: SNAP error-dollar decision tree: VA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:966-1012`
**Plain English:** Predicts the average SNAP payment error in dollars for a VA case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, rawben_rel_max.
**Specification:**
```
Given a SNAP feature vector for jurisdiction VA
  When  fv.earned_by_hh_size < 47 AND fv.rawben_rel_max > 0.85
  Then  predicted mean error = $36.80, based on 287 cases (model period FY2017-2023)   [line 973]
  When  fv.earned_by_hh_size < 47 AND !(fv.rawben_rel_max > 0.85)
  Then  predicted mean error = $21.40, based on 341 cases (model period FY2017-2023)   [line 982]
  When  !(fv.earned_by_hh_size < 47) AND fv.deductions_by_hh_size > 10
  Then  predicted mean error = $18.20, based on 203 cases (model period FY2017-2023)   [line 994]
  When  !(fv.earned_by_hh_size < 47) AND !(fv.deductions_by_hh_size > 10)
  Then  predicted mean error = $7.90, based on 498 cases (model period FY2017-2023)   [line 1003]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, rawben_rel_max; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-092: SNAP error-dollar decision tree: AL
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1019-1065`
**Plain English:** Predicts the average SNAP payment error in dollars for a AL case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction AL
  When  fv.deductions_by_hh_size < 35 AND fv.earned_by_hh_size < 53
  Then  predicted mean error = $4.50, based on 2440 cases (model period FY2017-2023)   [line 1026]
  When  fv.deductions_by_hh_size < 35 AND !(fv.earned_by_hh_size < 53)
  Then  predicted mean error = $20.00, based on 1211 cases (model period FY2017-2023)   [line 1035]
  When  !(fv.deductions_by_hh_size < 35) AND fv.deductions_by_hh_size < 66
  Then  predicted mean error = $19.00, based on 892 cases (model period FY2017-2023)   [line 1047]
  When  !(fv.deductions_by_hh_size < 35) AND !(fv.deductions_by_hh_size < 66)
  Then  predicted mean error = $50.00, based on 595 cases (model period FY2017-2023)   [line 1056]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-093: SNAP error-dollar decision tree: AK
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1072-1118`
**Plain English:** Predicts the average SNAP payment error in dollars for a AK case by following a small decision tree on earned_by_hh_size, gross_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction AK
  When  fv.shelter_expenses < 853 AND fv.gross_by_hh_size < 65
  Then  predicted mean error = $1.50, based on 547 cases (model period FY2017-2023)   [line 1079]
  When  fv.shelter_expenses < 853 AND !(fv.gross_by_hh_size < 65)
  Then  predicted mean error = $8.90, based on 891 cases (model period FY2017-2023)   [line 1088]
  When  !(fv.shelter_expenses < 853) AND fv.earned_by_hh_size < 235
  Then  predicted mean error = $15.00, based on 305 cases (model period FY2017-2023)   [line 1100]
  When  !(fv.shelter_expenses < 853) AND !(fv.earned_by_hh_size < 235)
  Then  predicted mean error = $43.00, based on 143 cases (model period FY2017-2023)   [line 1109]
```
**Parameters:** features: earned_by_hh_size, gross_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-094: SNAP error-dollar decision tree: AZ
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1124-1170`
**Plain English:** Predicts the average SNAP payment error in dollars for a AZ case by following a small decision tree on earned_by_hh_size, gross_by_hh_size, shelter_to_gross_income_ratio.
**Specification:**
```
Given a SNAP feature vector for jurisdiction AZ
  When  fv.earned_by_hh_size < 53 AND fv.gross_by_hh_size < 55
  Then  predicted mean error = $5.50, based on 1805 cases (model period FY2017-2023)   [line 1131]
  When  fv.earned_by_hh_size < 53 AND !(fv.gross_by_hh_size < 55)
  Then  predicted mean error = $13.00, based on 1203 cases (model period FY2017-2023)   [line 1140]
  When  !(fv.earned_by_hh_size < 53) AND fv.shelter_to_gross_income_ratio < 2.0
  Then  predicted mean error = $25.00, based on 747 cases (model period FY2017-2023)   [line 1152]
  When  !(fv.earned_by_hh_size < 53) AND !(fv.shelter_to_gross_income_ratio < 2.0)
  Then  predicted mean error = $68.00, based on 498 cases (model period FY2017-2023)   [line 1161]
```
**Parameters:** features: earned_by_hh_size, gross_by_hh_size, shelter_to_gross_income_ratio; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-095: SNAP error-dollar decision tree: CA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1177-1225`
**Plain English:** Predicts the average SNAP payment error in dollars for a CA case by following a small decision tree on deductions_by_hh_size, gross_by_hh_size, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction CA
  When  fv.gross_by_hh_size < 77 AND fv.unearned_by_hh_size < 51
  Then  predicted mean error = $0.10, based on 700 cases (model period FY2017-2023)   [line 1184]
  When  fv.gross_by_hh_size < 77 AND !(fv.unearned_by_hh_size < 51)
  Then  predicted mean error = $0.30, based on 470 cases (model period FY2017-2023)   [line 1193]
  When  !(fv.gross_by_hh_size < 77) AND fv.deductions_by_hh_size >= 113
  Then  predicted mean error = $16.00, based on 1615 cases (model period FY2017-2023)   [line 1207]
  When  !(fv.gross_by_hh_size < 77) AND !(fv.deductions_by_hh_size >= 113)
  Then  predicted mean error = $30.00, based on 1077 cases (model period FY2017-2023)   [line 1216]
```
**Parameters:** features: deductions_by_hh_size, gross_by_hh_size, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-096: SNAP error-dollar decision tree: CO
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1231-1277`
**Plain English:** Predicts the average SNAP payment error in dollars for a CO case by following a small decision tree on cert_HH_size_FS_n, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction CO
  When  fv.earned_by_hh_size < 55 AND fv.cert_HH_size_FS_n < 3
  Then  predicted mean error = $4.00, based on 1745 cases (model period FY2017-2023)   [line 1238]
  When  fv.earned_by_hh_size < 55 AND !(fv.cert_HH_size_FS_n < 3)
  Then  predicted mean error = $9.00, based on 1163 cases (model period FY2017-2023)   [line 1247]
  When  !(fv.earned_by_hh_size < 55) AND fv.shelter_expenses < 1994
  Then  predicted mean error = $20.00, based on 694 cases (model period FY2017-2023)   [line 1259]
  When  !(fv.earned_by_hh_size < 55) AND !(fv.shelter_expenses < 1994)
  Then  predicted mean error = $40.00, based on 463 cases (model period FY2017-2023)   [line 1268]
```
**Parameters:** features: cert_HH_size_FS_n, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-097: SNAP error-dollar decision tree: CT
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1283-1329`
**Plain English:** Predicts the average SNAP payment error in dollars for a CT case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction CT
  When  fv.earned_by_hh_size < 53 AND fv.deductions_by_hh_size < 43
  Then  predicted mean error = $4.50, based on 1932 cases (model period FY2017-2023)   [line 1290]
  When  fv.earned_by_hh_size < 53 AND !(fv.deductions_by_hh_size < 43)
  Then  predicted mean error = $11.00, based on 1288 cases (model period FY2017-2023)   [line 1299]
  When  !(fv.earned_by_hh_size < 53) AND fv.deductions_by_hh_size < 113
  Then  predicted mean error = $64.00, based on 436 cases (model period FY2017-2023)   [line 1311]
  When  !(fv.earned_by_hh_size < 53) AND !(fv.deductions_by_hh_size < 113)
  Then  predicted mean error = $26.00, based on 654 cases (model period FY2017-2023)   [line 1320]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-098: SNAP error-dollar decision tree: FL
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1335-1381`
**Plain English:** Predicts the average SNAP payment error in dollars for a FL case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, utilities_dollars.
**Specification:**
```
Given a SNAP feature vector for jurisdiction FL
  When  fv.earned_by_hh_size < 13 AND (fv.utilities_dollars ?? 0) < 364
  Then  predicted mean error = $3.50, based on 2786 cases (model period FY2017-2023)   [line 1342]
  When  fv.earned_by_hh_size < 13 AND !((fv.utilities_dollars ?? 0) < 364)
  Then  predicted mean error = $15.00, based on 433 cases (model period FY2017-2023)   [line 1351]
  When  !(fv.earned_by_hh_size < 13) AND fv.deductions_by_hh_size >= 124
  Then  predicted mean error = $21.00, based on 699 cases (model period FY2017-2023)   [line 1363]
  When  !(fv.earned_by_hh_size < 13) AND !(fv.deductions_by_hh_size >= 124)
  Then  predicted mean error = $51.00, based on 466 cases (model period FY2017-2023)   [line 1372]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, utilities_dollars; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-099: SNAP error-dollar decision tree: GU
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1387-1433`
**Plain English:** Predicts the average SNAP payment error in dollars for a GU case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction GU
  When  fv.earned_by_hh_size < 61 AND fv.gross_by_hh_size < 84
  Then  predicted mean error = $8.00, based on 587 cases (model period FY2017-2023)   [line 1394]
  When  fv.earned_by_hh_size < 61 AND !(fv.gross_by_hh_size < 84)
  Then  predicted mean error = $18.00, based on 392 cases (model period FY2017-2023)   [line 1403]
  When  !(fv.earned_by_hh_size < 61) AND fv.deductions_by_hh_size >= 145
  Then  predicted mean error = $48.00, based on 256 cases (model period FY2017-2023)   [line 1415]
  When  !(fv.earned_by_hh_size < 61) AND !(fv.deductions_by_hh_size >= 145)
  Then  predicted mean error = $120.00, based on 171 cases (model period FY2017-2023)   [line 1424]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-100: SNAP error-dollar decision tree: HI
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1440-1486`
**Plain English:** Predicts the average SNAP payment error in dollars for a HI case by following a small decision tree on earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction HI
  When  fv.shelter_expenses < 781 AND fv.earned_by_hh_size < 101
  Then  predicted mean error = $5.50, based on 1417 cases (model period FY2017-2023)   [line 1447]
  When  fv.shelter_expenses < 781 AND !(fv.earned_by_hh_size < 101)
  Then  predicted mean error = $14.00, based on 944 cases (model period FY2017-2023)   [line 1456]
  When  !(fv.shelter_expenses < 781) AND fv.earned_by_hh_size < 909
  Then  predicted mean error = $26.00, based on 224 cases (model period FY2017-2023)   [line 1468]
  When  !(fv.shelter_expenses < 781) AND !(fv.earned_by_hh_size < 909)
  Then  predicted mean error = $65.00, based on 150 cases (model period FY2017-2023)   [line 1477]
```
**Parameters:** features: earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-101: SNAP error-dollar decision tree: ID
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1492-1538`
**Plain English:** Predicts the average SNAP payment error in dollars for a ID case by following a small decision tree on cert_HH_size_FS_n, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction ID
  When  fv.earned_by_hh_size < 66 AND fv.cert_HH_size_FS_n < 8
  Then  predicted mean error = $2.50, based on 1880 cases (model period FY2017-2023)   [line 1499]
  When  fv.earned_by_hh_size < 66 AND !(fv.cert_HH_size_FS_n < 8)
  Then  predicted mean error = $6.50, based on 1253 cases (model period FY2017-2023)   [line 1508]
  When  !(fv.earned_by_hh_size < 66) AND fv.shelter_expenses < 2162
  Then  predicted mean error = $8.00, based on 860 cases (model period FY2017-2023)   [line 1520]
  When  !(fv.earned_by_hh_size < 66) AND !(fv.shelter_expenses < 2162)
  Then  predicted mean error = $22.00, based on 573 cases (model period FY2017-2023)   [line 1529]
```
**Parameters:** features: cert_HH_size_FS_n, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-102: SNAP error-dollar decision tree: IN
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1544-1590`
**Plain English:** Predicts the average SNAP payment error in dollars for a IN case by following a small decision tree on cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction IN
  When  fv.earned_by_hh_size < 32 AND fv.cert_HH_size_FS_n < 6
  Then  predicted mean error = $5.00, based on 1802 cases (model period FY2017-2023)   [line 1551]
  When  fv.earned_by_hh_size < 32 AND !(fv.cert_HH_size_FS_n < 6)
  Then  predicted mean error = $10.50, based on 1202 cases (model period FY2017-2023)   [line 1560]
  When  !(fv.earned_by_hh_size < 32) AND fv.deductions_by_hh_size < 59
  Then  predicted mean error = $56.00, based on 469 cases (model period FY2017-2023)   [line 1572]
  When  !(fv.earned_by_hh_size < 32) AND !(fv.deductions_by_hh_size < 59)
  Then  predicted mean error = $26.00, based on 704 cases (model period FY2017-2023)   [line 1581]
```
**Parameters:** features: cert_HH_size_FS_n, deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-103: SNAP error-dollar decision tree: IA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1597-1647`
**Plain English:** Predicts the average SNAP payment error in dollars for a IA case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_to_gross_income_ratio.
**Specification:**
```
Given a SNAP feature vector for jurisdiction IA
  When  fv.deductions_by_hh_size >= 140 AND fv.earned_by_hh_size < 181
  Then  predicted mean error = $7.00, based on 2341 cases (model period FY2017-2023)   [line 1606]
  When  fv.deductions_by_hh_size >= 140 AND !(fv.earned_by_hh_size < 181)
  Then  predicted mean error = $17.00, based on 1561 cases (model period FY2017-2023)   [line 1615]
  When  !(fv.deductions_by_hh_size >= 140) AND fv.shelter_to_gross_income_ratio < 1.0
  Then  predicted mean error = $27.00, based on 429 cases (model period FY2017-2023)   [line 1629]
  When  !(fv.deductions_by_hh_size >= 140) AND !(fv.shelter_to_gross_income_ratio < 1.0)
  Then  predicted mean error = $130.00, based on 286 cases (model period FY2017-2023)   [line 1638]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_to_gross_income_ratio; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-104: SNAP error-dollar decision tree: KS
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1653-1699`
**Plain English:** Predicts the average SNAP payment error in dollars for a KS case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction KS
  When  fv.earned_by_hh_size < 43 AND fv.deductions_by_hh_size >= 49
  Then  predicted mean error = $4.00, based on 1819 cases (model period FY2017-2023)   [line 1660]
  When  fv.earned_by_hh_size < 43 AND !(fv.deductions_by_hh_size >= 49)
  Then  predicted mean error = $7.50, based on 1213 cases (model period FY2017-2023)   [line 1669]
  When  !(fv.earned_by_hh_size < 43) AND fv.deductions_by_hh_size < 69
  Then  predicted mean error = $25.00, based on 514 cases (model period FY2017-2023)   [line 1681]
  When  !(fv.earned_by_hh_size < 43) AND !(fv.deductions_by_hh_size < 69)
  Then  predicted mean error = $12.00, based on 772 cases (model period FY2017-2023)   [line 1690]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-105: SNAP error-dollar decision tree: LA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1705-1751`
**Plain English:** Predicts the average SNAP payment error in dollars for a LA case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction LA
  When  fv.earned_by_hh_size < 51 AND fv.gross_by_hh_size < 78
  Then  predicted mean error = $3.50, based on 1744 cases (model period FY2017-2023)   [line 1712]
  When  fv.earned_by_hh_size < 51 AND !(fv.gross_by_hh_size < 78)
  Then  predicted mean error = $10.00, based on 1162 cases (model period FY2017-2023)   [line 1721]
  When  !(fv.earned_by_hh_size < 51) AND fv.deductions_by_hh_size < 60
  Then  predicted mean error = $38.00, based on 436 cases (model period FY2017-2023)   [line 1733]
  When  !(fv.earned_by_hh_size < 51) AND !(fv.deductions_by_hh_size < 60)
  Then  predicted mean error = $16.00, based on 655 cases (model period FY2017-2023)   [line 1742]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-106: SNAP error-dollar decision tree: ME
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1758-1804`
**Plain English:** Predicts the average SNAP payment error in dollars for a ME case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction ME
  When  fv.earned_by_hh_size < 2.6 AND fv.deductions_by_hh_size >= 131
  Then  predicted mean error = $5.00, based on 1560 cases (model period FY2017-2023)   [line 1765]
  When  fv.earned_by_hh_size < 2.6 AND !(fv.deductions_by_hh_size >= 131)
  Then  predicted mean error = $12.00, based on 1040 cases (model period FY2017-2023)   [line 1774]
  When  !(fv.earned_by_hh_size < 2.6) AND fv.deductions_by_hh_size < 158
  Then  predicted mean error = $48.00, based on 541 cases (model period FY2017-2023)   [line 1786]
  When  !(fv.earned_by_hh_size < 2.6) AND !(fv.deductions_by_hh_size < 158)
  Then  predicted mean error = $22.00, based on 812 cases (model period FY2017-2023)   [line 1795]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-107: SNAP error-dollar decision tree: MI
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1810-1856`
**Plain English:** Predicts the average SNAP payment error in dollars for a MI case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction MI
  When  fv.earned_by_hh_size < 44 AND fv.deductions_by_hh_size >= 152
  Then  predicted mean error = $8.00, based on 1639 cases (model period FY2017-2023)   [line 1817]
  When  fv.earned_by_hh_size < 44 AND !(fv.deductions_by_hh_size >= 152)
  Then  predicted mean error = $14.00, based on 1092 cases (model period FY2017-2023)   [line 1826]
  When  !(fv.earned_by_hh_size < 44) AND fv.deductions_by_hh_size < 61
  Then  predicted mean error = $75.00, based on 486 cases (model period FY2017-2023)   [line 1838]
  When  !(fv.earned_by_hh_size < 44) AND !(fv.deductions_by_hh_size < 61)
  Then  predicted mean error = $32.00, based on 728 cases (model period FY2017-2023)   [line 1847]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-108: SNAP error-dollar decision tree: MN
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1862-1908`
**Plain English:** Predicts the average SNAP payment error in dollars for a MN case by following a small decision tree on earned_by_hh_size, rawben_rel_max, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction MN
  When  fv.earned_by_hh_size < 115 AND fv.unearned_by_hh_size < 52
  Then  predicted mean error = $4.00, based on 2098 cases (model period FY2017-2023)   [line 1869]
  When  fv.earned_by_hh_size < 115 AND !(fv.unearned_by_hh_size < 52)
  Then  predicted mean error = $10.00, based on 1398 cases (model period FY2017-2023)   [line 1878]
  When  !(fv.earned_by_hh_size < 115) AND fv.rawben_rel_max < 0.28
  Then  predicted mean error = $8.00, based on 674 cases (model period FY2017-2023)   [line 1890]
  When  !(fv.earned_by_hh_size < 115) AND !(fv.rawben_rel_max < 0.28)
  Then  predicted mean error = $18.00, based on 449 cases (model period FY2017-2023)   [line 1899]
```
**Parameters:** features: earned_by_hh_size, rawben_rel_max, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-109: SNAP error-dollar decision tree: MO
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1914-1960`
**Plain English:** Predicts the average SNAP payment error in dollars for a MO case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction MO
  When  fv.earned_by_hh_size < 56 AND fv.deductions_by_hh_size >= 40
  Then  predicted mean error = $3.50, based on 1698 cases (model period FY2017-2023)   [line 1921]
  When  fv.earned_by_hh_size < 56 AND !(fv.deductions_by_hh_size >= 40)
  Then  predicted mean error = $8.50, based on 1132 cases (model period FY2017-2023)   [line 1930]
  When  !(fv.earned_by_hh_size < 56) AND fv.deductions_by_hh_size >= 116
  Then  predicted mean error = $22.00, based on 529 cases (model period FY2017-2023)   [line 1942]
  When  !(fv.earned_by_hh_size < 56) AND !(fv.deductions_by_hh_size >= 116)
  Then  predicted mean error = $55.00, based on 353 cases (model period FY2017-2023)   [line 1951]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-110: SNAP error-dollar decision tree: MT
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:1966-2012`
**Plain English:** Predicts the average SNAP payment error in dollars for a MT case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction MT
  When  fv.earned_by_hh_size < 15 AND fv.unearned_by_hh_size < 34
  Then  predicted mean error = $6.00, based on 1369 cases (model period FY2017-2023)   [line 1973]
  When  fv.earned_by_hh_size < 15 AND !(fv.unearned_by_hh_size < 34)
  Then  predicted mean error = $15.00, based on 912 cases (model period FY2017-2023)   [line 1982]
  When  !(fv.earned_by_hh_size < 15) AND fv.deductions_by_hh_size >= 113
  Then  predicted mean error = $20.00, based on 586 cases (model period FY2017-2023)   [line 1994]
  When  !(fv.earned_by_hh_size < 15) AND !(fv.deductions_by_hh_size >= 113)
  Then  predicted mean error = $50.00, based on 390 cases (model period FY2017-2023)   [line 2003]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-111: SNAP error-dollar decision tree: NH
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2018-2064`
**Plain English:** Predicts the average SNAP payment error in dollars for a NH case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction NH
  When  fv.earned_by_hh_size < 153 AND fv.shelter_expenses < 2175
  Then  predicted mean error = $3.00, based on 1277 cases (model period FY2017-2023)   [line 2025]
  When  fv.earned_by_hh_size < 153 AND !(fv.shelter_expenses < 2175)
  Then  predicted mean error = $8.00, based on 851 cases (model period FY2017-2023)   [line 2034]
  When  !(fv.earned_by_hh_size < 153) AND fv.deductions_by_hh_size < 110
  Then  predicted mean error = $50.00, based on 334 cases (model period FY2017-2023)   [line 2046]
  When  !(fv.earned_by_hh_size < 153) AND !(fv.deductions_by_hh_size < 110)
  Then  predicted mean error = $19.00, based on 501 cases (model period FY2017-2023)   [line 2055]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-112: SNAP error-dollar decision tree: NJ
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2070-2116`
**Plain English:** Predicts the average SNAP payment error in dollars for a NJ case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, utilities_dollars.
**Specification:**
```
Given a SNAP feature vector for jurisdiction NJ
  When  fv.earned_by_hh_size < 32 AND fv.deductions_by_hh_size >= 53
  Then  predicted mean error = $2.00, based on 1380 cases (model period FY2017-2023)   [line 2077]
  When  fv.earned_by_hh_size < 32 AND !(fv.deductions_by_hh_size >= 53)
  Then  predicted mean error = $5.50, based on 920 cases (model period FY2017-2023)   [line 2086]
  When  !(fv.earned_by_hh_size < 32) AND (fv.utilities_dollars ?? 0) < 657
  Then  predicted mean error = $44.00, based on 334 cases (model period FY2017-2023)   [line 2098]
  When  !(fv.earned_by_hh_size < 32) AND !((fv.utilities_dollars ?? 0) < 657)
  Then  predicted mean error = $14.00, based on 502 cases (model period FY2017-2023)   [line 2107]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, utilities_dollars; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-113: SNAP error-dollar decision tree: NC
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2122-2168`
**Plain English:** Predicts the average SNAP payment error in dollars for a NC case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction NC
  When  fv.earned_by_hh_size < 26 AND fv.shelter_expenses < 1650
  Then  predicted mean error = $4.50, based on 1725 cases (model period FY2017-2023)   [line 2129]
  When  fv.earned_by_hh_size < 26 AND !(fv.shelter_expenses < 1650)
  Then  predicted mean error = $10.00, based on 1150 cases (model period FY2017-2023)   [line 2138]
  When  !(fv.earned_by_hh_size < 26) AND fv.deductions_by_hh_size >= 120
  Then  predicted mean error = $20.00, based on 739 cases (model period FY2017-2023)   [line 2150]
  When  !(fv.earned_by_hh_size < 26) AND !(fv.deductions_by_hh_size >= 120)
  Then  predicted mean error = $55.00, based on 493 cases (model period FY2017-2023)   [line 2159]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-114: SNAP error-dollar decision tree: ND
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2174-2220`
**Plain English:** Predicts the average SNAP payment error in dollars for a ND case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction ND
  When  fv.earned_by_hh_size < 110 AND fv.deductions_by_hh_size >= 41
  Then  predicted mean error = $3.00, based on 905 cases (model period FY2017-2023)   [line 2181]
  When  fv.earned_by_hh_size < 110 AND !(fv.deductions_by_hh_size >= 41)
  Then  predicted mean error = $6.00, based on 603 cases (model period FY2017-2023)   [line 2190]
  When  !(fv.earned_by_hh_size < 110) AND fv.deductions_by_hh_size >= 91
  Then  predicted mean error = $18.00, based on 388 cases (model period FY2017-2023)   [line 2202]
  When  !(fv.earned_by_hh_size < 110) AND !(fv.deductions_by_hh_size >= 91)
  Then  predicted mean error = $45.00, based on 258 cases (model period FY2017-2023)   [line 2211]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-115: SNAP error-dollar decision tree: OK
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2226-2272`
**Plain English:** Predicts the average SNAP payment error in dollars for a OK case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction OK
  When  fv.earned_by_hh_size < 50 AND fv.shelter_expenses < 964
  Then  predicted mean error = $4.00, based on 2050 cases (model period FY2017-2023)   [line 2233]
  When  fv.earned_by_hh_size < 50 AND !(fv.shelter_expenses < 964)
  Then  predicted mean error = $9.50, based on 1367 cases (model period FY2017-2023)   [line 2242]
  When  !(fv.earned_by_hh_size < 50) AND fv.deductions_by_hh_size >= 62
  Then  predicted mean error = $21.00, based on 788 cases (model period FY2017-2023)   [line 2254]
  When  !(fv.earned_by_hh_size < 50) AND !(fv.deductions_by_hh_size >= 62)
  Then  predicted mean error = $55.00, based on 525 cases (model period FY2017-2023)   [line 2263]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-116: SNAP error-dollar decision tree: OR
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2278-2324`
**Plain English:** Predicts the average SNAP payment error in dollars for a OR case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction OR
  When  fv.earned_by_hh_size < 101 AND fv.deductions_by_hh_size < 46
  Then  predicted mean error = $6.00, based on 1727 cases (model period FY2017-2023)   [line 2285]
  When  fv.earned_by_hh_size < 101 AND !(fv.deductions_by_hh_size < 46)
  Then  predicted mean error = $13.00, based on 1151 cases (model period FY2017-2023)   [line 2294]
  When  !(fv.earned_by_hh_size < 101) AND fv.deductions_by_hh_size >= 123
  Then  predicted mean error = $30.00, based on 605 cases (model period FY2017-2023)   [line 2306]
  When  !(fv.earned_by_hh_size < 101) AND !(fv.deductions_by_hh_size >= 123)
  Then  predicted mean error = $72.00, based on 404 cases (model period FY2017-2023)   [line 2315]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-117: SNAP error-dollar decision tree: RI
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2332-2380`
**Plain English:** Predicts the average SNAP payment error in dollars for a RI case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction RI
  When  fv.deductions_by_hh_size >= 661 AND fv.earned_by_hh_size < 667
  Then  predicted mean error = $5.00, based on 1047 cases (model period FY2017-2023)   [line 2341]
  When  fv.deductions_by_hh_size >= 661 AND !(fv.earned_by_hh_size < 667)
  Then  predicted mean error = $14.00, based on 698 cases (model period FY2017-2023)   [line 2350]
  When  !(fv.deductions_by_hh_size >= 661) AND fv.gross_by_hh_size < 82
  Then  predicted mean error = $25.00, based on 957 cases (model period FY2017-2023)   [line 2362]
  When  !(fv.deductions_by_hh_size >= 661) AND !(fv.gross_by_hh_size < 82)
  Then  predicted mean error = $65.00, based on 638 cases (model period FY2017-2023)   [line 2371]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-118: SNAP error-dollar decision tree: SD
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2386-2432`
**Plain English:** Predicts the average SNAP payment error in dollars for a SD case by following a small decision tree on earned_by_hh_size, gross_by_hh_size, utilities_dollars.
**Specification:**
```
Given a SNAP feature vector for jurisdiction SD
  When  fv.earned_by_hh_size < 98 AND fv.gross_by_hh_size < 79
  Then  predicted mean error = $1.00, based on 1532 cases (model period FY2017-2023)   [line 2393]
  When  fv.earned_by_hh_size < 98 AND !(fv.gross_by_hh_size < 79)
  Then  predicted mean error = $3.50, based on 1022 cases (model period FY2017-2023)   [line 2402]
  When  !(fv.earned_by_hh_size < 98) AND (fv.utilities_dollars ?? 0) < 768
  Then  predicted mean error = $22.00, based on 522 cases (model period FY2017-2023)   [line 2414]
  When  !(fv.earned_by_hh_size < 98) AND !((fv.utilities_dollars ?? 0) < 768)
  Then  predicted mean error = $55.00, based on 348 cases (model period FY2017-2023)   [line 2423]
```
**Parameters:** features: earned_by_hh_size, gross_by_hh_size, utilities_dollars; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-119: SNAP error-dollar decision tree: TX
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2438-2484`
**Plain English:** Predicts the average SNAP payment error in dollars for a TX case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction TX
  When  fv.earned_by_hh_size < 44 AND fv.unearned_by_hh_size < 38
  Then  predicted mean error = $3.50, based on 1877 cases (model period FY2017-2023)   [line 2445]
  When  fv.earned_by_hh_size < 44 AND !(fv.unearned_by_hh_size < 38)
  Then  predicted mean error = $12.00, based on 1252 cases (model period FY2017-2023)   [line 2454]
  When  !(fv.earned_by_hh_size < 44) AND fv.deductions_by_hh_size >= 72
  Then  predicted mean error = $21.00, based on 566 cases (model period FY2017-2023)   [line 2466]
  When  !(fv.earned_by_hh_size < 44) AND !(fv.deductions_by_hh_size >= 72)
  Then  predicted mean error = $55.00, based on 378 cases (model period FY2017-2023)   [line 2475]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-120: SNAP error-dollar decision tree: UT
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2491-2537`
**Plain English:** Predicts the average SNAP payment error in dollars for a UT case by following a small decision tree on cert_HH_size_FS_n, earned_by_hh_size, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction UT
  When  fv.cert_HH_size_FS_n < 4 AND fv.earned_by_hh_size < 32
  Then  predicted mean error = $4.00, based on 2275 cases (model period FY2017-2023)   [line 2498]
  When  fv.cert_HH_size_FS_n < 4 AND !(fv.earned_by_hh_size < 32)
  Then  predicted mean error = $8.00, based on 1516 cases (model period FY2017-2023)   [line 2507]
  When  !(fv.cert_HH_size_FS_n < 4) AND fv.unearned_by_hh_size < 494
  Then  predicted mean error = $12.00, based on 601 cases (model period FY2017-2023)   [line 2519]
  When  !(fv.cert_HH_size_FS_n < 4) AND !(fv.unearned_by_hh_size < 494)
  Then  predicted mean error = $28.00, based on 399 cases (model period FY2017-2023)   [line 2528]
```
**Parameters:** features: cert_HH_size_FS_n, earned_by_hh_size, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-121: SNAP error-dollar decision tree: VT
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2543-2589`
**Plain English:** Predicts the average SNAP payment error in dollars for a VT case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction VT
  When  fv.earned_by_hh_size < 27 AND fv.deductions_by_hh_size >= 299
  Then  predicted mean error = $2.00, based on 1240 cases (model period FY2017-2023)   [line 2550]
  When  fv.earned_by_hh_size < 27 AND !(fv.deductions_by_hh_size >= 299)
  Then  predicted mean error = $6.00, based on 826 cases (model period FY2017-2023)   [line 2559]
  When  !(fv.earned_by_hh_size < 27) AND fv.deductions_by_hh_size < 142
  Then  predicted mean error = $38.00, based on 474 cases (model period FY2017-2023)   [line 2571]
  When  !(fv.earned_by_hh_size < 27) AND !(fv.deductions_by_hh_size < 142)
  Then  predicted mean error = $15.00, based on 711 cases (model period FY2017-2023)   [line 2580]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-122: SNAP error-dollar decision tree: VI
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2595-2641`
**Plain English:** Predicts the average SNAP payment error in dollars for a VI case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction VI
  When  fv.earned_by_hh_size < 29 AND fv.shelter_expenses < 667
  Then  predicted mean error = $7.00, based on 467 cases (model period FY2017-2023)   [line 2602]
  When  fv.earned_by_hh_size < 29 AND !(fv.shelter_expenses < 667)
  Then  predicted mean error = $16.00, based on 312 cases (model period FY2017-2023)   [line 2611]
  When  !(fv.earned_by_hh_size < 29) AND fv.deductions_by_hh_size >= 66
  Then  predicted mean error = $30.00, based on 200 cases (model period FY2017-2023)   [line 2623]
  When  !(fv.earned_by_hh_size < 29) AND !(fv.deductions_by_hh_size >= 66)
  Then  predicted mean error = $75.00, based on 134 cases (model period FY2017-2023)   [line 2632]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-123: SNAP error-dollar decision tree: WA
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2648-2694`
**Plain English:** Predicts the average SNAP payment error in dollars for a WA case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, shelter_expenses.
**Specification:**
```
Given a SNAP feature vector for jurisdiction WA
  When  fv.earned_by_hh_size < 7 AND fv.shelter_expenses < 2136
  Then  predicted mean error = $1.50, based on 1814 cases (model period FY2017-2023)   [line 2655]
  When  fv.earned_by_hh_size < 7 AND !(fv.shelter_expenses < 2136)
  Then  predicted mean error = $5.00, based on 1210 cases (model period FY2017-2023)   [line 2664]
  When  !(fv.earned_by_hh_size < 7) AND fv.deductions_by_hh_size >= 98
  Then  predicted mean error = $23.00, based on 661 cases (model period FY2017-2023)   [line 2676]
  When  !(fv.earned_by_hh_size < 7) AND !(fv.deductions_by_hh_size >= 98)
  Then  predicted mean error = $58.00, based on 441 cases (model period FY2017-2023)   [line 2685]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, shelter_expenses; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-124: SNAP error-dollar decision tree: WV
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2700-2746`
**Plain English:** Predicts the average SNAP payment error in dollars for a WV case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction WV
  When  fv.earned_by_hh_size < 52 AND fv.deductions_by_hh_size >= 42
  Then  predicted mean error = $4.50, based on 1894 cases (model period FY2017-2023)   [line 2707]
  When  fv.earned_by_hh_size < 52 AND !(fv.deductions_by_hh_size >= 42)
  Then  predicted mean error = $10.00, based on 1262 cases (model period FY2017-2023)   [line 2716]
  When  !(fv.earned_by_hh_size < 52) AND fv.deductions_by_hh_size < 67
  Then  predicted mean error = $56.00, based on 344 cases (model period FY2017-2023)   [line 2728]
  When  !(fv.earned_by_hh_size < 52) AND !(fv.deductions_by_hh_size < 67)
  Then  predicted mean error = $22.00, based on 516 cases (model period FY2017-2023)   [line 2737]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-125: SNAP error-dollar decision tree: WI
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2752-2798`
**Plain English:** Predicts the average SNAP payment error in dollars for a WI case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction WI
  When  fv.earned_by_hh_size < 49 AND fv.deductions_by_hh_size >= 83
  Then  predicted mean error = $3.50, based on 1994 cases (model period FY2017-2023)   [line 2759]
  When  fv.earned_by_hh_size < 49 AND !(fv.deductions_by_hh_size >= 83)
  Then  predicted mean error = $7.50, based on 1330 cases (model period FY2017-2023)   [line 2768]
  When  !(fv.earned_by_hh_size < 49) AND fv.gross_by_hh_size >= 527
  Then  predicted mean error = $18.00, based on 960 cases (model period FY2017-2023)   [line 2780]
  When  !(fv.earned_by_hh_size < 49) AND !(fv.gross_by_hh_size >= 527)
  Then  predicted mean error = $42.00, based on 640 cases (model period FY2017-2023)   [line 2789]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, gross_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-126: SNAP error-dollar decision tree: WY
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/snapQcTrees.ts:2804-2850`
**Plain English:** Predicts the average SNAP payment error in dollars for a WY case by following a small decision tree on deductions_by_hh_size, earned_by_hh_size, unearned_by_hh_size.
**Specification:**
```
Given a SNAP feature vector for jurisdiction WY
  When  fv.earned_by_hh_size < 52 AND fv.unearned_by_hh_size < 96
  Then  predicted mean error = $2.00, based on 656 cases (model period FY2017-2023)   [line 2811]
  When  fv.earned_by_hh_size < 52 AND !(fv.unearned_by_hh_size < 96)
  Then  predicted mean error = $5.50, based on 438 cases (model period FY2017-2023)   [line 2820]
  When  !(fv.earned_by_hh_size < 52) AND fv.deductions_by_hh_size >= 97
  Then  predicted mean error = $11.00, based on 244 cases (model period FY2017-2023)   [line 2832]
  When  !(fv.earned_by_hh_size < 52) AND !(fv.deductions_by_hh_size >= 97)
  Then  predicted mean error = $28.00, based on 163 cases (model period FY2017-2023)   [line 2841]
```
**Parameters:** features: deductions_by_hh_size, earned_by_hh_size, unearned_by_hh_size; 4 leaves; leaf values and case counts as listed in the specification; the model period is the literal 'FY2017-2023'.
**Edge cases handled:** Missing or non-numeric inputs make every comparison false, so the case silently takes the 'otherwise' branch and gets a normal-looking leaf (verified: the DC tree with no inputs returns $24.30 from 531 cases).
**Suspected defect:** Thresholds for the same feature differ by orders of magnitude between states (see the cross-tree note in the summary), which suggests inconsistent units; the origin of the leaf values is not stated in code.
**Confidence:** High - Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)

### RULE-127: Case risk signal score (0 to 100)
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:952-973`
**Plain English:** Adds points for income changes, household instability, prior denials, ABAWD months used and shelter-to-income ratio to rank a case for review.
**Specification:**
```
Given a case feature vector
  When  the score is computed
  Then  score = min(30, incomeChanges60d x 10) + round(instability x 25) + min(20, priorDenials x 10) + (15 if abawdMonthsUsed >= 2, else 8 if >= 1) + (10 if shelterRatio >= 0.99, else 5 if >= 0.5)
  And   the result is capped at 100
```
**Parameters:** caps: 30, 20, 100; multipliers: 10, 25, 10; ABAWD points: 15 / 8; shelter points: 10 / 5 at ratios 0.99 / 0.5. Verified by running the real function on 4 hand-computed cases (all matched).
**Edge cases handled:** Instability score is expected in the 0 to 1 range; larger values would raise the score before the cap.
**Suspected defect:** Hand-chosen weights with no stated basis; the same score drives review priority and deadlines.
**Confidence:** High - What evidence supports these weights and the 35/60/80 cut-offs used with this score?

### RULE-128: Primary error signal for a flagged case
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:976-1006`
**Plain English:** Labels the case with the first matching reason, checked in a fixed order.
**Specification:**
```
Given a case feature vector
  When  checked in order: incomeChanges60d >= 3, then instability >= 0.5 or addressChanges90d >= 2, then priorDenials >= 2, then abawdMonthsUsed >= 2, then shelterRatio >= 0.5
  Then  the first match gives the predicted error type and category (income, household, eligibility, work requirement, expenses); otherwise general_risk / other
```
**Parameters:** thresholds: 3, 0.5, 2, 2, 2, 0.5
**Edge cases handled:** Only one reason is reported even when several apply.
**Suspected defect:** The reason order is arbitrary and can hide a larger risk behind an earlier, smaller one.
**Confidence:** High

### RULE-131: Poverty-line ratio used as a feature
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:308-312`
**Plain English:** Computes monthly income as a ratio of a fixed poverty-line formula.
**Specification:**
```
Given household size and gross monthly income from the application data
  When  the case features are extracted
  Then  fplBase = 1255 + (size - 1) x 438 (monthly dollars) and incomeFplRatio = monthlyIncome / fplBase
```
**Parameters:** base 1255; step 438.
**Edge cases handled:** A missing size defaults to 1 and a missing income to 0.
**Suspected defect:** The poverty line is hard-coded from a past year, not read from governed policy data, so it goes stale every year.
**Confidence:** High - Which year do these figures represent, and which governed parameter should replace them?

### RULE-132: Worker error rate used as a feature
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:282-295`
**Plain English:** Divides the number of error reports against the assigned worker by that worker's current caseload.
**Specification:**
```
Given a case with an assigned worker
  When  features are extracted
  Then  rate = min(1, count(error_reports reported by the worker) / max(current caseload, 1))
```
**Parameters:** cap 1; floor on caseload 1.
**Edge cases handled:** No assigned worker gives caseload 0 and rate 0.
**Suspected defect:** All-time error reports are divided by the current caseload, so the numerator and denominator cover different populations and periods; a person-level feature also raises fairness and labor-practice concerns. The query uses a column (reported_by) that the declared table stub does not have.
**Confidence:** Medium - Should individual worker history be a risk feature at all, and over what period?

### RULE-133: Income-change count over 60 days
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:419-439`
**Plain English:** Counts audit-log actions about income on the case in the last 60 days.
**Specification:**
```
Given a case id
  When  features are extracted
  Then  incomeChangesLast60Days = count of audit_logs rows for the case whose action contains 'income' or equals change_of_circumstance, income_update or earned_income_change, created in the last 60 days
```
**Parameters:** window 60 days.
**Edge cases handled:** A query failure sets the count to 0.
**Suspected defect:** Depends on free-text action names in the audit log, and a failure looks the same as no changes.
**Confidence:** High

### RULE-134: Address-change count over 90 days
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:447-465`
**Plain English:** Counts audit-log actions about address or contact changes on the case in the last 90 days.
**Specification:**
```
Given a case id
  When  features are extracted
  Then  addressChangesLast90Days = count of matching audit_logs rows in the last 90 days
```
**Parameters:** window 90 days.
**Edge cases handled:** A query failure sets the count to 0.
**Suspected defect:** Same weaknesses as the income-change count.
**Confidence:** High

### RULE-135: Dependent aging-out flag
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:378-386`
**Plain English:** Flags a household that has a member aged exactly 18 or 19.
**Specification:**
```
Given the household members in the application data
  When  features are extracted
  Then  dependentAgingCliff = true if any member's age equals 18 or 19
```
**Parameters:** ages 18 and 19.
**Edge cases handled:** Members without an age are ignored.
**Suspected defect:** Ages come from several possible key names in a free-form JSON blob.
**Confidence:** High

### RULE-136: Medicaid composite error probability
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:256-275`
**Plain English:** Adds up weight times probability across the Medicaid elements, then a small bump for repeated income changes.
**Specification:**
```
Given the element probabilities and the number of income changes in 60 days
  When  the composite is computed
  Then  composite = sum(weight(code) x probability), weights default to 0.05 when a code has no weight
  And   + 0.07 if income changes >= 4, else + 0.04 if >= 2
  And   the result is rounded to 3 decimals and capped at 0.99
```
**Parameters:** weights M01..M10 = 0.22, 0.16, 0.13, 0.10, 0.09, 0.17, 0.06, 0.04, 0.02, 0.01 (sum 1.00); bumps 0.07 / 0.04.
**Edge cases handled:** No elements gives 0.
**Suspected defect:** Because the weights sum to 1, the composite is a weighted average. Verified by running the real code: income certainly wrong (M01 = 1.0) gives 0.22, rated low; two certain errors give 0.39, medium. One confident error can never reach high.
**Confidence:** High - Should the composite combine element probabilities as a weighted average, or as the chance that at least one element is wrong?

### RULE-137: Medicaid risk band
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:277-281`
**Plain English:** Turns the composite into low, medium or high.
**Specification:**
```
Given a composite and a threshold (default 0.55 for high)
  When  composite >= threshold
  Then  high
  When  composite >= threshold x 0.7
  Then  medium
  Otherwise low
```
**Parameters:** threshold 0.55 (configurable); medium cut = 70% of threshold.
**Edge cases handled:** The threshold can be overridden by the model configuration.
**Suspected defect:** The medium cut-off is a fixed fraction of the threshold, not separately set.
**Confidence:** High

### RULE-138: Medicaid predicted error amount
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:283-318`
**Plain English:** Picks a base dollar amount from the composite and scales it up for large income, large households, overdue renewals and repeated income changes, capped at the benefit.
**Specification:**
```
Given composite and features
  When  composite >= 0.78 base = 13200; >= 0.55 base = 7800; >= 0.35 base = 3600; otherwise 900
  And   x1.2 if MAGI income > 300000; x1.15 if household size >= 4; x1.35 if renewal is overdue; x1.2 if income changes >= 4, else x1.1 if >= 2
  Then  amount = min(base, benefit amount)
```
**Parameters:** bases 13200 / 7800 / 3600 / 900; multipliers 1.2, 1.15, 1.35, 1.2, 1.1; thresholds 0.78 / 0.55 / 0.35; income 300000. The field is named 'Cents'; whether the bases are cents is unclear.
**Edge cases handled:** Missing benefit amount means no cap (Infinity).
**Suspected defect:** The base amounts are invented step values with no stated source; the unit of the bases is ambiguous.
**Confidence:** High - What units are the base amounts in, and what data supports them?

### RULE-139: Medicaid 'confidence' value
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:320-323`
**Plain English:** Computes a 'confidence' from the composite alone.
**Specification:**
```
Given a composite
  Then  confidence = min(0.92, 0.55 + 0.37 x composite), rounded to 3 decimals
```
**Parameters:** intercept 0.55; slope 0.37; cap 0.92.
**Edge cases handled:** None.
**Suspected defect:** Not a statistical confidence: it rises with predicted risk, is 0.55 with no evidence at all, and never reflects how much data was available.
**Confidence:** High

### RULE-142: Error direction from element attribution
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/deriveErrorDirection.ts:27-52`
**Plain English:** Calls the error an overpayment, underpayment or mixed based on the five highest-probability elements.
**Specification:**
```
Given the elements
  When  the top 5 by probability with probability > 0 are examined
  Then  over only = overpayment; under only = underpayment; both = mixed; neither or no elements = unknown
```
**Parameters:** top N = 5.
**Edge cases handled:** A missing probability counts as 0 when sorting and as 1 when filtering.
**Suspected defect:** Mixed treatment of a missing probability.
**Confidence:** High

### RULE-143: Weight calibration from labeled outcomes
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/qcWeightCalibration.service.ts:143-250`
**Plain English:** Once at least 30 labeled predictions exist, blends the starting element weights with weights learned from confirmed errors.
**Specification:**
```
Given labeled predictions for a program
  When  fewer than 30 distinct labeled predictions, or none confirmed as errors
  Then  keep the starting weights
  Otherwise empirical weight(code) = mean element probability among confirmed-error rows, normalized across the program's elements
  And   blended = (nErrors x empirical + 50 x prior) / (nErrors + 50), renormalized to sum 1 and saved to the model configuration
```
**Parameters:** N_PRIOR 50; minimum labeled samples 30.
**Edge cases handled:** A failure for one program is logged and returns calibrated = false; calibration is per tenant when a tenant context exists.
**Suspected defect:** Only rows that were confirmed errors are used, so the weights learn which elements were present in errors, not which elements separate errors from non-errors; and the element probabilities are themselves fixed constants, so frequently triggered elements gain weight regardless of predictive value.
**Confidence:** High - Is calibration meant to use non-error cases as well? What does a 'confirmed_error' outcome require?

### RULE-145: Section 8 starting parameters and interaction
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/section8ErrorPrediction.service.ts:28-48`
**Plain English:** Section 8 uses starting weights, a 0.56 threshold, four base amounts and a multiplier when certain elements co-occur.
**Specification:**
```
Given Section 8 element probabilities
  When  H01 > 0.5 and H05 > 0.4 amplifier x 1.2; and when H03 > 0.5 amplifier x 1.1
  Then  amplifier is capped at 1.5
```
**Parameters:** weights H01 .30, H02 .25, H03 .20, H05 .15, H04 .10; threshold 0.56; base amounts 25000 / 15000 / 7500 / 2000.
**Edge cases handled:** None.
**Suspected defect:** The way the composite, band and amount are computed is in a shared file not yet provided.
**Confidence:** Medium - Provide the shared prediction base file so the full calculation can be extracted.

### RULE-146: SSI starting parameters and interaction
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/ssiErrorPrediction.service.ts:21-64`
**Plain English:** SSI uses its own weights, a 0.58 threshold, base amounts, a 1.25 multiplier when S01 and S02 are both high, and treats a 'mixed' direction as overpayment.
**Specification:**
```
Given SSI element probabilities
  When  S01 > 0.5 and S02 > 0.5
  Then  multiplier 1.25, otherwise 1.0
  And   if the predicted direction is mixed, report overpayment and mark directionPrior true
```
**Parameters:** weights S02 .35, S01 .28, S03 .18, S04 .14, S05 .05; threshold 0.58; amounts 12000 / 7500 / 3700 / 950.
**Edge cases handled:** None.
**Suspected defect:** Reporting 'mixed' as overpayment is an assumption stated only in the code.
**Confidence:** Medium - Why should SSI mixed-direction errors be treated as overpayments?

### RULE-147: CCDF starting parameters and interaction
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/ccdfErrorPrediction.service.ts:37-66`
**Plain English:** CCDF uses its own weights, a 0.6 threshold, base amounts and a 1.2 multiplier when C01 and C03 are both high.
**Specification:**
```
Given CCDF element probabilities
  When  C01 > 0.5 and C03 > 0.5
  Then  multiplier 1.2, otherwise 1.0
```
**Parameters:** weights C01 .30, C03 .28, C02 .24, C04 .18; threshold 0.6; amounts 10000 / 6000 / 3000 / 800.
**Edge cases handled:** None.
**Confidence:** Medium

### RULE-148: EITC starting parameters and interaction
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/eitcErrorPrediction.service.ts:43-72`
**Plain English:** EITC uses its own weights, a 0.48 threshold, large base amounts and a 1.3 multiplier when X01 and X03 are both high.
**Specification:**
```
Given EITC element probabilities
  When  X01 > 0.4 and X03 > 0.5
  Then  multiplier 1.3, otherwise 1.0
```
**Parameters:** weights X01 .40, X03 .25, X02 .20, X04 .15; threshold 0.48; amounts 45000 / 25000 / 12000 / 3500.
**Edge cases handled:** None.
**Confidence:** Medium


## Validation rules

### RULE-001: SNAP E01: Household composition verification
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2609-2616`
**Plain English:** Flags SNAP element E01 (Household composition verification) as an error risk when prog is 'snap' and features.householdSize > 0, with a risk score computed as Math.min(0.9, 0.05 * features.householdSize).
**Specification:**
```
Given a SNAP program feature map
  When  prog === 'snap' AND features.householdSize > 0
  Then  emit element E01 with probability Math.min(0.9, 0.05 * features.householdSize)
  And   description "Household composition verification", citation "7 CFR 273.2(f)", field "householdSize"
```
**Parameters:** probability = Math.min(0.9, 0.05 * features.householdSize); numbers in the condition = 0; authority cited in code: 7 CFR 273.2(f) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-002: SNAP E11: Earned income verification
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2624-2631`
**Plain English:** Flags SNAP element E11 (Earned income verification) as an error risk when prog is 'snap' and incomeChanges > 0, with a risk score computed as Math.min(0.9, 0.08 + incomeChanges * 0.02).
**Specification:**
```
Given a SNAP program feature map
  When  prog === 'snap' AND incomeChanges > 0
  Then  emit element E11 with probability Math.min(0.9, 0.08 + incomeChanges * 0.02)
  And   description "Earned income verification", citation "7 CFR 273.2(f)(1)(v)", field "incomeChangesLast60Days"
```
**Parameters:** probability = Math.min(0.9, 0.08 + incomeChanges * 0.02); numbers in the condition = 0; authority cited in code: 7 CFR 273.2(f)(1)(v) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** The description hard-codes the poverty-line percentage by state (MD 200%, PA 160%, otherwise 130%) while the limit itself comes from the policy lookup, so the text can disagree with the number actually applied. This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-003: ? 542: Expired Certification Period
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2637-2644`
**Plain English:** Flags ? element 542 (Expired Certification Period) as an error risk when prog is 'snap' and features.daysToCertExpiry is not null and features.daysToCertExpiry < 0, with a risk score computed as Math.min(0.9, 0.6 + Math.abs(features.daysToCertExpiry) / 180).
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.daysToCertExpiry !== null && features.daysToCertExpiry < 0
  Then  emit element 542 with probability Math.min(0.9, 0.6 + Math.abs(features.daysToCertExpiry) / 180)
  And   description "Expired Certification Period", citation "7 CFR 273.14", field "daysToCertExpiry"
```
**Parameters:** probability = Math.min(0.9, 0.6 + Math.abs(features.daysToCertExpiry) / 180); numbers in the condition = 0; authority cited in code: 7 CFR 273.14 (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-004: ? 214: Substantial Lottery or Gambling Winnings
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2650-2657`
**Plain English:** Flags ? element 214 (Substantial Lottery or Gambling Winnings) as an error risk when prog is 'snap' and features.hasLotteryOrGamblingIncome, with a fixed risk score of 0.75.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.hasLotteryOrGamblingIncome
  Then  emit element 214 with probability 0.75
  And   description "Substantial Lottery or Gambling Winnings", citation "7 CFR 273.11(r)", field "hasLotteryOrGamblingIncome"
```
**Parameters:** probability = 0.75; numbers in the condition = none; authority cited in code: 7 CFR 273.11(r) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-005: ? 362: Homeless Shelter Deduction
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2662-2669`
**Plain English:** Flags ? element 362 (Homeless Shelter Deduction) as an error risk when prog is 'snap' and features.isHomelessShelterWithDeduction, with a fixed risk score of 0.65.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.isHomelessShelterWithDeduction
  Then  emit element 362 with probability 0.65
  And   description "Homeless Shelter Deduction", citation "7 CFR 273.9(d)(6)(i)", field "isHomelessShelterWithDeduction"
```
**Parameters:** probability = 0.65; numbers in the condition = none; authority cited in code: 7 CFR 273.9(d)(6)(i) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-006: ? 540: Missing Reports (IR/SAR overdue)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2674-2681`
**Plain English:** Flags ? element 540 (Missing Reports (IR/SAR overdue)) as an error risk when prog is 'snap' and features.reportOverdueDays is not null and features.reportOverdueDays > 0, with a risk score computed as Math.min(0.9, 0.55 + features.reportOverdueDays / 120).
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.reportOverdueDays !== null && features.reportOverdueDays > 0
  Then  emit element 540 with probability Math.min(0.9, 0.55 + features.reportOverdueDays / 120)
  And   description "Missing Reports (IR/SAR overdue)", citation "7 CFR 273.12", field "reportOverdueDays"
```
**Parameters:** probability = Math.min(0.9, 0.55 + features.reportOverdueDays / 120); numbers in the condition = 0; authority cited in code: 7 CFR 273.12 (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-007: ? 151: Recipient Disqualification (IPV/drug felony/trafficking)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2688-2695`
**Plain English:** Flags ? element 151 (Recipient Disqualification (IPV/drug felony/trafficking)) as an error risk when prog is 'snap' and features.recipientDisqualified, with a fixed risk score of 0.82.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.recipientDisqualified
  Then  emit element 151 with probability 0.82
  And   description "Recipient Disqualification (IPV/drug felony/trafficking)", citation "7 CFR 273.11(c)", field "recipientDisqualified"
```
**Parameters:** probability = 0.82; numbers in the condition = none; authority cited in code: 7 CFR 273.11(c) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-008: ? 221: Real Property (non-principal-residence)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2700-2707`
**Plain English:** Flags ? element 221 (Real Property (non-principal-residence)) as an error risk when prog is 'snap' and features.hasUndeclaredRealProperty, with a fixed risk score of 0.68.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.hasUndeclaredRealProperty
  Then  emit element 221 with probability 0.68
  And   description "Real Property (non-principal-residence)", citation "7 CFR 273.8(c)(3)", field "hasUndeclaredRealProperty"
```
**Parameters:** probability = 0.68; numbers in the condition = none; authority cited in code: 7 CFR 273.8(c)(3) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-009: ? 520: Arithmetic Computation Error (high benefit variance)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2713-2720`
**Plain English:** Flags ? element 520 (Arithmetic Computation Error (high benefit variance)) as an error risk when prog is 'snap' and features.benefitVariancePct >= 0.25, with a risk score computed as Math.min(0.9, 0.45 + features.benefitVariancePct).
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.benefitVariancePct >= 0.25
  Then  emit element 520 with probability Math.min(0.9, 0.45 + features.benefitVariancePct)
  And   description "Arithmetic Computation Error (high benefit variance)", citation "FNS-380 Element 520", field "benefitVariancePct"
```
**Parameters:** probability = Math.min(0.9, 0.45 + features.benefitVariancePct); numbers in the condition = 0.25; authority cited in code: FNS-380 Element 520 (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-010: ? 560: Reporting System Error (APT violation jurisdiction)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2725-2732`
**Plain English:** Flags ? element 560 (Reporting System Error (APT violation jurisdiction)) as an error risk when prog is 'snap' and features.aptViolationFlag, with a fixed risk score of 0.58.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.aptViolationFlag
  Then  emit element 560 with probability 0.58
  And   description "Reporting System Error (APT violation jurisdiction)", citation "FNS-380 Element 560", field "aptViolationFlag"
```
**Parameters:** probability = 0.58; numbers in the condition = none; authority cited in code: FNS-380 Element 560 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-011: ? 311: Wages and Salaries (income change / CW wages error rate)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2743-2756`
**Plain English:** Flags ? element 311 (Wages and Salaries (income change / CW wages error rate)) as an error risk when prog is 'snap' and features.eligibilityWorkerWagesErrorRate > 0.05 or features.incomeChangesLast60Days >= 3, with a risk score computed as Math.min( 0.85, 0.42 + features.eligibilityWorkerWagesErrorRate + features.incomeChangesLast60Days * 0.04, ).
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.eligibilityWorkerWagesErrorRate > 0.05 || features.incomeChangesLast60Days >= 3
  Then  emit element 311 with probability Math.min( 0.85, 0.42 + features.eligibilityWorkerWagesErrorRate + features.incomeChangesLast60Days * 0.04, )
  And   description "Wages and Salaries (income change / CW wages error rate)", citation "7 CFR 273.9(b)(1)", field "eligibilityWorkerWagesErrorRate"
```
**Parameters:** probability = Math.min( 0.85, 0.42 + features.eligibilityWorkerWagesErrorRate + features.incomeChangesLast60Days * 0.04, ); numbers in the condition = 0.05, 3; authority cited in code: 7 CFR 273.9(b)(1) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-012: ? 312: Self-Employment Income
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2761-2768`
**Plain English:** Flags ? element 312 (Self-Employment Income) as an error risk when prog is 'snap' and features.hasSelfEmploymentIncome, with a fixed risk score of 0.55.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.hasSelfEmploymentIncome
  Then  emit element 312 with probability 0.55
  And   description "Self-Employment Income", citation "7 CFR 273.9(b)(2)", field "hasSelfEmploymentIncome"
```
**Parameters:** probability = 0.55; numbers in the condition = none; authority cited in code: 7 CFR 273.9(b)(2) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-013: ? 331: Unearned Income (SSI/SSDI/pension/child support)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2773-2780`
**Plain English:** Flags ? element 331 (Unearned Income (SSI/SSDI/pension/child support)) as an error risk when prog is 'snap' and features.hasUnearnedIncome, with a fixed risk score of 0.48.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.hasUnearnedIncome
  Then  emit element 331 with probability 0.48
  And   description "Unearned Income (SSI/SSDI/pension/child support)", citation "7 CFR 273.9(b)(3)", field "hasUnearnedIncome"
```
**Parameters:** probability = 0.48; numbers in the condition = none; authority cited in code: 7 CFR 273.9(b)(3) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-014: ? 211: Gross Income Test (income approaching 130% FPL limit)
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2786-2793`
**Plain English:** Flags ? element 211 (Gross Income Test (income approaching 130% FPL limit)) as an error risk when prog is 'snap' and features.incomeFplRatio > 0.85, with a risk score computed as Math.min(0.88, 0.5 + features.incomeFplRatio * 0.35).
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.incomeFplRatio > 0.85
  Then  emit element 211 with probability Math.min(0.88, 0.5 + features.incomeFplRatio * 0.35)
  And   description "Gross Income Test (income approaching 130% FPL limit)", citation "7 CFR 273.9(a)", field "incomeFplRatio"
```
**Parameters:** probability = Math.min(0.88, 0.5 + features.incomeFplRatio * 0.35); numbers in the condition = 0.85; authority cited in code: 7 CFR 273.9(a) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-015: ? 363: Shelter Deduction (high shelter ratio / CW shelter error rate)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2799-2812`
**Plain English:** Flags ? element 363 (Shelter Deduction (high shelter ratio / CW shelter error rate)) as an error risk when prog is 'snap' and features.eligibilityWorkerShelterErrorRate > 0.05 or features.shelterToIncomeRatio > 0.5, with a risk score computed as Math.min( 0.85, 0.38 + features.eligibilityWorkerShelterErrorRate + features.shelterToIncomeRatio * 0.15, ).
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.eligibilityWorkerShelterErrorRate > 0.05 || features.shelterToIncomeRatio > 0.5
  Then  emit element 363 with probability Math.min( 0.85, 0.38 + features.eligibilityWorkerShelterErrorRate + features.shelterToIncomeRatio * 0.15, )
  And   description "Shelter Deduction (high shelter ratio / CW shelter error rate)", citation "7 CFR 273.9(d)(6)", field "eligibilityWorkerShelterErrorRate"
```
**Parameters:** probability = Math.min( 0.85, 0.38 + features.eligibilityWorkerShelterErrorRate + features.shelterToIncomeRatio * 0.15, ); numbers in the condition = 0.05, 0.5; authority cited in code: 7 CFR 273.9(d)(6) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-016: ? 161: Identity Verification Pending
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2817-2824`
**Plain English:** Flags ? element 161 (Identity Verification Pending) as an error risk when prog is 'snap' and features.identityVerificationPending, with a fixed risk score of 0.62.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.identityVerificationPending
  Then  emit element 161 with probability 0.62
  And   description "Identity Verification Pending", citation "7 CFR 273.2(f)(1)(vii)", field "identityVerificationPending"
```
**Parameters:** probability = 0.62; numbers in the condition = none; authority cited in code: 7 CFR 273.2(f)(1)(vii) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-017: ? 130: Citizenship/Immigration Status (docs pending)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2830-2837`
**Plain English:** Flags ? element 130 (Citizenship/Immigration Status (docs pending)) as an error risk when prog is 'snap' and features.citizenshipDocsPending, with a fixed risk score of 0.65.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.citizenshipDocsPending
  Then  emit element 130 with probability 0.65
  And   description "Citizenship/Immigration Status (docs pending)", citation "7 CFR 273.4", field "citizenshipDocsPending"
```
**Parameters:** probability = 0.65; numbers in the condition = none; authority cited in code: 7 CFR 273.4 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-018: ? 111: Social Security Number not on file
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2842-2849`
**Plain English:** Flags ? element 111 (Social Security Number not on file) as an error risk when prog is 'snap' and features.ssnNotOnFile, with a fixed risk score of 0.7.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.ssnNotOnFile
  Then  emit element 111 with probability 0.7
  And   description "Social Security Number not on file", citation "7 CFR 273.6", field "ssnNotOnFile"
```
**Parameters:** probability = 0.7; numbers in the condition = none; authority cited in code: 7 CFR 273.6 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-019: ? 343: Medical Deductions (elderly/disabled household)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2855-2865`
**Plain English:** Flags ? element 343 (Medical Deductions (elderly/disabled household)) as an error risk when prog is 'snap' and features.hasElderly or features.hasDisabled, with a fixed risk score of 0.42.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.hasElderly || features.hasDisabled
  Then  emit element 343 with probability 0.42
  And   description "Medical Deductions (elderly/disabled household)", citation "7 CFR 273.9(d)(3)", field "features.hasElderly ? 'hasElderly' : 'hasDisabled"
```
**Parameters:** probability = 0.42; numbers in the condition = none; authority cited in code: 7 CFR 273.9(d)(3) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-020: ? 365: Telephone Standard / Excess Shelter Deduction
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2871-2878`
**Plain English:** Flags ? element 365 (Telephone Standard / Excess Shelter Deduction) as an error risk when prog is 'snap' and features.shelterToIncomeRatio > 0, with a risk score computed as Math.min(0.65, 0.28 + features.shelterToIncomeRatio * 0.18).
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.shelterToIncomeRatio > 0
  Then  emit element 365 with probability Math.min(0.65, 0.28 + features.shelterToIncomeRatio * 0.18)
  And   description "Telephone Standard / Excess Shelter Deduction", citation "7 CFR 273.9(d)(6)(ii)", field "shelterToIncomeRatio"
```
**Parameters:** probability = Math.min(0.65, 0.28 + features.shelterToIncomeRatio * 0.18); numbers in the condition = 0; authority cited in code: 7 CFR 273.9(d)(6)(ii) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-021: ? code: Prior FNS 310 flag: ${code}
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:2894-2901`
**Plain English:** Flags ? element code (Prior FNS 310 flag: ${code}) as an error risk when prog is 'snap' and features.priorFns310Flags?.length, with a fixed risk score of 0.4.
**Specification:**
```
Given a ? program feature map
  When  prog === 'snap' AND features.priorFns310Flags?.length
  Then  emit element code with probability 0.4
  And   description "Prior FNS 310 flag: ${code}", citation "FNS Handbook 310", field "priorFns310Flags"
```
**Parameters:** probability = 0.4; numbers in the condition = none; authority cited in code: FNS Handbook 310 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** This is the older SNAP implementation that the exported service (featureEngineeringService.extractProgramFeatures) actually uses. It was read but not executed.
**Confidence:** Medium - This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.

### RULE-022: SNAP E01: Very large household composition
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3112-3118`
**Plain English:** Flags SNAP element E01 (Very large household composition) as an error risk when householdSize > 6, with a fixed risk score of 0.72.
**Specification:**
```
Given a SNAP program feature map
  When  fm.householdSize > 6
  Then  emit element E01 with probability 0.72
  And   description "Very large household composition", citation "7 CFR 273.1", field "householdSize"
```
**Parameters:** probability = 0.72; numbers in the condition = 6; authority cited in code: 7 CFR 273.1 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-023: SNAP E01: Large household composition
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3120-3126`
**Plain English:** Flags SNAP element E01 (Large household composition) as an error risk when not (householdSize > 6) and householdSize > 4, with a fixed risk score of 0.48.
**Specification:**
```
Given a SNAP program feature map
  When  !(fm.householdSize > 6) AND fm.householdSize > 4
  Then  emit element E01 with probability 0.48
  And   description "Large household composition", citation "7 CFR 273.1", field "householdSize"
```
**Parameters:** probability = 0.48; numbers in the condition = 4, 6; authority cited in code: 7 CFR 273.1 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-024: SNAP E02: Alien member benefit eligibility
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3130-3136`
**Plain English:** Flags SNAP element E02 (Alien member benefit eligibility) as an error risk when hasAlienMembers, with a fixed risk score of 0.55.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasAlienMembers
  Then  emit element E02 with probability 0.55
  And   description "Alien member benefit eligibility", citation "7 CFR 273.4", field "hasAlienMembers"
```
**Parameters:** probability = 0.55; numbers in the condition = none; authority cited in code: 7 CFR 273.4 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-025: SNAP E14: Immigration documentation verification
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3137-3143`
**Plain English:** Flags SNAP element E14 (Immigration documentation verification) as an error risk when hasAlienMembers, with a fixed risk score of 0.45.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasAlienMembers
  Then  emit element E14 with probability 0.45
  And   description "Immigration documentation verification", citation "7 CFR 273.1", field "hasAlienMembers"
```
**Parameters:** probability = 0.45; numbers in the condition = none; authority cited in code: 7 CFR 273.1 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-026: SNAP E03: Work registration requirement
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3147-3153`
**Plain English:** Flags SNAP element E03 (Work registration requirement) as an error risk when not workRegistered, with a fixed risk score of 0.6.
**Specification:**
```
Given a SNAP program feature map
  When  !fm.workRegistered
  Then  emit element E03 with probability 0.6
  And   description "Work registration requirement", citation "7 CFR 273.7(a)", field "workRegistered"
```
**Parameters:** probability = 0.6; numbers in the condition = none; authority cited in code: 7 CFR 273.7(a) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-027: SNAP E03B: ABAWD time-limit exhausted (7 CFR 273.24)
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3158-3164`
**Plain English:** Flags SNAP element E03B (ABAWD time-limit exhausted (7 CFR 273.24)) as an error risk when hasABAWDMembers and abawdMonthsUsed >= 3, with a fixed risk score of 0.9.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasABAWDMembers AND fm.abawdMonthsUsed >= 3
  Then  emit element E03B with probability 0.9
  And   description "ABAWD time-limit exhausted (7 CFR 273.24)", citation "7 CFR 273.24", field "abawdMonthsUsed"
```
**Parameters:** probability = 0.9; numbers in the condition = 3; authority cited in code: 7 CFR 273.24 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-028: SNAP E03B: ABAWD time-limit approaching — 2 of 3 countable months used
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3166-3172`
**Plain English:** Flags SNAP element E03B (ABAWD time-limit approaching — 2 of 3 countable months used) as an error risk when hasABAWDMembers and not (abawdMonthsUsed >= 3) and abawdMonthsUsed is 2, with a fixed risk score of 0.7.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasABAWDMembers AND !(fm.abawdMonthsUsed >= 3) AND fm.abawdMonthsUsed === 2
  Then  emit element E03B with probability 0.7
  And   description "ABAWD time-limit approaching — 2 of 3 countable months used", citation "7 CFR 273.24", field "abawdMonthsUsed"
```
**Parameters:** probability = 0.7; numbers in the condition = 2, 3; authority cited in code: 7 CFR 273.24 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-029: SNAP E04: Student member eligibility
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3177-3183`
**Plain English:** Flags SNAP element E04 (Student member eligibility) as an error risk when hasStudentMembers, with a fixed risk score of 0.5.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasStudentMembers
  Then  emit element E04 with probability 0.5
  And   description "Student member eligibility", citation "7 CFR 273.5", field "hasStudentMembers"
```
**Parameters:** probability = 0.5; numbers in the condition = none; authority cited in code: 7 CFR 273.5 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-030: SNAP E05: SSN verification required
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3187-3193`
**Plain English:** Flags SNAP element E05 (SSN verification required) as an error risk when not ssnVerified, with a fixed risk score of 0.65.
**Specification:**
```
Given a SNAP program feature map
  When  !fm.ssnVerified
  Then  emit element E05 with probability 0.65
  And   description "SSN verification required", citation "7 CFR 273.6", field "ssnVerified"
```
**Parameters:** probability = 0.65; numbers in the condition = none; authority cited in code: 7 CFR 273.6 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-031: SNAP E06: Residency verification required
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3197-3203`
**Plain English:** Flags SNAP element E06 (Residency verification required) as an error risk when not residencyVerified, with a fixed risk score of 0.55.
**Specification:**
```
Given a SNAP program feature map
  When  !fm.residencyVerified
  Then  emit element E06 with probability 0.55
  And   description "Residency verification required", citation "7 CFR 273.3", field "residencyVerified"
```
**Parameters:** probability = 0.55; numbers in the condition = none; authority cited in code: 7 CFR 273.3 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-032: SNAP E07: Resources exceed program limit
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3208-3214`
**Plain English:** Flags SNAP element E07 (Resources exceed program limit) as an error risk when resourcesTotalCents > resourceLimit, with a fixed risk score of 0.85.
**Specification:**
```
Given a SNAP program feature map
  When  fm.resourcesTotalCents > resourceLimit
  Then  emit element E07 with probability 0.85
  And   description "Resources exceed program limit", citation "7 CFR 273.8", field "resourcesTotalCents"
```
**Parameters:** probability = 0.85; numbers in the condition = none; authority cited in code: 7 CFR 273.8 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** The limit is a policy value passed in by the caller; this rule does not state its source. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-033: SNAP E07: Resources approaching program limit
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3216-3222`
**Plain English:** Flags SNAP element E07 (Resources approaching program limit) as an error risk when not (resourcesTotalCents > resourceLimit) and resourcesTotalCents > resourceLimit * 0.8, with a fixed risk score of 0.7.
**Specification:**
```
Given a SNAP program feature map
  When  !(fm.resourcesTotalCents > resourceLimit) AND fm.resourcesTotalCents > resourceLimit * 0.8
  Then  emit element E07 with probability 0.7
  And   description "Resources approaching program limit", citation "7 CFR 273.8", field "resourcesTotalCents"
```
**Parameters:** probability = 0.7; numbers in the condition = 0.8; authority cited in code: 7 CFR 273.8 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** The limit is a policy value passed in by the caller; this rule does not state its source. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-034: SNAP E11: Gross income exceeds ${fplPct} FPL (${jCode || 'federal'} limit)
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3230-3236`
**Plain English:** Flags SNAP element E11 (Gross income exceeds ${fplPct} FPL (${jCode || 'federal'} limit)) as an error risk when totalGrossIncomeCents > snapGrossLimit, with a fixed risk score of 0.65.
**Specification:**
```
Given a SNAP program feature map
  When  fm.totalGrossIncomeCents > snapGrossLimit
  Then  emit element E11 with probability 0.65
  And   description "Gross income exceeds ${fplPct} FPL (${jCode || 'federal'} limit)", citation "7 CFR 273.9(a); 7 CFR 273.2(j)(2)", field "totalGrossIncomeCents"
```
**Parameters:** probability = 0.65; numbers in the condition = none; authority cited in code: 7 CFR 273.9(a); 7 CFR 273.2(j)(2) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** The description hard-codes the poverty-line percentage by state (MD 200%, PA 160%, otherwise 130%) while the limit itself comes from the policy lookup, so the text can disagree with the number actually applied. The limit is a policy value passed in by the caller; this rule does not state its source. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-035: SNAP E12: Substantial earned income
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3240-3246`
**Plain English:** Flags SNAP element E12 (Substantial earned income) as an error risk when earnedIncomeCents > 150000, with a fixed risk score of 0.55.
**Specification:**
```
Given a SNAP program feature map
  When  fm.earnedIncomeCents > 150000
  Then  emit element E12 with probability 0.55
  And   description "Substantial earned income", citation "7 CFR 273.9(b)(1)", field "earnedIncomeCents"
```
**Parameters:** probability = 0.55; numbers in the condition = 150000; authority cited in code: 7 CFR 273.9(b)(1) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Two different rules emit element E12 (substantial earned income; high income variance); both can fire for one case, so the same element can appear twice. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-036: SNAP E12: High income variance
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3250-3256`
**Plain English:** Flags SNAP element E12 (High income variance) as an error risk when incomeVariancePct >= 25, with a fixed risk score of 0.52.
**Specification:**
```
Given a SNAP program feature map
  When  fm.incomeVariancePct >= 25
  Then  emit element E12 with probability 0.52
  And   description "High income variance", citation "7 CFR 273.9(b)(1)", field "incomeVariancePct"
```
**Parameters:** probability = 0.52; numbers in the condition = 25; authority cited in code: 7 CFR 273.9(b)(1) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Two different rules emit element E12 (substantial earned income; high income variance); both can fire for one case, so the same element can appear twice. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-037: SNAP E13: Significant unearned income
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3260-3266`
**Plain English:** Flags SNAP element E13 (Significant unearned income) as an error risk when unearnedIncomeCents > 80000, with a fixed risk score of 0.62.
**Specification:**
```
Given a SNAP program feature map
  When  fm.unearnedIncomeCents > 80000
  Then  emit element E13 with probability 0.62
  And   description "Significant unearned income", citation "7 CFR 273.9(c)", field "unearnedIncomeCents"
```
**Parameters:** probability = 0.62; numbers in the condition = 80000; authority cited in code: 7 CFR 273.9(c) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-038: SNAP E18: Shelter docs present but zero cost claimed
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3270-3276`
**Plain English:** Flags SNAP element E18 (Shelter docs present but zero cost claimed) as an error risk when hasShelterDocs and shelterCostCents is 0, with a fixed risk score of 0.78.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasShelterDocs && fm.shelterCostCents === 0
  Then  emit element E18 with probability 0.78
  And   description "Shelter docs present but zero cost claimed", citation "7 CFR 273.9(d)(6)", field "shelterCostCents"
```
**Parameters:** probability = 0.78; numbers in the condition = 0; authority cited in code: 7 CFR 273.9(d)(6) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-039: SNAP E19: Shelter cost verification needed
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3280-3286`
**Plain English:** Flags SNAP element E19 (Shelter cost verification needed) as an error risk when hasShelterDocs and shelterCostCents is not null and shelterCostCents > 0, with a fixed risk score of 0.42.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasShelterDocs && fm.shelterCostCents !== null && fm.shelterCostCents > 0
  Then  emit element E19 with probability 0.42
  And   description "Shelter cost verification needed", citation "7 CFR 273.9(d)(6)(iii)", field "shelterCostCents"
```
**Parameters:** probability = 0.42; numbers in the condition = 0; authority cited in code: 7 CFR 273.9(d)(6)(iii) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-040: SNAP E20: Elderly or disabled member deductions
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3290-3296`
**Plain English:** Flags SNAP element E20 (Elderly or disabled member deductions) as an error risk when hasElderlyOrDisabled, with a fixed risk score of 0.48.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasElderlyOrDisabled
  Then  emit element E20 with probability 0.48
  And   description "Elderly or disabled member deductions", citation "7 CFR 273.9(d)(3)", field "hasElderlyOrDisabled"
```
**Parameters:** probability = 0.48; numbers in the condition = none; authority cited in code: 7 CFR 273.9(d)(3) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-041: SNAP E21: Dependent care deduction verification
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3300-3306`
**Plain English:** Flags SNAP element E21 (Dependent care deduction verification) as an error risk when hasChildren and earnedIncomeCents > 0, with a fixed risk score of 0.38.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasChildren && fm.earnedIncomeCents > 0
  Then  emit element E21 with probability 0.38
  And   description "Dependent care deduction verification", citation "7 CFR 273.9(d)(5)", field "hasChildren"
```
**Parameters:** probability = 0.38; numbers in the condition = 0; authority cited in code: 7 CFR 273.9(d)(5) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-042: SNAP E08: Vehicle resource — potential non-exempt asset
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3313-3320`
**Plain English:** Flags SNAP element E08 (Vehicle resource — potential non-exempt asset) as an error risk when hasVehicleResource, with a fixed risk score of 0.68.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasVehicleResource
  Then  emit element E08 with probability 0.68
  And   description "Vehicle resource — potential non-exempt asset", citation "7 CFR 273.8(d)(2)", field "hasVehicleResource"
```
**Parameters:** probability = 0.68; numbers in the condition = none; authority cited in code: 7 CFR 273.8(d)(2) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-043: SNAP E09: Recent resource transfer — potential disqualifying transfer
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3327-3334`
**Plain English:** Flags SNAP element E09 (Recent resource transfer — potential disqualifying transfer) as an error risk when hasRecentResourceTransfer, with a fixed risk score of 0.72.
**Specification:**
```
Given a SNAP program feature map
  When  fm.hasRecentResourceTransfer
  Then  emit element E09 with probability 0.72
  And   description "Recent resource transfer — potential disqualifying transfer", citation "7 CFR 273.8(g)", field "hasRecentResourceTransfer"
```
**Parameters:** probability = 0.72; numbers in the condition = none; authority cited in code: 7 CFR 273.8(g) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-044: SNAP E10: Categorical eligibility basis — BBCE / expanded categorical
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3344-3351`
**Plain English:** Flags SNAP element E10 (Categorical eligibility basis — BBCE / expanded categorical) as an error risk when categoricalEligibilityBasis != null and ['broad_based', 'bbce', 'expanded_categorical'].includes(categoricalEligibilityBasis), with a fixed risk score of 0.55.
**Specification:**
```
Given a SNAP program feature map
  When  fm.categoricalEligibilityBasis != null && ['broad_based', 'bbce', 'expanded_categorical'].includes(fm.categoricalEligibilityBasis)
  Then  emit element E10 with probability 0.55
  And   description "Categorical eligibility basis — BBCE / expanded categorical", citation "7 CFR 273.2(j)(2)", field "categoricalEligibilityBasis"
```
**Parameters:** probability = 0.55; numbers in the condition = none; authority cited in code: 7 CFR 273.2(j)(2) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-045: SNAP E15: Net income exceeds 100 % FPL — potential ineligibility
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3368-3375`
**Plain English:** Flags SNAP element E15 (Net income exceeds 100 % FPL — potential ineligibility) as an error risk when netIncome > netLimit, with a fixed risk score of 0.78.
**Specification:**
```
Given a SNAP program feature map
  When  netIncome > netLimit
  Then  emit element E15 with probability 0.78
  And   description "Net income exceeds 100 % FPL — potential ineligibility", citation "7 CFR 273.9(b)", field "totalGrossIncomeCents"
```
**Parameters:** probability = 0.78; numbers in the condition = none; authority cited in code: 7 CFR 273.9(b) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Net income is approximated as gross minus 20% of earned income minus the standard deduction only; shelter, medical and dependent-care deductions are omitted, which can overstate net income. The limit is a policy value passed in by the caller; this rule does not state its source. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-046: SNAP E15: Net income within 10 % of 100 % FPL limit — elevated risk
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3377-3384`
**Plain English:** Flags SNAP element E15 (Net income within 10 % of 100 % FPL limit — elevated risk) as an error risk when not (netIncome > netLimit) and netIncome >= netLimit * 0.9, with a fixed risk score of 0.52.
**Specification:**
```
Given a SNAP program feature map
  When  !(netIncome > netLimit) AND netIncome >= netLimit * 0.9
  Then  emit element E15 with probability 0.52
  And   description "Net income within 10 % of 100 % FPL limit — elevated risk", citation "7 CFR 273.9(b)", field "totalGrossIncomeCents"
```
**Parameters:** probability = 0.52; numbers in the condition = 0.9; authority cited in code: 7 CFR 273.9(b) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. 
**Suspected defect:** Net income is approximated as gross minus 20% of earned income minus the standard deduction only; shelter, medical and dependent-care deductions are omitted, which can overstate net income. The limit is a policy value passed in by the caller; this rule does not state its source. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-047: SNAP E16: Earned income deduction — 20 % verification
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3392-3399`
**Plain English:** Flags SNAP element E16 (Earned income deduction — 20 % verification) as an error risk when earnedIncomeCents > 0, with a fixed risk score of 0.45.
**Specification:**
```
Given a SNAP program feature map
  When  fm.earnedIncomeCents > 0
  Then  emit element E16 with probability 0.45
  And   description "Earned income deduction — 20 % verification", citation "7 CFR 273.9(d)(2)", field "earnedIncomeCents"
```
**Parameters:** probability = 0.45; numbers in the condition = 0; authority cited in code: 7 CFR 273.9(d)(2) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-048: SNAP E17: Standard deduction — tier verification
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3408-3415`
**Plain English:** Flags SNAP element E17 (Standard deduction — tier verification) as an error risk, with a risk score computed as e17Prob.
**Specification:**
```
Given a SNAP program feature map
  When  (no condition: runs for every case)
  Then  emit element E17 with probability e17Prob
  And   description "Standard deduction — tier verification", citation "7 CFR 273.9(d)(1)", field "householdSize"
```
**Parameters:** probability = e17Prob; numbers in the condition = none; authority cited in code: 7 CFR 273.9(d)(1) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** No input is tested.
**Suspected defect:** Always emitted, with no triggering condition. Its probability is a hand-tuned formula of a few inputs: e17Prob; it never drops out, so it contributes to every case. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-049: SNAP E22: Transitional benefit — TANF-exit eligibility verification
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3422-3429`
**Plain English:** Flags SNAP element E22 (Transitional benefit — TANF-exit eligibility verification) as an error risk when isTransitionalBenefit, with a fixed risk score of 0.65.
**Specification:**
```
Given a SNAP program feature map
  When  fm.isTransitionalBenefit
  Then  emit element E22 with probability 0.65
  And   description "Transitional benefit — TANF-exit eligibility verification", citation "7 CFR 273.26", field "isTransitionalBenefit"
```
**Parameters:** probability = 0.65; numbers in the condition = none; authority cited in code: 7 CFR 273.26 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-050: TANF T01: Large household composition
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3454-3460`
**Plain English:** Flags TANF element T01 (Large household composition) as an error risk when householdSize > 6, with a fixed risk score of 0.65.
**Specification:**
```
Given a TANF program feature map
  When  fm.householdSize > 6
  Then  emit element T01 with probability 0.65
  And   description "Large household composition", citation "45 CFR § 265.3", field "householdSize"
```
**Parameters:** probability = 0.65; numbers in the condition = 6; authority cited in code: 45 CFR § 265.3 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-051: TANF T02: Substantial earned income
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3464-3470`
**Plain English:** Flags TANF element T02 (Substantial earned income) as an error risk when earnedIncomeCents > 150000, with a fixed risk score of 0.55.
**Specification:**
```
Given a TANF program feature map
  When  fm.earnedIncomeCents > 150000
  Then  emit element T02 with probability 0.55
  And   description "Substantial earned income", citation "45 CFR § 261.2", field "earnedIncomeCents"
```
**Parameters:** probability = 0.55; numbers in the condition = 150000; authority cited in code: 45 CFR § 261.2 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-052: TANF T03: Significant unearned income
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3474-3480`
**Plain English:** Flags TANF element T03 (Significant unearned income) as an error risk when unearnedIncomeCents > 80000, with a fixed risk score of 0.58.
**Specification:**
```
Given a TANF program feature map
  When  fm.unearnedIncomeCents > 80000
  Then  emit element T03 with probability 0.58
  And   description "Significant unearned income", citation "45 CFR § 265.3", field "unearnedIncomeCents"
```
**Parameters:** probability = 0.58; numbers in the condition = 80000; authority cited in code: 45 CFR § 265.3 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-053: TANF T04: Zero work activity hours reported
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3485-3491`
**Plain English:** Flags TANF element T04 (Zero work activity hours reported) as an error risk when workActivityHoursWeekly is not null and workActivityHoursWeekly is 0, with a fixed risk score of 0.85.
**Specification:**
```
Given a TANF program feature map
  When  fm.workActivityHoursWeekly !== null AND fm.workActivityHoursWeekly === 0
  Then  emit element T04 with probability 0.85
  And   description "Zero work activity hours reported", citation "45 CFR § 261.20", field "workActivityHoursWeekly"
```
**Parameters:** probability = 0.85; numbers in the condition = 0; authority cited in code: 45 CFR § 261.20 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-054: TANF T04: Insufficient work activity hours
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3493-3499`
**Plain English:** Flags TANF element T04 (Insufficient work activity hours) as an error risk when workActivityHoursWeekly is not null and not (workActivityHoursWeekly is 0) and workActivityHoursWeekly < 20, with a fixed risk score of 0.7.
**Specification:**
```
Given a TANF program feature map
  When  fm.workActivityHoursWeekly !== null AND !(fm.workActivityHoursWeekly === 0) AND fm.workActivityHoursWeekly < 20
  Then  emit element T04 with probability 0.7
  And   description "Insufficient work activity hours", citation "45 CFR § 261.20", field "workActivityHoursWeekly"
```
**Parameters:** probability = 0.7; numbers in the condition = 0, 20; authority cited in code: 45 CFR § 261.20 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-055: TANF T04: Work activity type not documented
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3504-3510`
**Plain English:** Flags TANF element T04 (Work activity type not documented) as an error risk when workActivityType is null, with a fixed risk score of 0.72.
**Specification:**
```
Given a TANF program feature map
  When  fm.workActivityType === null
  Then  emit element T04 with probability 0.72
  And   description "Work activity type not documented", citation "45 CFR § 261.30", field "workActivityType"
```
**Parameters:** probability = 0.72; numbers in the condition = none; authority cited in code: 45 CFR § 261.30 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-056: TANF T05: Federal time limit fully exhausted
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3516-3522`
**Plain English:** Flags TANF element T05 (Federal time limit fully exhausted) as an error risk when countableMonthsUsed is not null and remaining is 0, with a fixed risk score of 0.95.
**Specification:**
```
Given a TANF program feature map
  When  fm.countableMonthsUsed !== null AND remaining === 0
  Then  emit element T05 with probability 0.95
  And   description "Federal time limit fully exhausted", citation "45 CFR § 264.1", field "countableMonthsUsed"
```
**Parameters:** probability = 0.95; numbers in the condition = 0; authority cited in code: 45 CFR § 264.1 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-057: TANF T05: Federal time limit nearly exhausted
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3524-3530`
**Plain English:** Flags TANF element T05 (Federal time limit nearly exhausted) as an error risk when countableMonthsUsed is not null and not (remaining is 0) and remaining <= 2, with a fixed risk score of 0.85.
**Specification:**
```
Given a TANF program feature map
  When  fm.countableMonthsUsed !== null AND !(remaining === 0) AND remaining <= 2
  Then  emit element T05 with probability 0.85
  And   description "Federal time limit nearly exhausted", citation "45 CFR § 264.1", field "countableMonthsUsed"
```
**Parameters:** probability = 0.85; numbers in the condition = 0, 2; authority cited in code: 45 CFR § 264.1 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-058: TANF T05: Federal time limit approaching
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3532-3538`
**Plain English:** Flags TANF element T05 (Federal time limit approaching) as an error risk when countableMonthsUsed is not null and not (remaining is 0) and not (remaining <= 2) and remaining <= 5, with a fixed risk score of 0.65.
**Specification:**
```
Given a TANF program feature map
  When  fm.countableMonthsUsed !== null AND !(remaining === 0) AND !(remaining <= 2) AND remaining <= 5
  Then  emit element T05 with probability 0.65
  And   description "Federal time limit approaching", citation "45 CFR § 264.1", field "countableMonthsUsed"
```
**Parameters:** probability = 0.65; numbers in the condition = 0, 2, 5; authority cited in code: 45 CFR § 264.1 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-059: TANF T06: Categorical eligibility basis not documented
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3543-3549`
**Plain English:** Flags TANF element T06 (Categorical eligibility basis not documented) as an error risk when not categoricalEligibilityBasis or categoricalEligibilityBasis is 'none', with a fixed risk score of 0.6.
**Specification:**
```
Given a TANF program feature map
  When  !fm.categoricalEligibilityBasis || fm.categoricalEligibilityBasis === 'none'
  Then  emit element T06 with probability 0.6
  And   description "Categorical eligibility basis not documented", citation "45 CFR § 265.3", field "categoricalEligibilityBasis"
```
**Parameters:** probability = 0.6; numbers in the condition = none; authority cited in code: 45 CFR § 265.3 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-060: TANF T07: Benefit amount exceeds state maximum
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3554-3560`
**Plain English:** Flags TANF element T07 (Benefit amount exceeds state maximum) as an error risk when stateMax is not null and benefitAmountCents > stateMax, with a fixed risk score of 0.88.
**Specification:**
```
Given a TANF program feature map
  When  stateMax !== null && fm.benefitAmountCents > stateMax
  Then  emit element T07 with probability 0.88
  And   description "Benefit amount exceeds state maximum", citation "45 CFR § 265.3", field "benefitAmountCents"
```
**Parameters:** probability = 0.88; numbers in the condition = none; authority cited in code: 45 CFR § 265.3 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-061: Medicaid M01: MAGI income exceeds ${fplPct} FPL (${mJCode || 'federal'} Medicaid limit)
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3593-3599`
**Plain English:** Flags Medicaid element M01 (MAGI income exceeds ${fplPct} FPL (${mJCode || 'federal'} Medicaid limit)) as an error risk when categoricalEligibilityBasis is 'magi' and magiIncomeCents is not null and magiIncomeCents > medicaidLimit, with a fixed risk score of 0.72.
**Specification:**
```
Given a Medicaid program feature map
  When  fm.categoricalEligibilityBasis === 'magi' && fm.magiIncomeCents !== null AND fm.magiIncomeCents > medicaidLimit
  Then  emit element M01 with probability 0.72
  And   description "MAGI income exceeds ${fplPct} FPL (${mJCode || 'federal'} Medicaid limit)", citation "42 CFR § 435.603; CMCS state plan amendments", field "magiIncomeCents"
```
**Parameters:** probability = 0.72; numbers in the condition = none; authority cited in code: 42 CFR § 435.603; CMCS state plan amendments (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** The limit is a policy value passed in by the caller; this rule does not state its source. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-062: Medicaid M01: Income variance warrants verification
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3604-3610`
**Plain English:** Flags Medicaid element M01 (Income variance warrants verification) as an error risk when incomeVariancePct > 5, with a fixed risk score of 0.45.
**Specification:**
```
Given a Medicaid program feature map
  When  fm.incomeVariancePct > 5
  Then  emit element M01 with probability 0.45
  And   description "Income variance warrants verification", citation "42 CFR § 435.603", field "incomeVariancePct"
```
**Parameters:** probability = 0.45; numbers in the condition = 5; authority cited in code: 42 CFR § 435.603 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-063: Medicaid M02: Large MAGI household composition
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3614-3620`
**Plain English:** Flags Medicaid element M02 (Large MAGI household composition) as an error risk when householdSize > 4, with a fixed risk score of 0.52.
**Specification:**
```
Given a Medicaid program feature map
  When  fm.householdSize > 4
  Then  emit element M02 with probability 0.52
  And   description "Large MAGI household composition", citation "42 CFR § 435.603(f)", field "householdSize"
```
**Parameters:** probability = 0.52; numbers in the condition = 4; authority cited in code: 42 CFR § 435.603(f) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-064: Medicaid M03: Immigration status not verified
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3624-3630`
**Plain English:** Flags Medicaid element M03 (Immigration status not verified) as an error risk when hasAlienMembers and not immigrationStatusVerified, with a fixed risk score of 0.75.
**Specification:**
```
Given a Medicaid program feature map
  When  fm.hasAlienMembers && !fm.immigrationStatusVerified
  Then  emit element M03 with probability 0.75
  And   description "Immigration status not verified", citation "42 CFR § 435.406", field "immigrationStatusVerified"
```
**Parameters:** probability = 0.75; numbers in the condition = none; authority cited in code: 42 CFR § 435.406 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-065: Medicaid M04: Residency verification basis not documented
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3634-3640`
**Plain English:** Flags Medicaid element M04 (Residency verification basis not documented) as an error risk when not categoricalEligibilityBasis or categoricalEligibilityBasis is 'none', with a fixed risk score of 0.62.
**Specification:**
```
Given a Medicaid program feature map
  When  !fm.categoricalEligibilityBasis || fm.categoricalEligibilityBasis === 'none'
  Then  emit element M04 with probability 0.62
  And   description "Residency verification basis not documented", citation "42 CFR § 435.403", field "categoricalEligibilityBasis"
```
**Parameters:** probability = 0.62; numbers in the condition = none; authority cited in code: 42 CFR § 435.403 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-066: Medicaid M05: MAGI deductions not applied
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3644-3650`
**Plain English:** Flags Medicaid element M05 (MAGI deductions not applied) as an error risk when not magiDeductionsApplied and magiIncomeCents is not null and magiIncomeCents > 50000, with a fixed risk score of 0.68.
**Specification:**
```
Given a Medicaid program feature map
  When  !fm.magiDeductionsApplied && fm.magiIncomeCents !== null && fm.magiIncomeCents > 50000
  Then  emit element M05 with probability 0.68
  And   description "MAGI deductions not applied", citation "42 CFR § 435.603(e)", field "magiDeductionsApplied"
```
**Parameters:** probability = 0.68; numbers in the condition = 50000; authority cited in code: 42 CFR § 435.603(e) (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-067: Medicaid M06: Renewal period overdue
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3655-3661`
**Plain English:** Flags Medicaid element M06 (Renewal period overdue) as an error risk when renewalDueDays is not null and renewalDueDays < 0, with a fixed risk score of 0.92.
**Specification:**
```
Given a Medicaid program feature map
  When  fm.renewalDueDays !== null AND fm.renewalDueDays < 0
  Then  emit element M06 with probability 0.92
  And   description "Renewal period overdue", citation "42 CFR § 435.916", field "renewalDueDays"
```
**Parameters:** probability = 0.92; numbers in the condition = 0; authority cited in code: 42 CFR § 435.916 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-068: Medicaid M06: Renewal due soon without ex parte attempt
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3663-3669`
**Plain English:** Flags Medicaid element M06 (Renewal due soon without ex parte attempt) as an error risk when renewalDueDays is not null and not (renewalDueDays < 0) and renewalDueDays <= 30 and not exParteAttempted, with a fixed risk score of 0.7.
**Specification:**
```
Given a Medicaid program feature map
  When  fm.renewalDueDays !== null AND !(fm.renewalDueDays < 0) AND fm.renewalDueDays <= 30 && !fm.exParteAttempted
  Then  emit element M06 with probability 0.7
  And   description "Renewal due soon without ex parte attempt", citation "42 CFR § 435.916", field "renewalDueDays"
```
**Parameters:** probability = 0.7; numbers in the condition = 0, 30; authority cited in code: 42 CFR § 435.916 (as written in code; not verified against the regulation). The probability is a fixed constant chosen by the author; it is not estimated from data.
**Edge cases handled:** Tiered: evaluated only when a higher tier above it did not fire. A missing (undefined) flag counts as false, so this rule, written as "not <flag>", fires when the data is absent. A missing number makes a greater-than comparison false, so the rule does not fire. 
**Suspected defect:** Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-069: VITA V01: Filing status verification — affects EITC, standard deduction, and brackets
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3682-3688`
**Plain English:** Flags VITA element V01 (Filing status verification — affects EITC, standard deduction, and brackets) as an error risk, with a risk score computed as Math.min(0.9, 0.08 + fm.incomeVariancePct * 0.01).
**Specification:**
```
Given a VITA program feature map
  When  (no condition: runs for every case)
  Then  emit element V01 with probability Math.min(0.9, 0.08 + fm.incomeVariancePct * 0.01)
  And   description "Filing status verification — affects EITC, standard deduction, and brackets", citation "26 USC § 32; IRS VITA/TCE Volunteer Quality Review Procedures (2024)", field "programType"
```
**Parameters:** probability = Math.min(0.9, 0.08 + fm.incomeVariancePct * 0.01); numbers in the condition = none; authority cited in code: 26 USC § 32; IRS VITA/TCE Volunteer Quality Review Procedures (2024) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** No input is tested.
**Suspected defect:** Always emitted, with no triggering condition. Its probability is a hand-tuned formula of a few inputs: Math.min(0.9, 0.08 + fm.incomeVariancePct * 0.01); it never drops out, so it contributes to every case. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-070: VITA V02: EITC eligibility verification — qualifying child, income, and investment income tests
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3690-3707`
**Plain English:** Flags VITA element V02 (EITC eligibility verification — qualifying child, income, and investment income tests) as an error risk, with a risk score computed as Math.min( 0.9, 0.06 + (eitcAmountCents > 400000 ? 0.45 : eitcAmountCents > 200000 ? 0.25 : eitcAmountCents > 0 ? 0.12 : 0), ).
**Specification:**
```
Given a VITA program feature map
  When  (no condition: runs for every case)
  Then  emit element V02 with probability Math.min( 0.9, 0.06 + (eitcAmountCents > 400000 ? 0.45 : eitcAmountCents > 200000 ? 0.25 : eitcAmountCents > 0 ? 0.12 : 0), )
  And   description "EITC eligibility verification — qualifying child, income, and investment income tests", citation "26 USC § 32; IRS Pub 596; IRS EITC Compliance Study FY2022-2023", field "eitcAmountCents"
```
**Parameters:** probability = Math.min( 0.9, 0.06 + (eitcAmountCents > 400000 ? 0.45 : eitcAmountCents > 200000 ? 0.25 : eitcAmountCents > 0 ? 0.12 : 0), ); numbers in the condition = none; authority cited in code: 26 USC § 32; IRS Pub 596; IRS EITC Compliance Study FY2022-2023 (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** No input is tested.
**Suspected defect:** Always emitted, with no triggering condition. Its probability is a hand-tuned formula of a few inputs: Math.min( 0.9, 0.06 + (eitcAmountCents > 400000 ? 0.45 : eitcAmountCents > 200000 ? 0.25 : eitcAmountCents > 0 ? 0.12 : 0), ); it never drops out, so it contributes to every case. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-071: VITA V03: Form 1040 line-item errors — arithmetic, carry-forward, credits applied to wrong line
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3709-3716`
**Plain English:** Flags VITA element V03 (Form 1040 line-item errors — arithmetic, carry-forward, credits applied to wrong line) as an error risk, with a risk score computed as Math.min(0.9, 0.07 + fm.incomeVariancePct * 0.008).
**Specification:**
```
Given a VITA program feature map
  When  (no condition: runs for every case)
  Then  emit element V03 with probability Math.min(0.9, 0.07 + fm.incomeVariancePct * 0.008)
  And   description "Form 1040 line-item errors — arithmetic, carry-forward, credits applied to wrong line", citation "IRS VITA/TCE Volunteer Quality Review Procedures (2024)", field "earnedIncomeCents"
```
**Parameters:** probability = Math.min(0.9, 0.07 + fm.incomeVariancePct * 0.008); numbers in the condition = none; authority cited in code: IRS VITA/TCE Volunteer Quality Review Procedures (2024) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** No input is tested.
**Suspected defect:** Always emitted, with no triggering condition. Its probability is a hand-tuned formula of a few inputs: Math.min(0.9, 0.07 + fm.incomeVariancePct * 0.008); it never drops out, so it contributes to every case. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-072: VITA V04: Dependent verification — qualifying child/relative tests and tie-breaker rules
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3718-3728`
**Plain English:** Flags VITA element V04 (Dependent verification — qualifying child/relative tests and tie-breaker rules) as an error risk, with a risk score computed as Math.min( 0.9, 0.05 + (dependentCount >= 3 ? 0.4 : dependentCount >= 2 ? 0.25 : dependentCount === 1 ? 0.1 : 0), ).
**Specification:**
```
Given a VITA program feature map
  When  (no condition: runs for every case)
  Then  emit element V04 with probability Math.min( 0.9, 0.05 + (dependentCount >= 3 ? 0.4 : dependentCount >= 2 ? 0.25 : dependentCount === 1 ? 0.1 : 0), )
  And   description "Dependent verification — qualifying child/relative tests and tie-breaker rules", citation "26 USC § 151-152; IRS VITA/TCE Volunteer Quality Review Procedures (2024)", field "dependentCount"
```
**Parameters:** probability = Math.min( 0.9, 0.05 + (dependentCount >= 3 ? 0.4 : dependentCount >= 2 ? 0.25 : dependentCount === 1 ? 0.1 : 0), ); numbers in the condition = none; authority cited in code: 26 USC § 151-152; IRS VITA/TCE Volunteer Quality Review Procedures (2024) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** No input is tested.
**Suspected defect:** Always emitted, with no triggering condition. Its probability is a hand-tuned formula of a few inputs: Math.min( 0.9, 0.05 + (dependentCount >= 3 ? 0.4 : dependentCount >= 2 ? 0.25 : dependentCount === 1 ? 0.1 : 0), ); it never drops out, so it contributes to every case. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-073: VITA V05: Income source verification — W-2/1099 reconciliation and unreported income
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:3730-3737`
**Plain English:** Flags VITA element V05 (Income source verification — W-2/1099 reconciliation and unreported income) as an error risk, with a risk score computed as Math.min(0.9, 0.06 + (fm.earnedIncomeCents > 500000 ? 0.35 : 0)).
**Specification:**
```
Given a VITA program feature map
  When  (no condition: runs for every case)
  Then  emit element V05 with probability Math.min(0.9, 0.06 + (fm.earnedIncomeCents > 500000 ? 0.35 : 0))
  And   description "Income source verification — W-2/1099 reconciliation and unreported income", citation "IRS SPEC VITA/TCE Program Standards; IRS VITA/TCE Volunteer Quality Review Procedures (2024)", field "earnedIncomeCents"
```
**Parameters:** probability = Math.min(0.9, 0.06 + (fm.earnedIncomeCents > 500000 ? 0.35 : 0)); numbers in the condition = none; authority cited in code: IRS SPEC VITA/TCE Program Standards; IRS VITA/TCE Volunteer Quality Review Procedures (2024) (as written in code; not verified against the regulation). The probability is a hand-tuned formula, not an estimate from data.
**Edge cases handled:** No input is tested.
**Suspected defect:** Always emitted, with no triggering condition. Its probability is a hand-tuned formula of a few inputs: Math.min(0.9, 0.06 + (fm.earnedIncomeCents > 500000 ? 0.35 : 0)); it never drops out, so it contributes to every case. Reachability unknown: this builder is exported, but in the supplied files its only caller is an unexported function (_extractProgramFeaturesQc) that nothing in those files calls. The exported service uses the older per-program extractors instead, so this rule may not be live.
**Confidence:** High - SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.

### RULE-140: Medicaid failure and no-evidence default
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:102-120`
**Plain English:** Defines the result returned when there are no features or a failure occurs.
**Specification:**
```
Given no features, or any exception during prediction (lines 247-253)
  Then  return risk band low, probability 0, confidence 0, direction unknown, cold start true
```
**Parameters:** defaults: low / 0 / 0.
**Edge cases handled:** Exceptions are logged and swallowed.
**Suspected defect:** A failed or empty prediction is reported as low risk instead of 'unknown', which can hide a case from review.
**Confidence:** Medium - Should a failed prediction be reported as unknown and routed for human review?

### RULE-141: Medicaid second-opinion check (Z3)
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/medicaidErrorPrediction.service.ts:195-200`
**Plain English:** Asks the formal solver to confirm only high-probability predictions.
**Specification:**
```
Given a composite
  When  composite >= 0.7 (configurable floor)
  Then  call the Z3 confirmation for the case and record true/false
  Otherwise record null and mark the fallback as used
```
**Parameters:** floor 0.7.
**Edge cases handled:** Below the floor, no confirmation is attempted.
**Suspected defect:** A null confirmation and a failed confirmation look the same.
**Confidence:** Medium - What exactly does the Z3 confirmation check for a prediction?

### RULE-150: Count of labeled outcomes
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/mlPipeline.service.ts:110-119`
**Plain English:** Counts prediction rows that have a recorded actual outcome.
**Specification:**
```
Given prediction history
  Then  labeled count = number of rows whose actual_outcome is not null
```
**Parameters:** none.
**Edge cases handled:** None.
**Confidence:** High


## Lifecycle rules

### RULE-129: Review-queue entry and priority
**Category:** Lifecycle
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:1018-1056`
**Plain English:** A case scoring 35 or more is added to, or updated in, the quality-control review queue with a priority tier and a deadline 30 days from now.
**Specification:**
```
Given a case with a signal score
  When  score < 35
  Then  nothing is queued
  When  score >= 35
  Then  priority = critical if >= 80, high if >= 60, otherwise medium
  And   an existing pending row is updated; otherwise a new row is inserted with statutory_deadline and fns310_deadline both set to now + 30 days and status pending
  And   a duplicate insert is ignored
```
**Parameters:** cut-offs 35 / 60 / 80; deadline offset 30 days; both deadline columns get the same value.
**Edge cases handled:** Only rows with status 'pending' are updated, so a row already moved to another status is left alone and a new pending row is not created for it (the update count is 0, so an insert is attempted and the conflict rule ignores it only if the case already has a row).
**Suspected defect:** The deadline is labeled statutory but is simply today plus 30 days at the moment the model ran; it is not tied to a sample month or any case event. Both deadline columns are identical.
**Confidence:** High - What is the real review deadline for a QC case and from what date does it run (I believe from the end of the sample month, to be confirmed against 7 CFR Part 275)? What is the FNS-310 deadline?

### RULE-130: Feature pipeline run: which cases are scored
**Category:** Lifecycle
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/featureEngineering.service.ts:1058-1118`
**Plain English:** Each run scores up to 500 recent open cases and queues the risky ones; failures on a case are counted and skipped.
**Specification:**
```
Given a lookback of N days (default 7)
  When  the pipeline runs
  Then  select cases submitted within N days whose status is not closed, newest first, at most 500
  And   for each: extract features, store a snapshot, compute the signal score, sync the review queue
  And   a failure on one case is logged, counted and does not stop the run
```
**Parameters:** default lookback 7 days; limit 500.
**Edge cases handled:** Queue-sync failures are logged as non-fatal.
**Suspected defect:** More than 500 qualifying cases in the window are never scored, with no warning; errors are swallowed per case.
**Confidence:** High

### RULE-149: Model training job lifecycle
**Category:** Lifecycle
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/mlPipeline.service.ts:54-99`
**Plain English:** A training job moves to completed (and its model version to deployed) or to failed.
**Specification:**
```
Given a training job
  When  it completes
  Then  job status completed, progress 1.0, completed_at now, metrics saved; the model version becomes deployed with deployed_at now; the model's last_trained_at is updated
  When  it fails
  Then  job status failed and the error is appended to the log
```
**Parameters:** statuses: completed, failed, deployed.
**Edge cases handled:** None.
**Suspected defect:** Completion and deployment happen as separate statements with no transaction; a failure between them can leave a completed job with an undeployed model. Deployment is automatic on completion with no approval step.
**Confidence:** High - Should a model version be deployable without a human approval and a quality check?


## Policy rules

### RULE-144: Starting element weights and thresholds by program
**Category:** Policy
**Priority:** P0
**Source:** `artifacts/jawn-quality-control/source/ml/qcWeightCalibration.service.ts:37-133`
**Plain English:** Lists each program's element codes, starting weights and starting risk threshold.
**Specification:**
```
Given a program
  Then  starting weights and threshold are: LIHEAP L01..L05 .25/.22/.20/.18/.15, 0.55; SSI S02 .35 S01 .28 S03 .18 S04 .14 S05 .05, 0.58; WIC W02 .30 W01 .26 W03 .26 W04 .18, 0.62; CCDF C01 .30 C03 .28 C02 .24 C04 .18, 0.60; Section 8 H01 .30 H02 .25 H03 .20 H05 .15 H04 .10, 0.56; SEBT B01 .45 B03 .30 B02 .25, 0.58; EITC X01 .40 X03 .25 X02 .20 X04 .15, 0.48; PHL P01 .35 P03 .28 P02 .22 P04 .15, 0.60; SNAP E01..E06 .25/.20/.18/.17/.12/.08, 0.60; TANF T01..T05 .28/.24/.20/.16/.12, 0.60; Medicaid M01..M10 as above, 0.60
```
**Parameters:** 11 programs; every weight set sums to 1.0.
**Edge cases handled:** A code missing from the weight table is given weight 1 / number of codes during calibration (and 0.05 in the Medicaid composite).
**Suspected defect:** Starting weights are labeled research priors but no derivation is given; SNAP weights cover only E01 to E06 while the SNAP builder emits many more element codes (E07 to E21, E03B, E14), whose weights are not defined here.
**Confidence:** High - What research produced these weights, and what weights should apply to the SNAP elements E07 to E21?

### RULE-151: Constants inventory (logic not yet extracted): Drift detection (PSI) and outcome starvation
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/driftDetection.service.ts:1595-2480`
**Plain English:** Lists the named constants in this file (11 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  SNAP_ERROR_MODEL_NAME = 'SnapErrorPredictionModel' [line 1595]
  OUTCOME_CHECK_DELAY_DAYS = 7 [line 1596]
  OUTCOME_CHECK_BASELINE_DAYS = 30 [line 1597]
  IMPACT_THRESHOLD = 0.05 [line 1598]
  QC_OUTCOME_CHECK_DELAY_DAYS = 7 [line 1909]
  QC_OUTCOME_CHECK_BASELINE_DAYS = 30 [line 1910]
  QC_IMPACT_THRESHOLD = 0.05 [line 1911]
  QC_PREDICTION_TYPES = [ { programCode: 'SNAP', predictionType: 'snap_error_prediction' }, { programCode: 'TANF', predictionType: 'tanf_error_prediction' }, { programCode: 'MEDICAID', [line 2282]
  PSI_THRESHOLD_MINOR = 0.1 [line 2363]
  PSI_THRESHOLD_SIGNIFICANT = 0.2 [line 2364]
  PSI_MODEL_CONFIGS = { churn_disenrollment_v1: { predictionType: 'disenrollment_risk', features: [ 'daysUntilCertExpiry', 'incomeVolatility', 'benefitVariancePct', 'householdInstabi [line 2397]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-152: Constants inventory (logic not yet extracted): Fairness analysis (z-test, four-fifths rule)
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/fairnessAnalysis.service.ts:161-1505`
**Plain English:** Lists the named constants in this file (4 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  PROGRAM_FAIRNESS_STRATA = { // ── Churn models (unchanged) ──────────────────────────────────────────────── disenrollment_risk: [ { variable: 'program_type', description: 'Benefit progra [line 161]
  PREDICTION_TYPE_TO_MODEL_NAME = { disenrollment_risk: 'churn_disenrollment_v1', recidivism_risk: 'churn_recidivism_v1', wic_error_prediction: 'wic_error_v1_fns_2024', ssi_error_prediction: 'ss [line 615]
  STATE_FIPS_BLACK_POPULATION_PCT = { '24510': 0.62, // Baltimore City — 62% Black (ACS 2023) — HIGH RISK band '24001': 0.04, // Allegany — 4% Black — HIGH RISK band '24023': 0.02, // Garrett — 2% [line 1488]
  MAJORITY_MINORITY_THRESHOLD = 0.3 [line 1505]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-153: Constants inventory (logic not yet extracted): Churn prediction (logistic)
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/churnPrediction.service.ts:95-543`
**Plain English:** Lists the named constants in this file (6 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  ZERO_BURDEN_FEATURES = { burdenScore: 0, documentsRequired: 0, contactsMade: 0, eligibilityUncertaintyScore: 0, documentInsufficiencyRate: 0, } [line 95]
  MODEL_VERSION = 'v1.0.0' [line 126]
  MIN_LABELED_OUTCOMES = 100 [line 129]
  DISENROLLMENT_COEFFS_DEFAULT = { intercept: -1.2, daysUntilCertExpiry_norm: -0.8, incomeVolatility: 0.9, priorRenewalCount_inv: 0.7, missedAppointments: 1.1, benefitVariancePct: 0.4, househol [line 148]
  RECIDIVISM_COEFFS_DEFAULT = { intercept: -0.9, incomeBelowLimit_norm: 1.4, priorApprovalHistory: 1.0, recentDenial: 0.8, timeSinceLastEnrollment_inv: 0.6, householdSize_norm: 0.4, hasChild [line 172]
  ATTRIBUTION_EPSILON = 1e-9 [line 543]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-154: Constants inventory (logic not yet extracted): Churn tracking and interventions
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/churnTracking.service.ts:36-40`
**Plain English:** Lists the named constants in this file (5 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  DEFAULT_BASELINE_CHURN_RATE = 0.21 [line 36]
  DEFAULT_ABAWD_SURGE_MULTIPLIER = 3.0 [line 37]
  DEFAULT_HIGH_RISK_THRESHOLD = 0.6 [line 38]
  DEFAULT_CRITICAL_RISK_THRESHOLD = 0.8 [line 39]
  DEFAULT_BASE_CAPACITY = 1000 [line 40]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-155: Constants inventory (logic not yet extracted): Administrative churn index
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/administrativeChurnIndex.service.ts:61-80`
**Plain English:** Lists the named constants in this file (12 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  MODEL_NAME = 'administrative_churn_index_v1' [line 61]
  MODEL_VERSION = '1.0.0' [line 62]
  PREDICTION_TYPE = 'administrative_churn_index' [line 63]
  W_HISTORICAL_CHURN = 0.3 [line 69]
  W_ADMIN_EVENT_BURDEN = 0.25 [line 70]
  W_FPL_CLIFF_PROXIMITY = 0.2 [line 71]
  W_OUTREACH_NON_RESPONSE = 0.15 [line 72]
  W_CROSS_PROGRAM_ISOLATION = 0.1 [line 73]
  FPL_CLIFF_LOWER = 100 [line 75]
  FPL_CLIFF_UPPER = 133 [line 76]
  ACI_TYPE_THRESHOLD = 0.5 [line 78]
  CONF_ADMINISTRATIVE = 0.65 [line 80]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-156: Constants inventory (logic not yet extracted): Proactive EITC profiling
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/proactiveProfiling.service.ts:40-164`
**Plain English:** Lists the named constants in this file (3 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  PROGRAMS_TO_CHECK = [ 'snap', 'medicaid', 'liheap', 'section8', 'tanf', 'wic', 'ccdf', 'eitc', ] [line 40]
  PROGRAM_LABELS = { snap: 'SNAP (Food Stamps)', medicaid: 'Medicaid', liheap: 'LIHEAP (Energy Assistance)', section8: 'Section 8 Housing', tanf: 'TANF (Cash Assistance)', wic: 'W [line 51]
  JURISDICTION_EITC_RATES_FALLBACK = { MD: 0.5, DC: 0.7, VA: 0.15, NJ: 0.4, CT: 0.23, NY: 0.3, IL: 0.2, CA: 0.23, MA: 0.3, CO: 0.25, MN: 0.37, VT: 0.32, OR: 0.09, WA: 0.1, NM: 0.25, RI: 0.16, ME: 0 [line 133]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-157: Constants inventory (logic not yet extracted): Historical QC outcome ingestion
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/historicalCaseIngestion.service.ts:151-331`
**Plain English:** Lists the named constants in this file (9 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  HEADER_ALIASES = { // Case identity case_id: 'externalCaseId', external_id: 'externalCaseId', case_number: 'externalCaseId', client_id: 'externalCaseId', application_id: 'extern [line 151]
  FPL_THRESHOLDS_2024 = { 1: 1521200, 2: 2057800, 3: 2594400, 4: 3131000, 5: 3667600, 6: 4204200, 7: 4740800, 8: 5277400, } [line 314]
  WIC_FPL_THRESHOLD = 1.85 [line 325]
  LIHEAP_FPL_THRESHOLD = 1.5 [line 326]
  SSI_FBR_INDIVIDUAL_CENTS = 94300 [line 327]
  SSI_RESOURCE_INDIVIDUAL_CENTS = 200000 [line 328]
  SSI_RESOURCE_COUPLE_CENTS = 300000 [line 329]
  CCDF_SMI_THRESHOLD = 0.85 [line 330]
  EITC_MAX_INCOME_CENTS = 6300000 [line 331]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-158: Constants inventory (logic not yet extracted): Benefit desert analytics
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/analyticsSnapshot.service.ts:148-205`
**Plain English:** Lists the named constants in this file (1 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  STATE_NAME_TO_ABBR = { alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA', [line 148]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-159: Constants inventory (logic not yet extracted): Monitored model registry
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/monitoredModels.config.ts:33-118`
**Plain English:** Lists the named constants in this file (1 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  MONITORED_MODELS = [ { modelName: 'churn_disenrollment_v1', alertThreshold: 0.82, modelCardRef: 'churn_disenrollment_v1', metricProvenance: 'prior', }, { modelName: 'churn_recidiv [line 33]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-160: Constants inventory (logic not yet extracted): VITA error prediction
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/vitaErrorPrediction.service.ts:35-61`
**Plain English:** Lists the named constants in this file (6 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  SERVICE_TAG = '[VitaErrorPrediction]' [line 35]
  MODEL_VERSION = 'vita_error_v1_irs_vita_guidelines' [line 37]
  MODEL_NAME = 'VitaErrorPredictionModel' [line 38]
  CITED_RESEARCH = 'IRS VITA/TCE Volunteer Quality Review Procedures (2024); IRS SPEC VITA/TCE Program Standards; IRS EITC Compliance Study FY2022-2023; 26 USC § 32 (EITC); IRS Pu [line 39]
  DEFAULT_VITA_RISK_THRESHOLD_HIGH = 0.65 [line 43]
  VITA_ELEMENT_WEIGHTS = { V01: 0.2, V02: 0.25, V03: 0.22, V04: 0.18, V05: 0.15, } [line 55]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

### RULE-161: Constants inventory (logic not yet extracted): Medicaid PERM element catalog
**Category:** Policy
**Priority:** P1
**Source:** `artifacts/jawn-quality-control/source/ml/medicaidPermElements.ts:47-128`
**Plain English:** Lists the named constants in this file (1 shown); the rules that use them are not yet extracted.
**Specification:**
```
Given the constants below
  When  the service runs
  Then  its behavior depends on these values (behavior not yet extracted)
  MEDICAID_PERM_ELEMENTS_SPEC = [ { code: 'M01', name: 'MAGI Income Determination', citation: '42 CFR § 435.603', displayOrder: 1, affectsOverissuance: true, affectsUnderissuance: true, }, { c [line 47]
```
**Parameters:** see specification.
**Edge cases handled:** Not yet read.
**Confidence:** Low - Read this file's logic and extract its rules; the constants alone do not show what they control.

## Rules requiring SME confirmation

- **RULE-001** (SNAP E01: Household composition verification): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-002** (SNAP E11: Earned income verification): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-003** (? 542: Expired Certification Period): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-004** (? 214: Substantial Lottery or Gambling Winnings): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-005** (? 362: Homeless Shelter Deduction): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-006** (? 540: Missing Reports (IR/SAR overdue)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-007** (? 151: Recipient Disqualification (IPV/drug felony/trafficking)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-008** (? 221: Real Property (non-principal-residence)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-009** (? 520: Arithmetic Computation Error (high benefit variance)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-010** (? 560: Reporting System Error (APT violation jurisdiction)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-011** (? 311: Wages and Salaries (income change / CW wages error rate)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-012** (? 312: Self-Employment Income): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-013** (? 331: Unearned Income (SSI/SSDI/pension/child support)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-014** (? 211: Gross Income Test (income approaching 130% FPL limit)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-015** (? 363: Shelter Deduction (high shelter ratio / CW shelter error rate)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-016** (? 161: Identity Verification Pending): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-017** (? 130: Citizenship/Immigration Status (docs pending)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-018** (? 111: Social Security Number not on file): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-019** (? 343: Medical Deductions (elderly/disabled household)): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-020** (? 365: Telephone Standard / Excess Shelter Deduction): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-021** (? code: Prior FNS 310 flag: ${code}): This function is not exported, so it was read but not executed. SME question: confirm the trigger and the score for this element.
- **RULE-022** (SNAP E01: Very large household composition): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-023** (SNAP E01: Large household composition): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-024** (SNAP E02: Alien member benefit eligibility): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-025** (SNAP E14: Immigration documentation verification): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-026** (SNAP E03: Work registration requirement): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-027** (SNAP E03B: ABAWD time-limit exhausted (7 CFR 273.24)): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-028** (SNAP E03B: ABAWD time-limit approaching — 2 of 3 countable months used): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-029** (SNAP E04: Student member eligibility): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-030** (SNAP E05: SSN verification required): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-031** (SNAP E06: Residency verification required): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-032** (SNAP E07: Resources exceed program limit): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-033** (SNAP E07: Resources approaching program limit): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-034** (SNAP E11: Gross income exceeds ${fplPct} FPL (${jCode || 'federal'} limit)): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-035** (SNAP E12: Substantial earned income): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-036** (SNAP E12: High income variance): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-037** (SNAP E13: Significant unearned income): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-038** (SNAP E18: Shelter docs present but zero cost claimed): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-039** (SNAP E19: Shelter cost verification needed): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-040** (SNAP E20: Elderly or disabled member deductions): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-041** (SNAP E21: Dependent care deduction verification): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-042** (SNAP E08: Vehicle resource — potential non-exempt asset): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-043** (SNAP E09: Recent resource transfer — potential disqualifying transfer): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-044** (SNAP E10: Categorical eligibility basis — BBCE / expanded categorical): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-045** (SNAP E15: Net income exceeds 100 % FPL — potential ineligibility): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-046** (SNAP E15: Net income within 10 % of 100 % FPL limit — elevated risk): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-047** (SNAP E16: Earned income deduction — 20 % verification): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-048** (SNAP E17: Standard deduction — tier verification): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-049** (SNAP E22: Transitional benefit — TANF-exit eligibility verification): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-050** (TANF T01: Large household composition): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-051** (TANF T02: Substantial earned income): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-052** (TANF T03: Significant unearned income): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-053** (TANF T04: Zero work activity hours reported): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-054** (TANF T04: Insufficient work activity hours): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-055** (TANF T04: Work activity type not documented): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-056** (TANF T05: Federal time limit fully exhausted): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-057** (TANF T05: Federal time limit nearly exhausted): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-058** (TANF T05: Federal time limit approaching): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-059** (TANF T06: Categorical eligibility basis not documented): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-060** (TANF T07: Benefit amount exceeds state maximum): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-061** (Medicaid M01: MAGI income exceeds ${fplPct} FPL (${mJCode || 'federal'} Medicaid): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-062** (Medicaid M01: Income variance warrants verification): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-063** (Medicaid M02: Large MAGI household composition): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-064** (Medicaid M03: Immigration status not verified): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-065** (Medicaid M04: Residency verification basis not documented): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-066** (Medicaid M05: MAGI deductions not applied): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-067** (Medicaid M06: Renewal period overdue): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-068** (Medicaid M06: Renewal due soon without ex parte attempt): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-069** (VITA V01: Filing status verification — affects EITC, standard deduction, and bra): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-070** (VITA V02: EITC eligibility verification — qualifying child, income, and investme): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-071** (VITA V03: Form 1040 line-item errors — arithmetic, carry-forward, credits applie): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-072** (VITA V04: Dependent verification — qualifying child/relative tests and tie-break): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-073** (VITA V05: Income source verification — W-2/1099 reconciliation and unreported in): SME question: is the builder path (policy-driven thresholds) used in production, or only the older extractors? Callers may be in files not yet supplied.
- **RULE-074** (SNAP error-dollar decision tree: DC): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-075** (SNAP error-dollar decision tree: MD): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-076** (SNAP error-dollar decision tree: AR): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-077** (SNAP error-dollar decision tree: DE): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-078** (SNAP error-dollar decision tree: GA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-079** (SNAP error-dollar decision tree: IL): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-080** (SNAP error-dollar decision tree: KY): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-081** (SNAP error-dollar decision tree: MA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-082** (SNAP error-dollar decision tree: MS): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-083** (SNAP error-dollar decision tree: NE): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-084** (SNAP error-dollar decision tree: NV): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-085** (SNAP error-dollar decision tree: NY): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-086** (SNAP error-dollar decision tree: OH): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-087** (SNAP error-dollar decision tree: SC): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-088** (SNAP error-dollar decision tree: TN): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-089** (SNAP error-dollar decision tree: PA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-090** (SNAP error-dollar decision tree: NM): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-091** (SNAP error-dollar decision tree: VA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-092** (SNAP error-dollar decision tree: AL): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-093** (SNAP error-dollar decision tree: AK): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-094** (SNAP error-dollar decision tree: AZ): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-095** (SNAP error-dollar decision tree: CA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-096** (SNAP error-dollar decision tree: CO): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-097** (SNAP error-dollar decision tree: CT): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-098** (SNAP error-dollar decision tree: FL): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-099** (SNAP error-dollar decision tree: GU): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-100** (SNAP error-dollar decision tree: HI): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-101** (SNAP error-dollar decision tree: ID): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-102** (SNAP error-dollar decision tree: IN): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-103** (SNAP error-dollar decision tree: IA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-104** (SNAP error-dollar decision tree: KS): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-105** (SNAP error-dollar decision tree: LA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-106** (SNAP error-dollar decision tree: ME): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-107** (SNAP error-dollar decision tree: MI): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-108** (SNAP error-dollar decision tree: MN): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-109** (SNAP error-dollar decision tree: MO): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-110** (SNAP error-dollar decision tree: MT): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-111** (SNAP error-dollar decision tree: NH): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-112** (SNAP error-dollar decision tree: NJ): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-113** (SNAP error-dollar decision tree: NC): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-114** (SNAP error-dollar decision tree: ND): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-115** (SNAP error-dollar decision tree: OK): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-116** (SNAP error-dollar decision tree: OR): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-117** (SNAP error-dollar decision tree: RI): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-118** (SNAP error-dollar decision tree: SD): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-119** (SNAP error-dollar decision tree: TX): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-120** (SNAP error-dollar decision tree: UT): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-121** (SNAP error-dollar decision tree: VT): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-122** (SNAP error-dollar decision tree: VI): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-123** (SNAP error-dollar decision tree: WA): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-124** (SNAP error-dollar decision tree: WV): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-125** (SNAP error-dollar decision tree: WI): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-126** (SNAP error-dollar decision tree: WY): Where do the leaf values and case counts come from, what units does each feature use in each state, and has the tree been validated on a holdout? (Behavior is verified; provenance is not.)
- **RULE-127** (Case risk signal score (0 to 100)): What evidence supports these weights and the 35/60/80 cut-offs used with this score?
- **RULE-129** (Review-queue entry and priority): What is the real review deadline for a QC case and from what date does it run (I believe from the end of the sample month, to be confirmed against 7 CFR Part 275)? What is the FNS-310 deadline?
- **RULE-131** (Poverty-line ratio used as a feature): Which year do these figures represent, and which governed parameter should replace them?
- **RULE-132** (Worker error rate used as a feature): Should individual worker history be a risk feature at all, and over what period?
- **RULE-136** (Medicaid composite error probability): Should the composite combine element probabilities as a weighted average, or as the chance that at least one element is wrong?
- **RULE-138** (Medicaid predicted error amount): What units are the base amounts in, and what data supports them?
- **RULE-140** (Medicaid failure and no-evidence default): Should a failed prediction be reported as unknown and routed for human review?
- **RULE-141** (Medicaid second-opinion check (Z3)): What exactly does the Z3 confirmation check for a prediction?
- **RULE-143** (Weight calibration from labeled outcomes): Is calibration meant to use non-error cases as well? What does a 'confirmed_error' outcome require?
- **RULE-144** (Starting element weights and thresholds by program): What research produced these weights, and what weights should apply to the SNAP elements E07 to E21?
- **RULE-145** (Section 8 starting parameters and interaction): Provide the shared prediction base file so the full calculation can be extracted.
- **RULE-146** (SSI starting parameters and interaction): Why should SSI mixed-direction errors be treated as overpayments?
- **RULE-147** (CCDF starting parameters and interaction): Confidence below High: Medium
- **RULE-148** (EITC starting parameters and interaction): Confidence below High: Medium
- **RULE-149** (Model training job lifecycle): Should a model version be deployable without a human approval and a quality check?
- **RULE-151** (Constants inventory (logic not yet extracted): Drift detection (PSI) and outcome): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-152** (Constants inventory (logic not yet extracted): Fairness analysis (z-test, four-f): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-153** (Constants inventory (logic not yet extracted): Churn prediction (logistic)): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-154** (Constants inventory (logic not yet extracted): Churn tracking and interventions): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-155** (Constants inventory (logic not yet extracted): Administrative churn index): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-156** (Constants inventory (logic not yet extracted): Proactive EITC profiling): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-157** (Constants inventory (logic not yet extracted): Historical QC outcome ingestion): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-158** (Constants inventory (logic not yet extracted): Benefit desert analytics): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-159** (Constants inventory (logic not yet extracted): Monitored model registry): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-160** (Constants inventory (logic not yet extracted): VITA error prediction): Read this file's logic and extract its rules; the constants alone do not show what they control.
- **RULE-161** (Constants inventory (logic not yet extracted): Medicaid PERM element catalog): Read this file's logic and extract its rules; the constants alone do not show what they control.

## Coverage and gaps

| File | Status |
| --- | --- |
| snapQcTrees.ts | Fully extracted (53 trees, 212 leaves), verified by execution |
| featureEngineering.service.ts | Partly: the four element builders (exported, possibly not live; see finding 8), risk signal score, review-queue sync, pipeline run and key derived features are extracted. Not yet: extractCaseFeatures (remaining features), the per-program extract*Features functions that the exported service actually uses (TANF 1302-1470, Medicaid 1471-1707, LIHEAP, SSI, WIC, CCDF, Section 8, SEBT, EITC, PHL), and the 21 element rules in the non-exported program function (read, not executed) |
| medicaidErrorPrediction.service.ts, deriveErrorDirection.ts, qcWeightCalibration.service.ts, mlPipeline.service.ts | Extracted and verified |
| section8 / ssi / ccdf / eitc / sebt / wic prediction services | Parameters and interaction rules extracted; the shared calculation they call (qcPredictionBase.ts) was not provided |
| driftDetection.service.ts (2,848 lines), fairnessAnalysis.service.ts (1,809), churnPrediction.service.ts (1,068), churnTracking.service.ts, administrativeChurnIndex.service.ts, proactiveProfiling.service.ts, historicalCaseIngestion.service.ts, analyticsSnapshot.service.ts, vitaErrorPrediction.service.ts, monitoredModels.config.ts | Constants inventoried only; logic not yet extracted |
| Not provided | qcPredictionBase.ts, snapQcFeatureVector.ts, fnsElementLookup.ts, qcOutcomeLabeler.service.ts, qcModelConfig.service.ts, jawnApiCaseContract.ts, qcEvaluator.ts, qcRegressionTrees.ts, routes, UI and the SQL migrations |

## Instruction-shaped content in the source

None found: a scan of the source for text addressed to automated tools (for example 'ignore previous instructions') returned no matches.
