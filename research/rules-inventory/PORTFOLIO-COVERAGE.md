# JAWN benefits and tax coverage: evidence reconciliation

**November 19, 2026 · Review of saved evidence, not a release or policy approval.**

JAWN IEE and Benefits Portal have separate Medicaid and CHIP application paths,
with code for MAGI calculation, evidence handling, renewal, and hearings. JAWN
standalone QC has Medicaid review and risk scoring and separate CHIP reporting
data; those are not proof of independent eligibility replay. VITA has
tax-year-aware calculation and distinct review and e-file workflows. This
review confirms selected source bodies and code paths, not deployment or
end-to-end behavior in sibling products.

## Evidence and boundaries

- Start with the [handoff](TASK-67-HANDOFF.md), [portable corpus index](portable-corpus-index.json),
  and [portfolio roadmap](../../analysis/jawnarch/harvest/portfolio-analytics-roadmap.json).
  The [competitive assessment](../qc-platform-competitive-analysis.md) and the
  [ML ledger](../../analysis/jawnarch/harvest/ml-capabilities.csv) remain the
  existing comparison and historical observation records. This is a bounded
  crosswalk, not another register. No sources were re-imported or activated.
- Sibling paths below are relative to the named artifact in JAWNarch at
  `a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89`, unless noted. The saved
  `generated-artifacts/source-census/repository-content/jawnarch-a68b9b4f2b2729495d70ad7beb16fdc8c4d61e89.json`
  maps exact paths to Git objects, byte digests and saved bodies. QC Platform
  application references are from `5888e1c55a158b59a0897a6af424423680c6a226`.
  These pins identify evidence, not the current upstream checkout or deployment.
- A **captured body** is inspectable text or structured logic; a **wired path**
  has a caller in the pinned source. An **installed rule** requires a product-
  and agency-scoped published or installed record, with version, status,
  jurisdiction, eligibility group and effective date. **Test source** shows
  what a fixture asserts, not that it passed; **executed** requires a result.
  Field accuracy and legal applicability need additional evidence. A code
  path scoped to one product or jurisdiction does not establish absence elsewhere.

### Program and jurisdiction labels are not legal coverage

The existing source-only projection, `generated-artifacts/rules-inventory.json`
(2026-11-14T11:09:26.786Z), contains 3,123 occurrences. The table applies the
checked-out register's `canonicalProgramOf` to `captured.records` without
changing the raw labels or projection. Counts of labels are not counts of
distinct legal regimes or approved rule editions.

| Register group | Occurrences | Distinct raw jurisdiction labels | With declared start | What the grouping does not say |
| --- | ---: | ---: | ---: | --- |
| Medicaid | 169 | 52 | 41 | Includes `us`, `dc`, `nyc` and state labels; 115 ontology predicates account for most entries. Some bodies describe CHIP or combined child coverage under a Medicaid namespace. |
| CHIP | 12 | 11 | 9 | `az, co, de, ga, ma, nc, nj, pa, tn, us, wa`; two `cross_enrollment_chip` bounds checks remain in Cross-program enrollment, not CHIP eligibility. Alabama also appears in the native CHIP parameter source outside this group. |
| TANF | 295 | 52 | 166 | Source occurrences cover different tests, sanctions, time limits, and ontology predicates; these are not interchangeable. |
| WIC | 16 | 6 | 2 | Adjunct income eligibility is distinct from the categorical test. |
| LIHEAP | 43 | 24 | 14 | Source recency checks, thresholds and ontology predicates are distinct; state median income and federal poverty level are not interchangeable. |
| Child care assistance (CCDF) | 11 | 11 | 9 | Ten `ccdf` and one `md_ccap` occurrence are grouped; 23 single-occurrence `ccdf_<jurisdiction>` labels remain unresolved. Those bodies remain in the register. |
| Earned Income Tax Credit / Child Tax Credit | 5 / 2 | 1 / 1 | 0 / 0 | Federal `us` occurrences with no declared tax year in these records; VITA's separately captured state/DC source and dated federal values are not reflected by these counts. |
| Cook County homeowner exemption | 3 | 1 | 1 | A county source, not a state income-tax worksheet or federal Form 1040 filing rule. |

The projection has `installed: null`: **unknown here**, not zero. The frozen
portable index has an older 3,122-occurrence snapshot and 23,758 native bodies,
not an additive count. Neither source establishes complete federal, state, DC,
territorial, tribal, county, municipal, waiver or historical-period coverage.
Keep unknown aliases, missing effective dates, and program variants visible.

## Substantive bodies already held

For the solver rows below, `rules-NNN.json#/rules/i` means a complete selected
record in [the recovered IEE source](../rules-mining/recovered-jawnarch/jawn-iee/).
The existing projection carries its occurrence ID, raw label, pointer and
payload; matching document bytes are in the corpus manifest under
`source-bodies/<sourceSha256>.json`. These comparisons are between selected
captured records and code or parameter bodies; they are not wholesale reviews
of those source files or endorsements of the assertions as governing law.

| Scope and captured record | Actual logic in the body | Reconciliation at the pinned revision |
| --- | --- | --- |
| AL children, `al_medicaid`, `fr_al_medicaid_children_312fpl`, `rules-001.json#/rules/4`, start 2025-10-01 | `100 × magiIncome ≤ 312 × federalPovertyLevel`; prose conflates Medicaid and ALL Kids. | IEE `source/api/db/authority/sources/axiomData/al.rules.ts:110–155` instead has `fr_al_medicaid_children_146fpl`, same cross-multiplication shape, **146** and start **2026-02-01**. IEE `source/engine/policy/parameters/chip.yaml` has a distinct AL CHIP **317%** ceiling with the same February start. `source/api/db/authority/rulesAsCodeSourceRegistry.test.ts:139–158` asserts the new Medicaid record's separation in the source registry, not the result of a case. Preserve the older body as captured; its stated historical applicability and the new Medicaid-to-CHIP boundary require primary-source and dated execution checks. |
| Federal adult MAGI, `medicaid`, `fr_fed_medicaid_magi_138`, `rules-001.json#/rules/77`, start not recorded | `100 × magiIncome ≤ 138 × federalPovertyLevel`; adult expansion income assertion, not an all-groups decision. | Exact expression in IEE `source/api/db/authority/sources/axiomData/federal-baseline.rules.ts:73–84`. The Z3 parameter-binding test expects effective coverage-group inputs to replace literals; this assertion does not prove 138% applies to a given child, pregnant person, non-expansion or non-MAGI case. |
| Federal Medicaid ex parte, `fr_fed_medicaid_ex_parte_dual_condition`, `rules-001.json#/rules/92`, start not recorded | Verified income **and** unchanged household composition imply auto-renewal approval. An implication does not encode all alternate outcomes or notices. | Expression also at `federal-baseline.rules.ts:480–497`; the staff renewal route and both individual sweep implementations need separate treatment below. |
| Federal Medicaid verification, `fr_fed_medicaid_reasonable_compat`, `rules-002.json#/rules/27`, start not recorded | Compares `incomeDiscrepancyPercent ≤ compatThresholdPercent`; threshold is an input, not a universal percentage. | Expression also at `federal-baseline.rules.ts:1157–1173`; does not prove any state's attestation, data-match, or request-for-information procedure. |
| GA CHIP, `ga_chip`, `fr_ga_chip_income_247fpl`, `rules-005.json#/rules/61`, start 2025-10-01 | `100 × monthlyGrossIncome ≤ 247 × federalPovertyLevel`, citing Georgia PeachCare authority; age is described, not asserted by this expression. | Same expression in IEE `source/engine/policy/governedRules/ga-wa-co-nj-de-ma-nc-tn-az-ga-chip.rules.ts`. `chipLimitLookup.service.ts` reads exact jurisdiction/date key `CHIP/chip_fpl_percent` from the program-parameter store, not this literal or the old table. A `chip.income_limit_fpl_pct` YAML entry is not itself proof of the matching installed row. |
| AL TANF, `fr_al_tanf_lifetime_limit`, `rules-001.json#/rules/2`, start 2025-10-01 | `tanfCountableMonths ≤ 60`; not a benefit amount or an exemption decision. | Same ID/expression in IEE `axiomData/al.rules.ts:72–84`. The IEE TANF engine and the standalone QC TANF review are distinct paths, not proof either consumes this exact rule edition. |
| Federal WIC, `fr_fed_wic_adjunct_eligibility`, `rules-004.json#/rules/96` (overlaps `rules-001.json#/rules/90`), start not recorded | SNAP, TANF, Medicaid, or a supported CHIP enrollment fact implies WIC income eligibility. The body requires state-plan support for the CHIP fact and a separate categorical determination. | Expression in IEE `source/engine/policy/governedRules/wicRules.ts:52–81`; do not duplicate the legal rule count or infer the CHIP option from the federal namespace. |
| UT LIHEAP and US CCDF, `rules-002.json#/rules/76` (start 2025-10-01) and `rules-001.json#/rules/96` (start absent) | Utah LIHEAP compares gross monthly cents with 60% of monthly SMI; federal CCDF candidate compares monthly gross income with 85% of SMI. | IEE `source/engine/policy/governedRules/liheap-ccdf-ut-liheap.rules.ts` and `federal-baseline.rules.ts:573–585`; the shared parameter binding test covers Maryland LIHEAP and exact-jurisdiction/household-size CCDF, not execution of the Utah rule. |
| US EITC, `tax_eitc`, `fr_tax_eitc_investment_income_cap`, `rules-002.json#/rules/6`, year and start not declared | Captured cap is `investmentIncome ≤ 1195000` in cents. It constrains eligibility but is not the phase-in, plateau or phaseout calculation. | IEE `federal-baseline.rules.ts:775–786` instead references the bound `federaleitcinvestmentincomelimitcents`. VITA `server/tax/authority/parameters/tax_eitc.yaml` separately declares the $11,950 TY2025 value with Rev. Proc. 2024-40 § 2.06(2), unlike the recovered record's § 3.12 locator. Neither source establishes use of that amount in another year. |
| US CTC and Cook County exemption, `rules-002.json#/rules/11` (year and start absent), `rules-001.json#/rules/25` (start 2025-10-01) | CTC tests an AGI threshold of 40,000,000 cents in that body; it is not the complete filing-status-sensitive phaseout. Cook checks homeowner **and** primary residence, not tax due or filing authority. | Expressions in IEE `federal-baseline.rules.ts:855–868` and `axiomData/chi.rules.ts:233–248`. No execution of the Cook rule in VITA was established. |

The existing workbook `body-index.json` adds evidence outside that solver
projection: `jawn-policy-rule-inventory.xlsx` entries `/0/bodyDocuments/6`
(Maryland adult MAGI) and `/0/bodyDocuments/9` (MCHP premium) resolve to
`source-bodies/b0204c062cd372646a7e4b73306d10500a84abc3824d3144ef2a1012d7566b09.json`
and `source-bodies/5d5a874711af5e127a098f6638a2f54ee8ade3a297678631b5b5f8a65cd119f6.json`.
The first asserts ages 19–64 and MAGI at or below 138% FPL; the second asserts
a premium obligation for under-19s in a 200–317% band and is raw `medicaid`.
These are reconstructed predicate fragments with no resolved effective date,
not proven state-plan authority or the same rule. The candidate and test
PolicyEngine workbooks are different record types: for example, test workbook
`/2/bodyDocuments/107` is a CHIP **federal cost-share** YAML fixture, not a
JAWN child eligibility test. These files were read as evidence, not executed.

## Workflow, verification and competitive fit

| Workflow and owner | Evidence in the pinned code | Exact test and operating limit |
| --- | --- | --- |
| Medicaid application and MAGI — Portal / IEE | Portal `source/routes/unauthenticatedRoutes.tsx` mounts `MedicaidApplication.tsx`; `POST /api/applications/medicaid` is in IEE `source/api/routes/casework/applications/snapApplications.routes.ts`. Staff `POST /api/medicaid/magi-household` parses tax household facts and calls `calculateMagi.ts`. IEE `medicaidRulesEngine.service.ts` also routes categories, waivers and referrals; `medicaidLimitLookup.service.ts` reads approved, dated, exact-jurisdiction parameters and rejects missing/ambiguous rows. | `source/engine/z3/medicaidIncomeZ3ParameterBinding.test.ts` asserts coverage-group/date and missing-parameter handling, not the full application. `calculateMagi.ts:275–298` computes `floor(133% FPL) + floor(5% FPL)` in annual cents; some callers label this “138% + 5%.” Inspect date selection, trace wording, thresholds and group routing together before claiming parity. The checked ABD assets path explicitly throws; separately verify SSI linkage, medically needy, aged/blind/disabled, pregnancy/postpartum, immigration, waivers and case-date rules before extrapolating. |
| CHIP application and routing — Portal / IEE | Portal mounts `ChipApplication.tsx`; IEE `/api/applications/chip` creates a program-specific submission with attestation and a configurable adapter. `source/engine/z3/benefitCalculation/jawnBenefitCalculationEngine.service.ts:3053–3185` has a distinct income-screening branch using an exact CHIP lookup. The code computes a federal Medicaid expansion comparison, but sets the CHIP result to the upper-threshold test after the child-count gate. | Portal `source/__tests__/ChipApplication.reviewStep.test.tsx` asserts attestations, signature and submission failure with mocked API calls. It does not prove a child enrolled. Need dated member-level handoffs (including age 18 to 19), Medicaid-first routing, separate CHIP vs expansion, continuous eligibility, premiums, statutory notice/review, and downstream acknowledgements. Do not substitute an adult expansion floor for a child Medicaid category. |
| Ex parte renewal — IEE | `source/api/routes/groups/complianceRoutes.ts` mounts `/api/ex-parte-renewal`; `exParteRenewal.routes.ts` calls the batch and per-case service and exposes notice and due-process endpoints. `cases/renewals/exParteRenewal.service.ts` handles evidence and logs a Medicaid/CHIP partition trace; that age partition is not an enrollment decision. Separate same-named files under `source/cases/renewals/` and `source/programs/medicaid/` contain individual sweep code. | The legacy lineage names a historical integration test; no run or scheduler linkage for either `runMedicaidIndividualExParteSweep` export was verified here. The `cases/renewals` batch at lines 409–438 passes `US`, age 30 and zero on decryption failure; its inner calculation routes pending verification or above-threshold MAGI to review. Verify the actual caller, data authorization, correct member facts, mixed outcomes, fallback forms/notices and persistence before treating either variant as safe automated renewal. |
| Evidence and appeals — Portal / IEE | IEE mounts `/api/evidence/upload`; `evidence.routes.ts:29–113` uses staff case access, signature validation and scanner middleware, then vision extraction; proposed income remains pending human review. IEE `/api/fair-hearing` has request, docket, decision and follow-up paths, including a Medicaid deadline branch. Portal `FairHearingRequest.tsx` links consented legal-aid referral and renders a **SNAP-only** document checklist; hearing-officer routes expose casework screens. | `source/api/routes/documents/evidenceReviewBoundary.test.ts` asserts the pending-review message even after extraction; it does not measure OCR accuracy. No Medicaid/CHIP evidence-to-determination and adverse notice-to-appeal-to-reinstatement trace was executed. Verify evidence provenance, discrepancy and unable-to-verify paths, program-specific deadlines/continuation, receipt and correction. The Medicaid branch/citation is not CHIP review authority or proof that notice text is correct. |
| Independent QC — JAWN standalone QC | `source/api/qcEvaluator.ts:2596–2625,3139–3147` dispatches Medicaid; it adds a cited renewal marker and checks community-engagement documentation when the submission flags applicability. `source/routes/crossCheck.routes.ts:48–83,125–163` classifies supplied axiom text and returns `value: null` for Medicaid; it does not solve Medicaid case eligibility. `source/routes/predict.routes.ts` dispatches Medicaid risk scoring, and `source/observations/programs/{medicaid,chip}.ts` expose separate improper-payment/PERM observations. | `tests/unit/medicaidErrorPrediction.test.ts` is scoring test source. No independent Medicaid or CHIP reconstruction, results comparison, correction and verification, official PERM/MEQC execution, or claims/provider integrity evaluation was established by these paths. The QC evaluator's `§ 2301` and older axiom `§4001` citations are not the section number in the [saved federal text](../../settings/sources/us-medicaid-work-requirement-pl-119-21-sec-71119.txt), §71119. The [Virginia source](../../settings/sources/va-medicaid-work-requirement-page-2026-10-17.txt) is dated state implementation evidence, not general CHIP, federal or other-state policy. |
| Independent QC — QC Platform checkout | The pinned revision has 962 `SNAP` and 10 `SNAP-QC` seed records. Three Virginia Medicaid example records briefly entered the development store as seeds. They are now fixtures, and a migration retires the previously seeded, unapproved versions while retaining history. The Rules workspace keeps changes as proposals until approved. This checkout adds JSON rule-bundle upload and a direct proposal path from dated, mapped captured Z3 bodies; neither path writes policy constants into server code. `server/iee/recompute.ts` and `case_for_recompute.ts` independently compare agency and SNAP-calculated results. | The 22 earlier register, coverage and SNAP replay checks do not establish Medicaid/CHIP eligibility replay. The signed-in browser test runs the saved GA CHIP predicate with synthetic facts, confirms evaluator/Z3 agreement and source hashing, then confirms the proposal is still absent from active rules. The bundle-import test uses synthetic records only. Captured federal MAGI and ex-parte bodies have no source effective start date and remain test-only. The Virginia fixture tests one dated activity predicate with a federal parameter and state-specific logic. Neither set proves complete MAGI coverage, ex-parte renewal, evidence, appeals, CHIP eligibility, independent case review, real agency installation, or all-program correctness. |
| Federal and Maryland filing; state/DC credit evidence — VITA | `server/tax/authority/programs/state/eitc/{md,dc}/state-tax-credits-*-tax-eitc.rules.ts` assert positive earned income; `jurisdiction-eitc-tables.ts` pins TY2025. The DC body itself records a conflict between codified, temporary and OTR-published rates; clarify with primary TY2025 authority before calling it validated. `server/filing/returnDocumentData.ts` maps persisted results to federal Form 1040 and Maryland Form 502; form generation is not an IRS/state acceptance record. `server/tax/neuroSymbolicHybridGateway.ts` uses deterministic tax verification, not a live model or solver by virtue of its name. | `tests/integration/taxCalculations.test.ts` includes a TY2024 married-filing-jointly engine fixture; other cases include data-shape assertions. Do not extrapolate to every tax year, filing status, state, DC, tribal/territorial or local return, or treat archived lineage findings as current without checking the pinned year-specific code. |
| Independent return review, consent and corrections — VITA | `server/filing/consent.routes.ts:661–696` authorizes a reviewer and calls `recordQualityReview`; `server/compliance/sod.ts` and the signature/filing readiness path distinguish preparer, reviewer and taxpayer. `efile.routes.ts` and `mefTransmission.service.ts` implement submission/acknowledgement and fail when transmission is not configured. `postFiling.routes.ts` handles separately scoped follow-up cases. | `tests/integration/filingLifecycle.postgres.test.ts` (saved repository capture, not a standalone body in the frozen policy manifest) drives intake, calculation, consent, signature, independent review and queue attempt across restart against a **local TLS MeF fixture**. `tests/e2e/efileFailureFlow.test.ts` is rejection-path test source. No sibling tests were run here; no IRS/state authorization, live acknowledgement, live correction or QSS-equivalent outcome measurement was checked. Keep tax-return information and any secondary-use authority separate. |

Mobile has its own applicant case-status screen and staff document surface at
`app/(applicant)/index.tsx` and `app/(staff)/documents/index.tsx` in
`jawn-benefits-mobile`, plus route/capability test source under `__tests__/`.
Those paths do not establish mobile parity with either web application,
renewal or hearing flow. For the other benefit families, IEE's
`jawnBenefitCalculationEngine.service.ts:2300–2345` dispatches program-specific
calculation and standalone QC has separate WIC, LIHEAP, CCDF, SSI, housing, EITC
and VITA evaluator branches or fixture files. This is reusable capability
evidence, not proof that those checks consume each selected rule body above.

### Current Medicaid renewal policy context

CMS's April 2026 implementation deck for Pub. L. 119-21 §71107 says six-month
renewals begin January 1, 2027 for almost all people in the Medicaid adult
group and a specified Medicaid-equivalent 1115 group, with enumerated
exceptions; it does not extend that six-month schedule to every MAGI or
non-MAGI group, or to the territories. The deck also states that MAGI renewals
still start with an ex parte check of reliable available information, followed
by a prepopulated form and at least 30 days to respond when that check cannot
finish renewal; agencies must consider all eligibility bases before finding
someone ineligible and provide advance notice and fair-hearing rights before
adverse action. CMS's November 2024 bulletin applies the ex parte renewal
requirements to separate CHIP through 42 C.F.R. §457.343. These are distinct
program/group/date rules: the Medicaid community-engagement sample above does
not encode or test them. [CMS §71107 implementation deck
(April 2026)](https://www.medicaid.gov/medicaid/downloads/elig-redet-section-71107-deck.pdf);
[CMS ex parte renewal bulletin
(November 2024)](https://www.medicaid.gov/federal-policy-guidance/downloads/cib11262024.pdf).

### Reconcile earlier renewal evidence into the QC review workflow

The existing source register remains the source of captured evidence. Run
[`reconcile_renewal_sources.py`](../../tools/dev/reconcile_renewal_sources.py)
with the restored portable corpus, saved Drive metadata pages, and the
actual renewal import bundles to regenerate the source-pointer queue. Use a
fresh `generated-artifacts/` output directory. For Minnesota's income groups,
include the bundle emitted by the app's `percentageIncomeProposals` function,
not the UI input data it converts. The queue fingerprints the inputs and
keeps exact record matches, same-key differences, and unmatched references
separate. An unmatched reference may have been implemented under a different
rule ID or representation; it is not proof of a product gap. Neither equal
file size and extension nor an exact byte match establishes legal equivalence.

| Earlier source record | Destination or remaining gap |
| --- | --- |
| [`jawn_iee` AL, `/rules/4`](../rules-mining/recovered-jawnarch/jawn-iee/rules-001.json) | The saved program code says Medicaid, but the rule names ALL Kids and checks only a 312% upper bound. Keep the source label as recorded; do not import under Medicaid. The newly sourced Alabama `chip.qc.renewal.income.children` checks the lower Medicaid boundary and upper CHIP ceiling using the dated dollar table. That is not an exact replacement for every date or eligibility group. |
| [`jawn_iee` US, `/rules/92`](../rules-mining/recovered-jawnarch/jawn-iee/rules-001.json) | Captures one ex parte approval implication, with no start date. `medicaid.qc.renewal.ex_parte` checks the recorded use of reliable data and whether renewal without contact was supported. It does not establish that a sibling sweep ran or that incomplete evidence can be treated as an approval. |
| [`jawn_iee` MN, `/rules/42`](../rules-mining/recovered-jawnarch/jawn-iee/rules-003.json) | The saved expression compares with 138% FPL. The Minnesota import uses the 133% base for the applicable groups and expects the verified countable percentage after any applicable disregard. Do not equate those two interfaces or apply the lower adult limits to children or pregnant people. |
| [`jawn_iee` NYC, `/rules/76`](../rules-mining/recovered-jawnarch/jawn-iee/rules-003.json) | Keep the New York policy basis and the NYC administering role separate. Verify the current New York standard and local assignment before encoding them. This record has not been converted into a dated NYC renewal check. |
| [`jawn_iee` GA, `/rules/61`](../rules-mining/recovered-jawnarch/jawn-iee/rules-005.json) | Reused the 247% upper-ceiling check as `chip.qc.renewal.income.peachcare_children`, corroborated by [Georgia DCH](https://dch.georgia.gov/peachcare-kids/eligibility-criteria). The import expects a verified countable percentage for the established PeachCare group; it does not itself check Medicaid eligibility, age, or other coverage. This does not establish which row the sibling runtime installed. |
| Minnesota [DHS eligibility manual](https://hcopub.dhs.state.mn.us/epm/2_2_2_1_2.htm) and [CMS-approved MN-24-0026](https://www.medicaid.gov/CHIP/Downloads/MN-24-0026.pdf) | `chip.qc.renewal.income.fcep` checks the 278% base for separate CHIP from conception to end of pregnancy, distinct from the Title XIX pregnancy group and CHIP-funded Medicaid for some infants. The state plan identifies the program and continuous-eligibility protections; the state manual supplies the ceiling. This income check alone does not establish that coverage may end. |

The captured `jawn_iee` CHIP lookup reads governed, dated program parameters
rather than falling back to the historical income table. The captured legacy
seed rejects direct writes, and its historical entries can differ from the
formerly embedded table (for example, Maryland shows 322% and 300%,
respectively). Carry forward the governed lookup pattern and use the approved
edition and income basis for each group; do not bulk-copy these tables as
interchangeable current thresholds.

The backward pass is a discovery and reconciliation step, not a policy sign-off.
Keep unresolved identities and unsupported formats visible rather than impute
missing jurisdiction, authority, or effective dates.

### Alabama renewal and review verification — November 21, 2026

**Independent correction replay.** The
[API replay](../../test/renewal_correction_replay.test.ts) submits two
separate fictional child renewal records for February 1, 2026. It proposes
and approves the rule bodies in an isolated database and reads back the
installed editions; the preceding day does not resolve the Alabama income
rules. The [signed-in browser review](../../test/renewal_review.browser.ts)
shows the original and corrected findings under the separate program labels.
The [Alabama Department of Public Health table](https://www.alabamapublichealth.gov/ALLKIDS/income.html)
publishes both income bands used here for a household of two.

| Program | Original finding vs. dated rule | What the corrected record verifies |
| --- | --- | --- |
| Medicaid | The record said income did not meet the criterion at **$2,633** and that the agency sent a renewal form, although reliable available data supported renewal without contact. The review flags the Alabama child income screen and 42 CFR § 435.916(a)(2). | The corrected income finding and renewal without contact agree with the same rules and evidence. |
| Separate CHIP (ALL Kids) | The record said income did not meet the criterion at **$5,717** and that no continuation option was offered while review of the termination was pending. The review flags the ALL Kids income screen and 42 CFR § 457.1170 (June 2, 2024 edition). | The corrected income finding and the documented offer agree with the same rules. An offer does not establish reinstatement or enrollment. |

Replaying either original after its correction reproduces the original
discrepancy. No case or imported record is created or changed; the review log
keeps the review ID and member count, not case facts. These are specific
income and procedure checks, not full determinations, live agency corrections,
or official PERM or MEQC reviews. The standalone `jawn_quality_control`
scoring and observation paths above are not counted as replay evidence.

- **QC synthetic approvals:** The two Alabama `*.qc.renewal.limit.children`
  rows in the [renewal proposal bundle](../../portal/assets/medicaid-chip-renewal-rule-proposals.json)
  were approved through the test API and read back from the isolated QC
  database. The stored values are monthly whole dollars for sizes 1–8:
  Medicaid `[1942,2633,3324,4015,4707,5398,6089,6780]` and ALL Kids
  `[4217,5717,7218,8718,10218,11719,13219,14720]`. Both editions cover
  2026-02-01 through 2026-12-31 for this check. The tests check the exact
  boundary and the next dollar, missing evidence, and non-applicable
  dates, groups and jurisdictions. These are not approvals in `jawn_iee`
  or endorsements to activate rules in a client environment.
- **Separate CHIP review:** CMS [AL-25-0033-NPP / AL-25-0033-NPPR §12.1](https://www.medicaid.gov/CHIP/Downloads/AL-25-0033-NPP-NPPR.pdf)
  lists program-specific review for ALL Kids: informal request within
  60 days of the challenged decision; written administrative request
  received within 10 days of the final informal decision; written formal
  request submitted within 10 days of the final administrative decision.
  `AL-25-0034-JIY` changes the transition to Medicaid for eligible
  incarcerated youth, and `AL-25-0035-ROR2` changes health services
  initiatives; neither replaces the ordinary §12.1 request procedure.
  The checks do not decide an exception, whether coverage continues,
  or the merits of a request. CHIP-funded Medicaid uses the Medicaid pathway.
- **`jawn_iee` sibling verification:** At the saved source revision, in a
  separate checkout with local synthetic storage, the source
  registry and publication-contract tests passed (15) and the coverage-group
  binding tests passed (4). The mounted `/api/ex-parte-renewal` route calls the
  general batch and case service. The certification docket reads individual
  statuses from `programs/medicaid/medicaidExParteIndividualSweep.service.ts`;
  the matched source has no caller of either `runMedicaidIndividualExParteSweep`
  export. This identifies the wired entry points, not a running schedule or
  an end-to-end sibling case result. The generic reference publisher rejects
  writes for `program-parameters`. On the later observed source revision
  `3bb97bcc09e0cc1014a6b912cb6f72a445073c2d`, neither individual sweep
  export had a caller in `jawn_iee`, and the same missing jurisdiction
  and generic notice citation remained in the source.
- **Sibling synthetic database readback:** Both Alabama catalogue keys were
  present in the local fixture but unrecognized by the actual lookup code.
  With the fixture rows below, the lookups returned the expected values on
  2026-02-01 and rejected a lookup in Alabama on 2026-01-31 or in Minnesota
  on 2026-02-01. All four rows had jurisdiction `AL`, `status=approved`,
  effective date `2026-02-01`, no expiration or supersession, and the
  test-only approver marker `synthetic-verification-only`. They are **not**
  installed/approved sibling records.

  | ID | Program | Exact parameter key | Monthly cents | FPL % | Lookup matched |
  | --- | --- | --- | ---: | ---: | --- |
  | 1 | MEDICAID | `medicaid.children_income_limit_fpl_pct` | — | 146 | No |
  | 2 | CHIP | `chip.income_limit_fpl_pct` | — | 317 | No |
  | 3 | MEDICAID | `medicaid_monthly_income_limit_children_1person` | 194200 | 146 | Yes |
  | 4 | CHIP | `chip_fpl_percent` | — | 317 | Yes |

- **Sibling synthetic workflow results:** Four checks passed in the isolated
  checkout: catalogue key rejection, compatible parameter readback, a mixed
  household calling the batch, and notice generation plus appeal intake
  with the mounted route's argument shape. Passing assertions reproduced
  failures; they do not establish readiness. A case with an adult, a child,
  and a member with no recorded age or verified income source returned
  `error` with `action_required` because the income comparison passed no
  jurisdiction to the federal poverty guideline resolver. It left the
  case unchanged and wrote no renewal log. The adverse notice helper used
  `7 CFR 273.13` (SNAP) for both Medicaid and CHIP and returned November 30
  for a September 1 notice. The registered hearing endpoint omits the
  tenant argument; its intake service rejected that call shape as
  `INVALID_APPEAL` before it looked up the notice or opened a hearing.
  External evidence, the eligibility facade and the language simplifier
  were not operated against real providers. This was not an authenticated
  Portal run. The actual scheduled environment, installed approved rows,
  full coverage-group decisions, and successful program-specific review
  remain unverified. No live case or cross-product connection was used.

- **Isolated sibling correction and rerun:** On the user-approved local
  branch `fix/alabama-renewal-and-appeal-verification`, the batch reads the
  case's jurisdiction, compares monthly cents against the dated guideline,
  and puts unavailable verification into `pending_review` without issuing
  an adverse notice or changing coverage. The test case with one adult, one
  child, and one unknown age produced a review log; the age split was a
  trace, not a coverage-group determination. The Medicaid notice cites
  [Ala. Admin. Code 560-X-3-.03](https://admincode.legislature.state.al.us/api/rule/560-X-3-.03),
  effective July 13, 2026: the ordinary written request must be received
  within 60 days of mailing, unless another rule, waiver, or statute
  prescribes a different window. For a September 1 synthetic notice, the
  request was recorded on October 31 (day 60); November 1 (day 61) was rejected.
  The case moved to `hearing_requested` through the repository's PostgreSQL
  authority function. A forced write failure rolled back the case status
  and transition record; a mismatched tenant or program was rejected, and
  re-submitting did not create another request. The patch does not claim a
  hearing was decided, or that the separately administered ALL Kids review
  was filed. The portal component no longer shows a SNAP deadline on
  non-SNAP determinations; only its syntax was verified, not a signed-in
  journey. Five isolated checks, seven existing focused tests, and the
  sibling TypeScript check passed. The catalogue-key mismatch and installed
  approvals were not corrected or verified by this patch.

### What this supports in a competitive comparison

- **Integrated eligibility and frontline assistance:** Portal/IEE's separate
  applications, MAGI calculation, evidence review and renewal/appeal tooling
  are concrete points of comparison with Gainwell integrated eligibility,
  Maximus Accuracy Assistant and Vimo Medicaid Express. Vendor descriptions
  establish advertised fit, not measured superiority. The saved CMS
  [vendor announcement](../sources/benefits-competitors-02-cms-medicaid-vendor-pledges.md)
  records voluntary commitments, not measured savings or deployment of the
  promised features.
- **Independent program integrity:** Compare review prioritization, traceability
  and corrective action with the advertised Maximus, Kyyba or AEGIS workflows.
  Medicaid/CHIP eligibility review and renewal, official PERM/MEQC,
  claims/provider integrity and SNAP QC are distinct. A dashboard, encounter
  intake module, or payment-error score does not establish any of the other
  workflows. Neither competitor nor internal evidence establishes comparative
  accuracy, false-flag burden, or recovery of payments.
- **Volunteer tax preparation:** The saved [TaxSlayer review documentation](../sources/verification-taxslayer-return-review.md)
  supports comparison with VITA's independent review, permissions and
  correction flow. The saved [IRS Quality Statistical Sample report](../sources/verification-irs-qss.md)
  measures the VITA/TCE program, not a causal effect of either product. A filed
  return, a software diagnostic and independent return review are separate.
- **Analytics:** Reuse the ML ledger's `ML-04` Medicaid/CHIP and EITC predictor
  rows and `ML-22` churn rows as historical leads. At the pin, standalone QC's
  Medicaid scorer requires authorized feature/benefit evidence and an approved
  jurisdiction/model configuration, with hand-set element weights supplied as
  defaults to the config service. That is advisory risk scoring, not proof of
  production calibration, trained-weight use, accuracy or eligibility. The IEE
  churn/Medicaid and tax predictor rows are separate components; no current
  label population, out-of-time result, live configuration, or cross-product
  safety or effectiveness is inferred from the 455 historical observations.

## What would close the remaining evidence gaps

1. **Applicable policy:** Resolve exact group, program, jurisdiction and date
   (or tax year), including the AL child Medicaid/CHIP split, CHIP's exact
   parameter key, Medicaid evidence and renewal exceptions, and federal/state
   tax-year source conflicts. Compare primary policy, complete rule body and
   fact/units/rounding contract before making a legal-coverage claim.
2. **Installation:** IEE `source/api/db/seeds/seedAllAxioms.ts` now exports a
   source index, explicitly not a `formal_rules` writer. The reviewed
   `rulesAsCodeReconciliation.test.ts` covers independent approval, source
   binding and publication behavior. Match each selected body or bound
   parameter to a scoped published record with version, source digest,
   effective range and runtime trace in the intended product. Query only an
   authorized isolated environment; a registry import or YAML `approved` flag
   is not installation evidence. Local sibling tests are described above;
   no connected sibling runtime, live data or secrets were used.
3. **Execution and outcomes:** Run pinned sibling fixtures with synthetic cases:
   Medicaid/CHIP intake → dated eligibility/renewal evidence → notice →
   appeal/correction; separately replay expected vs observed outcomes in the
   intended QC product without changing agency records. The pinned
   [TY2025 local filing verification](VITA-TY2025-FILING-VERIFICATION.md)
   records the executed VITA assertions, including the federal rejection
   persistence failure and the Maryland e-file gap. It provides no evidence
   of real operational outcomes or agency acceptance.
4. **Frontier:** The [research checkpoint](RESEARCH-CHECKPOINT.md) and
   [93-path queue](local-source-review-queue.json) remain open. The selected
   comparisons here do not complete body review across all artifacts,
   branches, jurisdictions or periods. Preserve the saved body and repository
   locators; local extracted bodies do not arrive with Git alone and the
   [preservation assessment](PRESERVATION.md) still governs restoration.
