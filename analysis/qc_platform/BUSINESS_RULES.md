<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# Business rules: SNAP quality control

This file is the business-rules input for `/code-modernization:modernize-brief`. It was built on 2026-10-30 from rule records already harvested, with no new harvest. It lists 177 rules: 89 with code (High or Medium) and 88 held only as rule records or source text. On 2026-11-08 duplicate rules were merged into one card each, the ended bonus rules were removed, and 10 rules were added (GRD-08, GRD-09, CON-01 to CON-06, REP-18). A merged or removed id keeps a short card that names where it went.

Sources read: `settings/rules/snap-qc-sampling.json`, `snap-qc-procedure.json`, `snap-qc-liability.json` and the `qc.*` and `snap.param.tolerance` records in `snap.json`; the code that reads them in `server/domain/` and `server/rules/`; the phase 2 batch C notes (13 QC review rules mapped, 46 requirements with no code); and the JAWN files `jawnarch/artifacts/jawn-quality-control/source/engine/fns310PolicyRules.service.ts` and `jawnarch/artifacts/jawn-iee/source/quality-control/`. The eligibility, procedure and per-jurisdiction rule files (`snap-eligibility.json`, `snap-procedure.json`, `snap-state-*.json`) hold certification rules that QC reviewers apply; they are out of this list.

Values are not repeated here. Each rule names the rule record that holds its value, and the record holds the citation, the quoted source text and its hash. A number in this file is quoted from a rule record title, the stored source text, or a test fixture named beside it.

- Priority: P0 touches money, a federal requirement, or data integrity. P1 is a deadline, report or workflow rule. P2 is internal process.
- Confidence: High means a test in `test/` proves it. Medium means code reads a cited rule record, or code exists with no test. Low means only a rule record or a source document names it, and no code applies it.
- Each Low rule needs the same SME step: confirm the record against its stored source, then name the code that must apply it.

## Summary

| Group                                 | Rules | P0  | P1  | P2  | High | Medium | Low |
| ------------------------------------- | ----- | --- | --- | --- | ---- | ------ | --- |
| Sampling                              | 19    | 12  | 7   | 0   | 14   | 0      | 5   |
| Case review and variance              | 29    | 24  | 5   | 0   | 24   | 0      | 5   |
| Error findings and tolerance          | 12    | 9   | 3   | 0   | 10   | 2      | 0   |
| Reporting to FNA                      | 18    | 12  | 6   | 0   | 6    | 0      | 12  |
| Corrective action                     | 16    | 4   | 10  | 2   | 8    | 1      | 7   |
| Liability and cost share              | 42    | 38  | 4   | 0   | 5    | 0      | 37  |
| Arbitration and federal re-review     | 15    | 10  | 5   | 0   | 8    | 0      | 7   |
| Error prediction guardrails           | 9     | 8   | 1   | 0   | 9    | 0      | 0   |
| Consent and disclosure of income data | 6     | 6   | 0   | 0   | 1    | 1      | 4   |
| Outside the requested groups          | 11    | 0   | 0   | 11  | 0    | 0      | 11  |
| Total                                 | 177   | 123 | 41  | 13  | 85   | 4      | 88  |

## P0 rules below High confidence

51 P0 rules are below High. 2 are Medium and 49 are Low.

- Error findings and tolerance: ERR-07.
- Reporting to FNA: REP-07, REP-10, REP-11, REP-16, REP-17, REP-18.
- Liability and cost share: LIA-06, LIA-07, LIA-08, LIA-09, LIA-10, LIA-16, LIA-17, LIA-18, LIA-20, LIA-21, LIA-22, LIA-24, LIA-25, LIA-26, LIA-27, LIA-28, LIA-29, LIA-30, LIA-31, LIA-32, LIA-33, LIA-34, LIA-35, LIA-36, LIA-39, LIA-40, LIA-41, LIA-42, LIA-43, LIA-44, LIA-47, LIA-48, LIA-49, LIA-50.
- Arbitration and federal re-review: ARB-10, ARB-11, ARB-12, ARB-13, ARB-14.
- Consent and disclosure of income data: CON-01, CON-02, CON-03, CON-04, CON-05.

## Rule areas with no code

- Corrective action triggers, 7 CFR 275.16(b): the payment, negative and not-complete trigger records have no code. The plan workflow exists without them.
- Liability, 7 CFR 275.23(b) to (j): the regressed rate, the completion adjustment, liability amount, good cause, appeals, reinvestment, at-risk payment and interest. All records, no code.
- Cost share: the year-of-rate elections, the FY2029 and FY2030 delays and the Alaska rule.
- Federal re-review subsample, 7 CFR 275.3(d). The bonus awards in 7 CFR 275.24 need no code: P.L. 115-334 section 4013(d) ended them after fiscal year 2017 (OTH-12 to OTH-26).
- Management evaluation, 7 CFR 275.5 to 275.9 and 275.20.
- Reporting deadlines and record retention, 7 CFR 275.4 and 275.21(b) to (c), other than the disposition deadline.
- Sampling plan rules other than the size formulas, no substitution, reselected cases, the alternative design and the undersampling notice: monthly draws, plan submission days.

## Programs in release 1 with no named QC rule source

The request names "7 programs" and then lists 10. None of the 10 has a rule record, a setting or code in qc-platform. JAWN prediction files name a regulation in comments only, and no JAWN rule record backs them:

- TANF: 45 CFR 265.3 (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/tanfErrorPrediction.service.ts:11`).
- WIC: 7 CFR Part 246; 42 U.S.C. 1786 (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/wicErrorPrediction.service.ts:23-24`).
- LIHEAP: 42 U.S.C. 8624; 45 CFR Part 96. The file says no national improper-payment rate exists (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/liheapErrorPrediction.service.ts:11-20`).
- SSI: 20 CFR Part 416 (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/ssiErrorPrediction.service.ts:21`).
- CCDF: 45 CFR Part 98 Subpart K; 42 U.S.C. 9857 (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/ccdfErrorPrediction.service.ts:20-21`).
- Section 8: 24 CFR Parts 982 and 985; 42 U.S.C. 1437f (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/section8ErrorPrediction.service.ts:22-24`).
- EITC: IRC 32, IRC 24, IRC 6695(g) (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/eitcErrorPrediction.service.ts:25-27`).
- VITA: 26 U.S.C. 32, 151-152; IRS Pub 596 (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/vitaErrorPrediction.service.ts:13-14`).
- Philadelphia city programs: Philadelphia Code 19-1301, 19-1303 (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/phlCityErrorPrediction.service.ts:23-24`).
- Summer EBT: 7 CFR Part 292; 42 U.S.C. 1762 (`jawnarch/artifacts/jawn-iee/source/quality-control/prediction/sebtErrorPrediction.service.ts:23-24`).

The 7 CFR 275 QC system covers SNAP only. Each of these programs needs its own error-review rule source named and harvested before release 1.

## Findings for the rewrite

- Duplicate records break the one-source rule. `qc.sample.active.standard` and `qc.sample.active_min` hold the same formula; so do the three other size pairs and the two caseload-growth records. Code reads the tier 2 copies; the tier 0 copies are unread.
- `qc.disposition_days`: the note says tier 1 and the tier field says 0 (`settings/rules/snap-qc-procedure.json`).
- `server/domain/deadlines.ts:24` cites the October 2021 Handbook 310; `qc.disposition_days` and `qc.arbitration_days` cite the October 2026 edition.
- `server/domain/costshare.ts:7` cites "H.R.1 section 10105"; the record cites 7 USC 2013(a)(2)(B) as added by P.L. 119-21. Use the statute cite.
- The FNS-380-1 code list notes that its OMB approval expired 2026-09-30, with renewal noticed 2026-05-18 and not yet seen approved (`settings/data/fns-380-1-codes.json:2-8`).
- Characterization tests pin behavior the code calls unverified: `test/findings.test.ts:212-219`. The two in `test/variance.test.ts` were settled by REV-05 on 2026-11-08.
- JAWN harvest, rejected: the element registry at `fns310PolicyRules.service.ts:62-195` contradicts FNS-380-1. JAWN puts shelter at element 311 and unearned income at 130; FNS-380-1 has 311 as wages and salaries and 130 as citizenship. Its flag classifier (`:233-250`) matches substrings of flag names.
- JAWN harvest, rejected: `qcPredictionBase.ts:275-290` returns an error amount of 0 and probability of 0 beside status "unavailable", which breaks rule GRD-01. `hitl/unifiedRiskEngine.service.ts:240-252` labels missing evidence "critical" risk.
- JAWN harvest, not carried: `cap/correctiveActionPlan.service.ts:1-15,158` opens a plan when a rolling 6-month internal rate reaches 6 percent. 7 CFR 275.16(b)(1) (`qc.cap.payment_error_trigger_pct`) uses the reported payment error rate. A rolling rate could be an early warning only.
- JAWN harvest, already present: missing evidence forces manual review before any adverse action (`hitl/unifiedRiskEngine.service.ts:240-252`). qc-platform covers it with GRD-01 and GRD-05.
- No source text read for this file was aimed at automated analysis.

## Sampling (7 CFR 275.10, 275.11)

### SAM-01 Minimum annual active-case sample size, standard formula

- Priority P0. Confidence High.
- Given an agency's average monthly reviewable active caseload for the fiscal year, when it sets its plan with the standard formula, then the minimum annual sample is the band value in `qc.sample.active.standard`: a fixed size, or base plus slope times (caseload minus offset), rounded up to a whole case.
- Citation: 7 CFR 275.11(b).
- Source: `server/domain/sampling.ts:49-66`; `server/domain/sample_service.ts:282-284`; `server/domain/qc_rules.ts:164-180`; record `qc.sample.active.standard` (`settings/rules/snap-qc-sampling.json:8`), `qc.sample.active_min` (`settings/rules/snap-qc-procedure.json:262`).
- Test: `test/sampling.test.ts:80`, `test/sampling.test.ts:182`.
- Note: Code reads `qc.sample.active.standard`, evidence tier 2 (read from the stored eCFR text, not signed off). The tier 0 record `qc.sample.active_min` holds the same formula and is not read by code. Keep one.

### SAM-02 Minimum annual active-case sample size, reduced formula with reliability certification

- Priority P0. Confidence High.
- Given an agency's average monthly reviewable active caseload for the fiscal year, when it sets its plan with the reduced formula, then the minimum annual sample is the band value in `qc.sample.active.reduced`: a fixed size, or base plus slope times (caseload minus offset), rounded up to a whole case.
- Citation: 7 CFR 275.11(b).
- Source: `server/domain/sampling.ts:49-66`; `server/domain/sample_service.ts:282-284`; `server/domain/qc_rules.ts:164-180`; record `qc.sample.active.reduced` (`settings/rules/snap-qc-sampling.json:48`), `qc.sample.active_min_certified` (`settings/rules/snap-qc-procedure.json:347`).
- Test: `test/sampling.test.ts:80`, `test/sampling.test.ts:182`.
- Note: Code reads `qc.sample.active.reduced`, evidence tier 2 (read from the stored eCFR text, not signed off). The tier 0 record `qc.sample.active_min_certified` holds the same formula and is not read by code. Keep one.

### SAM-03 Minimum annual negative-case sample size, standard formula

- Priority P0. Confidence High.
- Given an agency's average monthly reviewable negative caseload for the fiscal year, when it sets its plan with the standard formula, then the minimum annual sample is the band value in `qc.sample.negative.standard`: a fixed size, or base plus slope times (caseload minus offset), rounded up to a whole case.
- Citation: 7 CFR 275.11(b).
- Source: `server/domain/sampling.ts:49-66`; `server/domain/sample_service.ts:282-284`; `server/domain/qc_rules.ts:164-180`; record `qc.sample.negative.standard` (`settings/rules/snap-qc-sampling.json:88`), `qc.sample.negative_min` (`settings/rules/snap-qc-procedure.json:432`).
- Test: `test/sampling.test.ts:80`, `test/sampling.test.ts:182`.
- Note: Code reads `qc.sample.negative.standard`, evidence tier 2 (read from the stored eCFR text, not signed off). The tier 0 record `qc.sample.negative_min` holds the same formula and is not read by code. Keep one.

### SAM-04 Minimum annual negative-case sample size, reduced formula with reliability certification

- Priority P0. Confidence High.
- Given an agency's average monthly reviewable negative caseload for the fiscal year, when it sets its plan with the reduced formula, then the minimum annual sample is the band value in `qc.sample.negative.reduced`: a fixed size, or base plus slope times (caseload minus offset), rounded up to a whole case.
- Citation: 7 CFR 275.11(b).
- Source: `server/domain/sampling.ts:49-66`; `server/domain/sample_service.ts:282-284`; `server/domain/qc_rules.ts:164-180`; record `qc.sample.negative.reduced` (`settings/rules/snap-qc-sampling.json:128`), `qc.sample.negative_min_certified` (`settings/rules/snap-qc-procedure.json:517`).
- Test: `test/sampling.test.ts:80`, `test/sampling.test.ts:182`.
- Note: Code reads `qc.sample.negative.reduced`, evidence tier 2 (read from the stored eCFR text, not signed off). The tier 0 record `qc.sample.negative_min_certified` holds the same formula and is not read by code. Keep one.

### SAM-05 Sample-size band table must be complete

- Priority P0. Confidence High.
- Given a band table that does not start at 0, has a gap or overlap, or ends in a closed band, when a plan is computed, then the platform refuses the table and computes no sample size.
- Citation: 7 CFR 275.11(b).
- Source: `server/domain/sampling.ts:23-47`.
- Test: `test/sampling.test.ts:115`.

### SAM-06 Reduced formula needs the reliability statement

- Priority P0. Confidence High.
- Given an agency picks the reduced formula, when its sampling plan has no statement that the sample size will not be used to challenge error rates, then the plan is refused.
- Citation: 7 CFR 275.11(a)(2)(iii)-(iv).
- Source: `server/domain/sample_service.ts:250-255`; record `qc.sample.reduced_active_statement_required` (`settings/rules/snap-qc-sampling.json:294`).
- Test: `test/sampling.test.ts:182`.
- Note: The code holds this rule itself. It does not read the record.

### SAM-07 Caseload growth requires a larger sample

- Priority P0. Confidence High.
- Given a plan estimate and the monthly sampling frames, when the actual average caseload exceeds the estimate by more than the percent in `qc.sample.caseload_change_tolerance_pct`, then a larger sample is required and the platform shows the size at the actual caseload.
- Citation: 7 CFR 275.11(b)(3).
- Source: `server/domain/sample_service.ts:375-408`; `server/domain/qc_rules.ts:181-186`; record `qc.sample.caseload_change_tolerance_pct` (`settings/rules/snap-qc-sampling.json:168`), `qc.sample.caseload_growth_tolerance_pct` (`settings/rules/snap-qc-procedure.json:602`).
- Test: `test/sampling.test.ts:182`.
- Note: Two records hold this rule. Code reads the tier 2 copy (`caseload_change_tolerance_pct`); the tier 0 copy (`caseload_growth_tolerance_pct`) is unread. Keep one.

### SAM-08 Only listed sample records are received, each once

- Priority P0. Confidence High.
- Given the agency setting `sampling.requireSampleList` is on, when a case arrives for a month, then it is refused if the month has no list, if the record is not on the list, or if the record was already received.
- Citation: 7 CFR 275.11(c).
- Source: `server/domain/cases.ts:810-855`; `server/domain/sample_service.ts:133-199`.
- Test: `test/sampling.test.ts:287`, `test/sampling.test.ts:374`.

### SAM-09 Monthly sample target

- Priority P1. Confidence High.
- Given a required annual sample, when the plan is shown, then the monthly target is the annual figure divided by 12, rounded up.
- Citation: 7 CFR 275.11(c).
- Source: `server/domain/sample_service.ts:312`, `server/domain/sample_service.ts:419`.
- Test: `test/sampling.test.ts:201`.
- Note: SME: the regulation requires monthly draws (`qc.sample.draws_per_year`). Does it require an even split?

### SAM-10 Federal fiscal year of a sample month

- Priority P1. Confidence High.
- Given sample month 2026-10, when its fiscal year is needed, then it is FY2027; months run October to September.
- Citation: 31 U.S.C. 1102.
- Source: `server/domain/sampling.ts:162-174`.
- Test: `test/sampling.test.ts:163`.

### SAM-11 Months in the annual review period in which a sample is drawn, separately for active and negative cases

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.sample.draws_per_year`. Source text: "Each month each State agency shall select for review approximately one-twelfth of its required sample, unless FNS has approved other numbers of cases specified in the ..."
- Citation: 7 CFR 275.11(c).
- Source: record `qc.sample.draws_per_year` (`settings/rules/snap-qc-sampling.json:189`).
- Test: none.

### SAM-12 Whether a selected household may be replaced by another

- Priority P0. Confidence High (raised 2026-11-08).
- Given a review number already on the sample list, when a list is loaded that puts another month, type or case number behind it, then the whole file is refused (409 `conflict`) with a message that cites 7 CFR 275.11(c)(1), and nothing in the file is loaded. The database refuses any UPDATE of a drawn row's month, type, case number or identifiers, and any DELETE. The load reads `qc.sample.substitution_allowed` for the sample month and stops with what to fix if the record ever says true.
- Citation: 7 CFR 275.11(c)(1).
- Source: `server/domain/sample_service.ts:174-202`; `server/domain/qc_rules.ts:296-352`; `server/db/schema.sql` (`sample_list_guard`); route `POST /api/sample/list`; record `qc.sample.substitution_allowed` (`settings/rules/snap-qc-sampling.json:210`).
- Test: `test/sampling.test.ts:594` "no substitution (7 CFR 275.11(c)(1)): a reload that puts another case behind a review number gets 409 with the cite, and nothing in the file is loaded"; `test/sampling.test.ts:652` "no substitution (7 CFR 275.11(c)(1)): the database refuses an UPDATE or DELETE of a sample list row"; `test/sampling.test.ts:874` "sampling rule records: a record that allows substitution or skips a reselected case is refused with what to fix; an alternative design record that needs no approval is read as such".
- Note: SME: confirmed by Graham O'Neill 2026-11-08.

### SAM-13 Whether a household selected more than once is reviewed each time

- Priority P0. Confidence High (raised 2026-11-08).
- Given one case number on the sample list under two review numbers (two months, or two separate negative actions in one month), when the eligibility-system adapter sends each record to intake, then each review number becomes its own review, linked to its own list row. Nothing joins or skips a review by case number: the list key and the case key are both the review number. Intake reads `qc.sample.reselected_case_reviewed_each_time` for the sample month, names it in the audit entry, and stops with what to fix if the record ever says false.
- Citation: 7 CFR 275.11(c)(1).
- Source: `server/domain/cases.ts:639-641`; `server/domain/qc_rules.ts:305-352`; routes `POST /api/sample/list` and `POST /api/intake`; record `qc.sample.reselected_case_reviewed_each_time` (`settings/rules/snap-qc-sampling.json:231`); Kansas plan record `snap.state.ks.sample.reselected_case_reviewed_each_time` (floor: the federal record).
- Test: `test/sampling.test.ts:679` "reselected case (7 CFR 275.11(c)(1)): one case number drawn in two months, and twice in one month for negative actions, becomes one review per review number"; `test/sampling.test.ts:874` "sampling rule records: a record that allows substitution or skips a reselected case is refused with what to fix; an alternative design record that needs no approval is read as such".
- Note: SME: confirmed by Graham O'Neill 2026-11-08.

### SAM-14 Whether excessive undersampling must be corrected within the annual review period

- Priority P0. Confidence High (raised 2026-11-08).
- Given a plan for a fiscal year and case type, when the plan is read, then `drawnToDate` is the sample list rows loaded for that year and type, and `undersampledBy` is the plan's share for October through the latest month with a list (`required_annual` × months ÷ 12), rounded up to whole cases, less `drawnToDate`, never below 0. While `qc.sample.undersampling_correction_required` is true and `undersampledBy` is more than `sampling.undersampleLimitPct` percent of that share, `undersampleNotice` says how many cases to draw at random from the whole frame before the fiscal year ends and cites 7 CFR 275.11(c)(2); otherwise it is null. The plan screen on the payment error rate page shows the notice as a warning.
- Citation: 7 CFR 275.11(c)(2).
- Source: `server/domain/sample_service.ts:369-374` and `:437-471`; `server/domain/qc_rules.ts:313-325`; `server/config.ts` (`sampling.undersampleLimitPct`); route `GET /api/sample/plan` (`sample.planRead`); `portal/pages/payment_rate.tsx` (Sample plan panel); record `qc.sample.undersampling_correction_required` (`settings/rules/snap-qc-sampling.json:252`).
- Test: `test/sampling.test.ts:954` "undersampling (7 CFR 275.11(c)(2)): the plan read gives the cases drawn so far and the shortfall against the plan; past the 5 percent default it says how many cases to add before the fiscal year ends"; `test/sampling.test.ts:985` "undersampling (7 CFR 275.11(c)(2)): the agency setting sampling.undersampleLimitPct moves the line, a value outside 0 to 50 is refused, and a record that says false sends no notice".
- Note: SME: confirmed by Graham O'Neill 2026-11-08; the 5% limit is an agency setting (sampling.undersampleLimitPct), because 7 CFR 275 and Handbook 310 publish no limit.

### SAM-15 Whether correcting excessive oversampling is at the State agency option

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.sample.oversampling_correction_optional`. Source text: "Excessive oversampling may be corrected at the State agency's option."
- Citation: 7 CFR 275.11(c)(2).
- Source: record `qc.sample.oversampling_correction_optional` (`settings/rules/snap-qc-sampling.json:273`).
- Test: none.

### SAM-16 Whether an alternative sample design needs FNA approval

- Priority P0. Confidence High (raised 2026-11-08).
- Given a plan with formula `alternative`, when it is saved, then it is refused (422) with a message naming 7 CFR 275.11(b)(4) unless it carries `fnaApprovalRef` (1 to 200 characters) while `qc.sample.alternative_design_requires_fns_approval` is true, and the annual sample size FNA approved (`requiredAnnual`). 275.11(b)(4) gives no formula, so the approved size is stored as `required_annual` and the plan names the approval record as its rule. The plan read returns `fnaApprovalRef`; growth over the 275.11(b)(3) allowance is flagged, with no resized sample, since only FNA sets an alternative design's size.
- Citation: 7 CFR 275.11(b)(4).
- Source: `server/domain/sample_service.ts:231-316`; `server/domain/qc_rules.ts:283-294`; `server/routes/sample.ts` (`sample.planSet`, `sample.planRead`); `sample_plans.fna_approval_ref` in `server/db/schema.sql`; record `qc.sample.alternative_design_requires_fns_approval` (`settings/rules/snap-qc-sampling.json:315`).
- Test: `test/sampling.test.ts:786` "alternative design (7 CFR 275.11(b)(4)): refused without the FNA approval reference or the approved size; saved and read back with both"; `test/sampling.test.ts:874` "sampling rule records: a record that allows substitution or skips a reselected case is refused with what to fix; an alternative design record that needs no approval is read as such".
- Note: SME: confirmed by Graham O'Neill 2026-11-08.

### SAM-17 Days before implementation by which an initial sampling plan or a major change is submitted to FNA

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.sample.plan_initial_or_major_change_days`. Source text: "Initial submissions of and major changes to sampling plans and changes in sampling plans resulting from general changes in procedure shall be submitted to FNS for ..."
- Citation: 7 CFR 272.2(e)(4).
- Source: record `qc.sample.plan_initial_or_major_change_days` (`settings/rules/snap-qc-sampling.json:336`).
- Test: none.

### SAM-18 Days before implementation by which a minor change to an approved sampling plan is submitted to FNA

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.sample.plan_minor_change_days`. Source text: "Minor changes to approved sampling plans shall be submitted at least 30 days prior to implementation."
- Citation: 7 CFR 272.2(e)(4).
- Source: record `qc.sample.plan_minor_change_days` (`settings/rules/snap-qc-sampling.json:357`).
- Test: none.

### SAM-19 Whether each State submits plan changes, or a no-change statement, before each annual review period

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.sample.plan_annual_submission_required`. Source text: "prior to each annual review period each State agency shall submit any changes in their sampling plan for FNS approval or submit a statement that there are no such ..."
- Citation: 7 CFR 272.2(e)(4).
- Source: record `qc.sample.plan_annual_submission_required` (`settings/rules/snap-qc-sampling.json:378`).
- Test: none.

## Case review and variance (7 CFR 275.12, 275.13)

### REV-01 Comparisons measure against the authorized allotment

- Priority P0. Confidence High.
- Given an active sampled case, when the variance is computed, then both comparisons use the allotment the agency authorized for the sample month, net of restored or retroactive amounts. Without that figure the result cannot be frozen or exported.
- Citation: 7 CFR 275.10(a), 275.12(a) and (e); Handbook 310 s.231, s.621.2.
- Source: `server/domain/calc.ts:90-97`, `server/domain/calc.ts:234-247`; `server/domain/cases.ts:1020-1028`.
- Test: `test/authorized_allotment.test.ts`.

### REV-02 Comparison II is required above the tolerance

- Priority P0. Confidence High.
- Given Comparison I differs from the authorized allotment by more than the tolerance, when no Comparison II figures are entered, then Item 71 stays blank and the review cannot be completed.
- Citation: Handbook 310 s.621.4.
- Source: `server/domain/calc.ts:262-290`; `server/domain/cases.ts:1029-1033`; record `qc.cmp1_diff` (`settings/rules/snap.json:3185`), `qc.cmp2_required` (`settings/rules/snap.json:3309`).
- Test: `test/comparison2.test.ts:43`, `test/comparison2.test.ts:50`.

### REV-03 Which comparison sets the variance (Item 71)

- Priority P0. Confidence High.
- Given both comparisons, when Comparison II is lower, then its figures are used (Item 71 = 3). When Comparison I is lower, Comparison I is recorded (Item 71 = 2). When they are equal, Item 71 = 4.
- Citation: Handbook 310 s.622, s.1220; FNS-380-1 Item 71.
- Source: `server/domain/calc.ts:262-300`; record `qc.item71` (`settings/rules/snap.json:3366`), `qc.cmp2_diff` (`settings/rules/snap.json:3247`), `qc.chosen_elig` (`settings/rules/snap.json:3515`), `qc.chosen_allot` (`settings/rules/snap.json:3570`).
- Test: `test/comparison2.test.ts:57`, `test/comparison2.test.ts:65`, `test/comparison2.test.ts:71`.

### REV-04 Comparison II shows the household ineligible

- Priority P0. Confidence High.
- Given Comparison II figures that make the household ineligible, when the reviewer goes on, then the case is held with the text "Check them with your supervisor".
- Citation: Handbook 310 s.622.4.
- Source: `server/domain/cases.ts:1034-1038`.
- Test: `test/comparison2.test.ts:96`.

### REV-05 Agency figures recompute to ineligible, reviewer finds eligible

- Priority P0. Confidence High.
- Given an active case whose agency figures recompute to ineligible, when the reviewer finds the household eligible, then the case is measured against the allotment the agency issued: Item 8 is 3 (underissuance) when the reviewer's allotment is higher, and the error is the difference (Item 10). When the agency issued nothing once restored or back benefits are left out, the case cannot be coded complete and the reviewer is told to code it 2 not subject to review.
- Citation: FNS-380-1 Items 8 to 10; Handbook 310 s.130 ("Active Case": "A household certified prior to or during the sample month and issued a SNAP allotment for the sample month"; "Underissuance": "The amount of SNAP benefits the household was authorized to receive which was less than what they were eligible to receive"), s.332 (households "that were eligible for zero benefits" and those "that received restored benefits but were otherwise not participating" are listed in error).
- Source: `server/domain/calc.ts` `variance()` (the authorized amount sets the agency side); `server/domain/cases.ts` `varianceItems()` (the zero-issued check); record `qc.item8` (`settings/rules/snap.json:2898`).
- Test: `test/authorized_allotment.test.ts` "REV-05: the agency figures recompute to ineligible"; `test/workflow.test.ts` "REV-05: an active case the agency issued nothing for".
- Note: An active case always carries an issued allotment (s.130), so the agency side is never ineligible once the authorized amount is recorded. The two `test/variance.test.ts` tests without the authorized amount describe a result that is never cleared (REV-01).

### REV-06 QC variance exclusion for misapplied OBBB ABAWD changes ends

- Priority P0. Confidence High.
- Given a finding that records the OBBB ABAWD exclusion, when the case is checked, then the window runs from the record's start date (2025-07-04, enactment) to its value, and the action on the case must fall in it on or after the day the State put the change in effect. Source text: "The exclusionary period end date for all the above provisions is November 1, 2025." "State agencies that implement after the exclusionary period end date do not get a variance exclusion." "None of the above provisions are subject to early implementation rules at 7 CFR 275.12(d)(2)(vii)(A)".
- Citation: FNA memo, SNAP Provisions of the OBBB Act of 2025: ABAWD Exceptions - Implementation Memorandum (2025-10-03), stored as `settings/sources/fna-snap-obbb-abawd-exceptions-memo-2025-10-03.txt`.
- Source: record `snap.qc.obbb_abawd_misapplication_exclusion_end` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-06 and REV-07: the OBBB ABAWD and noncitizen exclusions end on the date in their records"; `test/sources.test.ts` (the quoted passage is in the stored copy).
- Decided 2026-11-08 (Graham O'Neill): the stored file name. usda.gov refused curl, so the text was read with the Tavily extract connector and no raw PDF is kept (`settings/sources/manifest.json` note).

### REV-07 QC variance exclusion for misapplied OBBB noncitizen eligibility changes ends

- Priority P0. Confidence High.
- Given a finding that records the OBBB noncitizen exclusion, when the case is checked, then the window runs from 2025-07-04 to the record's value; a State that put the change in effect late gets the time left, and one that put it in effect after the end date gets none. Source text: "until the exclusionary period end date on November 1, 2025"; "State agencies that implement a provision later than the required implementation date, but before the end date of the exclusionary period, will only be allowed a variance exclusion for the time remaining."
- Citation: FNA memo, SNAP Implementation of the OBBB Act of 2025: Alien SNAP Eligibility (2025-10-31), stored as `settings/sources/fna-snap-obbb-alien-eligibility-memo-2025-10-31.txt`.
- Source: record `snap.qc.obbb_alien_misapplication_exclusion_end` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-06 and REV-07: the OBBB ABAWD and noncitizen exclusions end on the date in their records"; `test/sources.test.ts`.
- Decided 2026-11-08 (Graham O'Neill): the stored file name. The memo's date line is set in a font with no text mapping; the stored text marks it and keeps the signature date, 2025.10.31.

### REV-08 Household refusal/failure to cooperate: days to return a signed release of information after agreeing or being asked

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.household.release_return_days`. Source text: "The household does not return a signed release of information statement to the reviewer within 10 days of either agreeing to do so or receiving a request from the ..."
- Citation: 7 CFR 275.12.
- Source: record `qc.household.release_return_days` (`settings/rules/snap-qc-procedure.json:742`).
- Test: none.

### REV-09 Household that misses a scheduled interview: days to contact the reviewer to reschedule

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.household.reschedule_interview_days`. Source text: "does not contact the reviewer within 10 days of the date of the scheduled interview to reschedule the interview"
- Citation: 7 CFR 275.12.
- Source: record `qc.household.reschedule_interview_days` (`settings/rules/snap-qc-procedure.json:777`).
- Test: none.

### REV-10 Variance from a new regulation or implementing memo for a Federal law change is excluded for this many days from the required implementation date

- Priority P0. Confidence High.
- Given a finding that records the 7 CFR 275.12(d)(2)(vii) exclusion, when the case is checked, then the window ends `qc.variance_exclusion.new_provision_days` days after the required implementation date, or after the State's early start when the agency setting `qcVarianceExclusion.earlyImplementation` records the State's written notice to the FNA Regional Office before it started. Source text: "The exclusion period would be adjusted to begin with this date and end on the 120th day that follows." "Absent such notification, the exclusionary period will commence with the required implementation date."
- Citation: 7 CFR 275.12(d)(2)(vii)(A) and (D).
- Source: record `qc.variance_exclusion.new_provision_days` (`settings/rules/snap-qc-procedure.json`); `server/config.ts` `qcVarianceExclusion` (default none); `server/domain/qc_rules.ts` `exclusionTest()`.
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-10 and REV-19: (d)(2)(vii) the window starts on the required date and ends on the 120th day after it, read from the day count record" (2025-07-04 plus 120 days is 2025-11-01, the end date both OBBB memos state; a 90-day record moves it) and "(vii)(A) an early start counts only with the agency setting"; `test/config.test.ts` "REV-10: no early start for the 120-day variance exclusion by default".
- Decided 2026-11-08 (Graham O'Neill): the window starts at the required implementation date the regulation names, not the memo date (the batch C note on New York v. Rollins is not followed); the setting name `qcVarianceExclusion.earlyImplementation`.

### REV-11 A household terminated for refusing to cooperate with QC and reapplying after this many days from the end of the annual review period is not held ineligible for that refusal

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.refusal.reapply_ineligibility_days`. Source text: "reapplies after 125 days from the end of the annual review period, the household shall not be determined ineligible for its refusal to cooperate with a State quality ..."
- Citation: 7 CFR 273.2(d).
- Source: record `qc.refusal.reapply_ineligibility_days` (`settings/rules/snap-qc-procedure.json:917`).
- Test: none.

### REV-12 Variance excluded: gross nonexempt income that could not be verified because the source would not cooperate and no other source existed

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.unverifiable_income` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(i): "Any variance resulting from the nonverified portion of a household's gross nonexempt income where there is conclusive documentation ... If there is no conclusive documentation as explained above, then the reviewer shall not exclude any resulting variance from the error determination."
- Source: record `qc.variance_excl.unverifiable_income` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-12: (d)(2)(i) income excluded only with conclusive documentation"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do.

### REV-13 Variance excluded: expedited case with postponed verification, in the first month of participation

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.expedited_postponed_verification` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(ii); Handbook 310 s.753.2: "This exclusion shall only apply to those cases which are selected for QC review in the first month of participation under expedited certification." Handbook 310 s.753.2: "the household applies after the 15th of the month and is entitled to both expedited service and waived verification for the first and second months' benefits. In such situations, the variance exclusion provisions of this section apply to appropriate elements for both of those months."
- Source: record `qc.variance_excl.expedited_postponed_verification` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-13: (d)(2)(ii) expedited postponed verification is excluded in the first month, and in the second only when the household applied after the 15th"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do. The record now holds that choice: first month, or second month with the household applying after the 15th (owner's decision to follow s.753.2 for that case only).

### REV-14 Variance excluded: change after certification that was not reported and was not required to be reported by the review date

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.unreported_not_required` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(iii): "Any variance subsequent to certification in an element of eligibility or basis of issuance which was not reported and was not required to have been reported as of the review date. ... If, however, a change in any element is reported, and the State agency fails to act ... any resulting variance shall be included in the error determination."
- Source: record `qc.variance_excl.unreported_not_required` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-14: (d)(2)(iii) a change after certification is excluded only when it was neither reported nor required to be reported"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do.

### REV-15 Variance excluded: a questionable claimed deduction left out of the benefit level so certification would not be delayed

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.questionable_expense_not_provided_for` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(iv): "Any variance in deductible expenses which was not provided for in determining a household's benefit level ... If such a household subsequently provides the needed verification for the claimed expense and the State agency does not redetermine the household's benefits ... any resulting variance shall be included in the error determination."
- Source: record `qc.variance_excl.questionable_expense_not_provided_for` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-15: (d)(2)(iv) a questionable expense left out is excluded unless proof came later and benefits were not redone"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do.

### REV-16 Variance excluded: information from an appropriate Federal source that the State correctly processed

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.federal_source_info` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(v); FNS-380-1 Item 14 cause 8: "Any variance resulting from use by the State agency of information concerning households or individuals from an appropriate Federal source, provided that such information is correctly processed by the State agency." FNS-380-1 cause 8: "This variance is excluded from the error determination but must be recorded."
- Source: record `qc.variance_excl.federal_source_info` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-16: (d)(2)(v) Federal source facts are excluded only when the agency processed them correctly and on time"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do. A cause 8 finding must record this exclusion; the workflow test checks that message.

### REV-17 Variance excluded: alien documentation verified through SAVE with the required proof

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.save_verification` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(vi)(A): "The reviewer shall exclude such variance only if the State agency properly used SAVE and the State agency provides the reviewer with: (1) The alien's name; (2) The alien's status; and (3) Either the Alien Status Verification Index (ASVI) Query Verification Number or the INS Form G-845, as annotated by INS."
- Source: record `qc.variance_excl.save_verification` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-17 and REV-18: (d)(2)(vi)(A) and (B) SAVE variances are excluded only with proper use and the items the agency must supply"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do.

### REV-18 Variance excluded: State was waiting for a SAVE (INS) response

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.save_wait` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(vi)(B): "The reviewer shall exclude such variance only if the State agency properly used SAVE and the State agency provides the reviewer with either: (1) The date of request, if the State agency was waiting for an automated response; or (2) A copy of the completed Form G-845, if the State agency was waiting for secondary verification from INS."
- Source: record `qc.variance_excl.save_wait` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-17 and REV-18: (d)(2)(vi)(A) and (B) SAVE variances are excluded only with proper use and the items the agency must supply"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do.

### REV-19 Variance excluded: new regulation or implementing memo for a Federal law change, within 120 days of the required implementation date

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.new_provision_120_days` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(vii) and (vii)(A) to (E): "The variance exclusion shall apply to any action taken on a case directly related to implementation of a covered provision during the 120-day exclusionary period until the case is required to be recertified or acted upon for some other reason." "(B) A State agency shall not exclude variances which occur prior to the States implementation. (C) A State agency which did not implement until after the exclusion period shall not exclude variances under this provision. (D) Regardless of when the State agency actually implemented the regulation, the variance exclusion period shall end on the 120th day following the required implementation date ... (E) For purposes of this provision, implementation occurs on the effective date of State agency's written statewide notification to its eligibility workers."
- Source: record `qc.variance_excl.new_provision_120_days` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-10 and REV-19: (d)(2)(vii) the window starts on the required date"; `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-19: (vii)(B) to (E) a late State gets only the time left, a State after the window gets none"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do. The two date facts of the record are worked out by code from the required date, the State's written notice date and the action date, never typed by the reviewer. (F), which changes count as a covered provision, is the reviewer's yes-or-no fact `v.from_new_provision`. The recertification limit is the yes-or-no fact `v.recertified_or_acted_on_since`, added to the record on 2026-11-08 after review.

### REV-20 Variance excluded: State correctly followed incorrect written policy from an authorized Departmental employee

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.incorrect_written_federal_policy` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(viii): "Any variance resulting from incorrect written policy that a State agency acts on that is provided by a Departmental employee authorized to issue SNAP policy and that the State agency correctly applies."
- Source: record `qc.variance_excl.incorrect_written_federal_policy` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-20: (d)(2)(viii) wrong written Federal policy is excluded only when the agency applied it correctly"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do.

### REV-21 Variance excluded: child support deduction variance from an unreported change since the last certification

- Priority P0. Confidence High.
- Given a finding that records this exclusion, when the case leaves Determination or is cleared, then the test in `qc.variance_excl.child_support_unreported_change` decides it on the facts the reviewer recorded; a test that fails stops the case with what to fix.
- Citation: 7 CFR 275.12(d)(2)(ix): "Any variance in a child support deduction which was the result of an unreported change subsequent to the most recent certification action shall be excluded from the error determination."
- Source: record `qc.variance_excl.child_support_unreported_change` (`settings/rules/snap-qc-procedure.json`); `server/domain/findings.ts` `EXCLUSIONS`, `newProvisionFacts()`; `server/domain/qc_rules.ts` `exclusionTest()`; `server/domain/cases.ts` `exclusionItems()` (Determination check, run again when a supervisor clears).
- Test: `test/findings.test.ts` "7 CFR 275.12(d)(2) variance exclusions" "REV-21: (d)(2)(ix) a child support deduction variance is excluded only when it comes from an unreported change"; `test/workflow.test.ts` "REV-12 to REV-21: a finding that records a variance exclusion is checked against its test record".
- Decided 2026-11-08 (Graham O'Neill): the finding field `exclusion` holds the exclusion applied and its facts; the reviewer still builds Comparison II (Handbook 310 s.622.1); a recorded exclusion that fails its test stops the case at Determination and refuses clearing, with a message that says what to do.

### REV-22 Restored or retroactive benefits in the sample month are excluded from the eligibility and basis of issuance determination

- Priority P0. Confidence High.
- Given a sample-month allotment that includes restored or retroactive benefits, when the variance is computed, then both comparisons and an ineligible case's error use the allotment net of that part.
- Citation: 7 CFR 275.12(e): "the portion of the allotment which is the restored or retroactive benefit shall be excluded from the determination of the household's eligibility and/or basis of issuance".
- Source: `server/domain/cases.ts` `authorizedNet()`; `server/domain/calc.ts` `variance()`; record `qc.review.restored_benefits_excluded` (`settings/rules/snap-qc-procedure.json:1491`, not read by code).
- Test: `test/authorized_allotment.test.ts` "the restored or retroactive part of the sample-month allotment is left out" (3 tests: the net amount, a correct case, and an ineligible case whose error is the net $306).

### REV-23 A case with an ineligibility variance and basis of issuance variances is an eligibility error

- Priority P0. Confidence High.
- Given QC finds a variance that makes the household ineligible and another that alone would be a basis of issuance error, when the variance is coded, then Item 8 is 4, the error is the whole allotment issued, and Item 71 is 5.
- Citation: 7 CFR 275.12(f)(1): "Whenever a case contains a variance in an element which results in an ineligibility determination and there are also variances in elements which would cause a basis of issuance error, the case shall be treated as an eligibility error."
- Source: record `qc.item8` (`settings/rules/snap.json:2898`), `qc.item71` (`settings/rules/snap.json:3366`); `server/domain/calc.ts` `variance()`; record `qc.review.eligibility_error_overrides_boi` (`settings/rules/snap-qc-procedure.json:1526`, not read by code).
- Test: `test/authorized_allotment.test.ts` "REV-23: an ineligibility variance with basis of issuance variances is an eligibility error".

### REV-24 Household that does not answer a certified-mail reviewer letter within this many days of receipt is treated as refusing to cooperate

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.review.certified_mail_response_days`. Source text: "The household does not respond to a letter from the reviewer sent Certified Mail-Return Receipt Requested within 30 days of the date of receipt"
- Citation: 7 CFR 275.12(g)(1)(ii)(A).
- Source: record `qc.review.certified_mail_response_days` (`settings/rules/snap-qc-procedure.json:1561`).
- Test: none.

### REV-25 Reviewer contacts at least this many sources to locate a household whose address is unknown

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.review.locate_household_min_sources`. Source text: "the reviewer shall attempt to locate the household by contacting at least two sources"
- Citation: 7 CFR 275.12(g)(1)(i).
- Source: record `qc.review.locate_household_min_sources` (`settings/rules/snap-qc-procedure.json:1596`).
- Test: none.

### REV-26 Negative case valid: record documents that denial, suspension or termination was correct for the reason in the notice

- Priority P0. Confidence High.
- Given a negative case coded complete (FNS-245 item N code 1), when the reviewer records items J, L and M, then the action is valid when the case record verifies the reason given (item L code 1) or a contact beyond the record verifies it (item M code 1). It is invalid when neither verifies the reason given: item M blank, code 3, or code 2 (correct for another reason). A notice that broke the rules (item J code 2) makes it invalid (Handbook 310 s.1350.2). Clearing freezes the result in `negative_case_results`.
- Citation: 7 CFR 275.13(c)(1): "A negative case shall be considered valid if the reviewer is able to verify through documentation in the household case record that a household was correctly denied, suspended, or terminated from the program in accordance with the reason for the action given by the State agency in the notice." "the QC reviewer may contact the household or a collateral contact to verify the correctness of the specific negative action under review." "If the reviewer is unable to verify the correctness of the State agency's decision to deny, suspend, or terminate the case for the specific reason given for the action, the negative case shall be considered invalid." FNS-245 items J, L, M; Handbook 310 s.1350.2.
- Source: `server/domain/negative_review.ts` `negativeFinding()`; `server/domain/cases.ts` `negativeItems()`, `freezeNegative()`.
- Test: `test/negative_review.test.ts` "REV-26: 7 CFR 275.13(c)(1) as stored decides the three outcomes" and "Handbook 310 s.1350.2: an action is valid only with a valid reason and a correct notice"; `test/workflow.test.ts` "FNS-245: a negative case with its findings moves through supervisory review".
- Note: Record `qc.negative.valid_test` (`settings/rules/snap-qc-procedure.json:1631`) holds the same test without the notice condition and is not read by code. Keep one (`.handoff/backlog.md`).

### REV-27 Negative case: variance excluded when the erroneous action rested on an erroneous SAVE alien-status verification and the State supplied the three items

- Priority P0. Confidence High.
- Given a negative case coded complete with SAVE facts recorded (`negativeReview.saveExclusion`), when the test in `qc.negative.save_variance_excluded` is true, then the action counts as valid (unless item J shows a notice that broke the rules), and clearing freezes the facts and the result in `negative_case_results.save_exclusion`. Facts that fail the test stop the case with what to fix.
- Citation: 7 CFR 275.13(c)(2): "The reviewer shall exclude the variance only if the State agency properly used SAVE, and the State agency provides the reviewer with: (i) The alien's name; (ii) The alien's status; and (iii) Either the Alien Status Verification Index (ASVI) Query Verification Number or the INS Form G-845, as annotated by INS."
- Source: record `qc.negative.save_variance_excluded` (`settings/rules/snap-qc-procedure.json`); `server/domain/negative_review.ts` `SAVE_EXCLUSION_QUESTIONS`, `negativeFinding()`; `server/domain/qc_rules.ts` `negativeSaveExcluded()`; `server/domain/cases.ts` `exclusionItems()`, `freezeNegative()`.
- Test: `test/negative_review.test.ts` "REV-27: 7 CFR 275.13(c)(2) as stored"; `test/workflow.test.ts` "REV-27: a negative action that rested on a wrong SAVE result counts as valid".
- Decided 2026-11-08 (Graham O'Neill): the field `negativeReview.saveExclusion`, the column `negative_case_results.save_exclusion`, and the result (valid, facts frozen).

### REV-28 Negative case may be reported not completed only when the record cannot be located after all reasonable efforts (lateness alone is not a basis without FNA approval)

- Priority P0. Confidence High.
- Given a negative case coded FNS-245 item N code 3, when it leaves Determination, then it needs `negativeReview.notCompleteReason`: the case record was not found after all reasonable efforts, or the review is late with prior FNA approval, and the test in `qc.negative.not_completed_no_late_reason` must accept it. Any other reason, such as "unable to process the case" (FNS-245 item N), is refused when saved, with a message that says to finish the review.
- Citation: 7 CFR 275.13(e)(1): "Negative cases shall be reported as not completed if the reviewer, after all reasonable efforts, is unable to locate the case record. In no event, however, shall any negative case be reported as not completed solely because the State agency was unable to process the case review in time for it to be reported in accordance with the timeframes specified in § 275.21(b)(2), without prior FNS approval."
- Source: record `qc.negative.not_completed_no_late_reason` (`settings/rules/snap-qc-procedure.json`); `server/domain/negative_review.ts` `NOT_COMPLETE_REASONS`; `server/domain/qc_rules.ts` `notCompleteAllowed()`; `server/domain/cases.ts` `exclusionItems()`.
- Test: `test/negative_review.test.ts` "REV-28: 7 CFR 275.13(e)(1) as stored"; `test/workflow.test.ts` "REV-28: a negative case coded not complete needs one of the two reasons".
- Decided 2026-11-08 (Graham O'Neill): the field `notCompleteReason` with its two values, and that only the two reasons in 7 CFR 275.13(e)(1) are accepted.

### REV-29 Negative case not subject to review: dropped by oversampling correction or listed incorrectly in the negative frame

- Priority P0. Confidence High.
- Given a negative case dropped by the oversampling correction or listed in error, when the reviewer codes FNS-245 item N code 4 or code 2, then no FNS-245 findings are asked for, the case is cleared with no valid or invalid result, and the 7 CFR 275.16(b)(4) "not complete" share leaves it out of the sample.
- Citation: 7 CFR 275.13(e)(2): "Negative cases which are not subject to review, if they have not been eliminated in the sampling process, shall be eliminated in the review process. In addition to cases listed in § 275.11(f)(2), these shall include: (i) A household which was dropped as a result of a correction for oversampling; (ii) A household which was listed incorrectly in the negative frame." FNS-245 item N: "If Code 2 is entered in this item, no further entries are required on this schedule."
- Source: `settings/data/fns-245-codes.json` (item N); `server/domain/cases.ts` `negativeItems()`, `freezeNegative()`; `server/domain/corrective_actions.ts` `sampleShare()`.
- Test: `test/workflow.test.ts` "REV-29: a negative case dropped by the oversampling correction"; `test/corrective_actions.verify.test.ts` "7 CFR 275.16(b)(4): the negative "not complete" share is counted from the FNS-245 disposition stored on each case".
- Note: Record `qc.negative.not_subject_extra_reasons` (`settings/rules/snap-qc-procedure.json:1804`) is not read by code; the item N codes carry the rule.

## Error findings and tolerance

### ERR-01 QC error tolerance by fiscal year

- Priority P0. Confidence High.
- Given a sample month and the `snap.param.tolerance` record in force for its fiscal year, when a variance equals the tolerance exactly, then it does not count toward the error rate; one dollar more counts.
- Citation: FNA QC policy memo for each fiscal year, cited in each record.
- Source: `settings/rules/snap.json:855-966`, `settings/rules/snap.json:3652-4170`; `server/domain/qc_rules.ts:90-119`; `server/domain/calc.ts:226-260`; record `snap.param.tolerance` (`settings/rules/snap.json:855-4133`).
- Test: `test/variance.test.ts:92-118`, `test/rules.hardening.test.ts:364`.
- Note: The FY2027 record is tier 1; earlier years are tier 0.

### ERR-02 No published tolerance blocks the review

- Priority P0. Confidence High.
- Given a sample month with no tolerance record, when the reviewer records or freezes the result, then it is refused with code `tolerance_not_published`. An ineligible result (Item 8 = 4) still counts, because it needs no tolerance.
- Citation: Handbook 310 s.1212.1.
- Source: `server/domain/qc_rules.ts:90-119`; `server/domain/cases.ts:308-311`; `server/domain/calc.ts:249-260`, `server/domain/calc.ts:307-312`.
- Test: `test/variance.test.ts:282`, `test/variance.test.ts:289`, `test/rules.hardening.test.ts:364`.

### ERR-03 Item 8 code

- Priority P0. Confidence High.
- Given the two allotments, when they are equal, then Item 8 is 1. When the agency paid more it is 2, when less it is 3, at any size of difference. When the reviewer finds the household ineligible it is 4.
- Citation: FNS-380-1 Item 8; Handbook 310 s.1231.
- Source: `server/domain/calc.ts:300-312`; record `qc.item8` (`settings/rules/snap.json:2898`).
- Test: `test/variance.test.ts:61-190`.

### ERR-04 Variance amount

- Priority P0. Confidence High.
- Given Item 8 is 2 or 3, when the amount is computed, then it is the absolute difference. Given Item 8 is 4, then it is the whole agency allotment, even at the minimum benefit.
- Citation: FNS-380-1 Item 10.
- Source: `server/domain/calc.ts:300-330`; record `qc.amount` (`settings/rules/snap.json:3012`).
- Test: `test/variance.test.ts:144`, `test/variance.test.ts:153`.

### ERR-05 Variance counts toward the error rate

- Priority P0. Confidence High.
- Given a coded variance, when it is tested against the rate, then it counts if Item 8 is 4 or the amount is above the tolerance.
- Citation: Handbook 310 s.1212.1.
- Source: `server/domain/calc.ts:307-312`; record `qc.counts` (`settings/rules/snap.json:3122`).
- Test: `test/variance.test.ts:213`.

### ERR-06 Signed difference

- Priority P1. Confidence High.
- Given the two allotments, when the difference is recorded, then it is agency allotment minus reviewer allotment, with its sign.
- Citation: FNS-380-1 Item 8; Handbook 310 s.621.3, s.1231.
- Source: `server/domain/calc.ts:300-330`; record `qc.diff` (`settings/rules/snap.json:3622`).
- Test: `test/variance.test.ts:77`, `test/variance.test.ts:84`.
- Note: The record is tier 2.

### ERR-07 A finding is required above the tolerance, and refused below it

- Priority P0. Confidence Medium.
- Given a variance that counts, when the reviewer completes the case, then at least one finding is required. Given a variance that does not count, then any recorded finding is refused.
- Citation: Handbook 310 s.1212.1.
- Source: `server/domain/cases.ts:1039-1060`.
- Test: none found by name.
- Note: SME: confirm a below-tolerance variance may carry no finding at all, or only nature 97.

### ERR-08 A lone finding carries the full error and equals Item 8

- Priority P0. Confidence High.
- Given one variance over the tolerance and one finding, when it is checked, then the finding amount must equal the variance amount and its code must equal Item 8. Several findings may each carry their own code.
- Citation: Handbook 310 Appendix C item 15.
- Source: `server/domain/cases.ts:1050-1054`; `server/domain/findings.ts:66-70`.
- Test: `test/findings.test.ts:107`, `test/findings.test.ts:111`, `test/findings.test.ts:175`.

### ERR-09 Finding codes come from the FNS-380-1 lists

- Priority P0. Confidence High.
- Given a finding, when it is saved, then element, nature, cause, finding (2, 3 or 4), discovery, verified and occurrence codes must each be on the stored list, and the nature must be valid for the element. Example from the test: nature 52 on element 311 is refused.
- Citation: FNS-380-1 (OMB 0584-0299); Handbook 310 Appendix C.
- Source: `server/domain/findings.ts:39-66`; `settings/data/fns-380-1-codes.json`.
- Test: `test/findings.test.ts:63-151`, `test/findings.test.ts:235-244`.

### ERR-10 Nature codes valid with any element

- Priority P0. Confidence High.
- Given a nature code listed in `qc.any_element_natures`, when it is used with any element, then it is accepted.
- Citation: FNS-380-1 Item 13.
- Source: `server/domain/findings.ts:57`; `server/domain/qc_rules.ts:120-122`; record `qc.any_element_natures` (`settings/rules/snap-qc-procedure.json:153`).
- Test: `test/findings.test.ts:166`, `test/findings.test.ts:170`.

### ERR-11 Elements with no nature list

- Priority P1. Confidence Medium.
- Given an element with no nature list in the stored codes, when a known nature code is used, then it is accepted.
- Citation: Handbook 310 Appendix C.
- Source: `server/domain/findings.ts:47-60`.
- Test: `test/findings.test.ts:212` (marked CHARACTERIZATION, unverified rule).
- Note: SME: list the valid natures for elements 214, 362, 540 and 542.

### ERR-12 Agency or client cause

- Priority P1. Confidence High.
- Given a cause code, when errors are reported by responsibility, then client causes, agency causes and other causes (collateral, federal match) are split by the stored list.
- Citation: FNS-380-1 Item 14.
- Source: `server/domain/findings.ts:79`.
- Test: `test/findings.test.ts:222`.

## Reporting to FNA (FNS-380, FNS-380-1, FNS-245; 7 CFR 275.4, 275.21)

### REP-01 Disposition deadline

- Priority P0. Confidence High.
- Given sample month 2026-04, when the deadline is computed, then it is the last day of the month plus the days in `qc.disposition_days`, in calendar days.
- Citation: 7 CFR 275.21(b)(2); Handbook 310 s.120, s.190.
- Source: `server/domain/deadlines.ts:59-64`; `server/domain/qc_rules.ts:87-89`; `server/domain/cases.ts:695`; record `qc.disposition_days` (`settings/rules/snap-qc-procedure.json:8`).
- Test: `test/deadlines.test.ts:34`, `test/rules.store.test.ts`.
- Note: The record note says tier 1; its tier field says 0.

### REP-02 Days late

- Priority P0. Confidence High.
- Given a disposition date after the deadline, when lateness is counted, then it is the calendar days after the deadline; zero when on time.
- Citation: Handbook 310 s.1423.
- Source: `server/domain/deadlines.ts:66-68`.
- Test: `test/deadlines.test.ts:45`.

### REP-03 Clearing freezes the result

- Priority P0. Confidence High.
- Given a supervisor clears a case, when the result is frozen, then it cannot be changed, and a cleared case with no frozen result is not drafted into a transmittal.
- Citation: Handbook 310 s.1240.
- Source: `server/domain/cases.ts:1825`.
- Test: `test/workflow.test.ts:423`.

### REP-04 Findings released to FNA cannot change

- Priority P0. Confidence High.
- Given a case released in a transmittal, when anyone edits its findings, then the edit is refused.
- Citation: Handbook 310 s.623, s.1240.
- Source: `server/domain/cases.ts:2091-2110` (moves released cases to the released stage); `server/domain/citations.ts:16`.
- Test: `test/workflow.test.ts:482`.

### REP-05 Transmittal draft and approval

- Priority P0. Confidence High.
- Given cleared cases for a fiscal year, when a transmittal is drafted and approved (gate HG-5, second sign-in step), then only cases in the draft are released, a case sits in one transmittal only, and a released transmittal cannot be approved twice.
- Citation: 7 CFR 275.21(b)(1).
- Source: `server/domain/cases.ts:1937-2110`.
- Test: `test/workflow.test.ts:39`, `test/workflow.test.ts:285`, `test/workflow.test.ts:334`.

### REP-06 QA reviews stay out of QC totals and transmittals

- Priority P0. Confidence High.
- Given a case of kind "qa", when totals, the sample list or a transmittal are built, then it is left out, and it cannot go past supervisory review.
- Citation: none (platform rule X-2.1).
- Source: `server/domain/cases.ts:601`.
- Test: `test/qa_sampling.verify.test.ts:63`, `test/qa_sampling.verify.test.ts:117`.

### REP-07 Negative-case review schedule (FNS-245)

- Priority P0. Confidence Low.
- Given a negative sampled case, when it is reviewed, then the FNS-245 determination must be recorded and reported.
- Citation: 7 CFR 275.13; 7 CFR 275.14(c)-(d).
- Source: `portal/pages/case_page.tsx:1330`; `server/domain/disputes.ts:34`.
- Test: none.
- Note: Not built. The case page says it cannot show FNS-245 determinations.

### REP-08 Monthly sample-selection and completion progress report is due this many days after the end of the sample month

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.progress_report_days`. Source text: "the monthly progress of sample selection and completion within 125 days after the end of the sample month"
- Citation: 7 CFR 275.21(c).
- Source: record `qc.progress_report_days` (`settings/rules/snap-qc-procedure.json:672`).
- Test: none.

### REP-09 Review forms: active cases on FNS-380 / FNS-380-1; negative cases on FNS-245

- Priority P1. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.review.forms_required` decides it. Source text: "Decisions reached by the reviewer in active case reviews shall be coded and recorded on the Integrated Review Worksheet, Form FNS-380-1."
- Citation: 7 CFR 275.14(c)-(d).
- Source: record `qc.review.forms_required` (`settings/rules/snap-qc-procedure.json:1853`).
- Test: none.

### REP-10 Performance Reporting System records (ME, QC, corrective action, analysis) are retained without loss or destruction for this many months

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.records.retention_months`. Source text: "retained without loss or destruction for the 3-year period required by these regulations"
- Citation: 7 CFR 275.4(a).
- Source: record `qc.records.retention_months` (`settings/rules/snap-qc-procedure.json:2216`).
- Test: none.

### REP-11 QC review record is complete: forms, supporting materials, household correspondence and case notes, sample lists, frames, tabulations, results reports

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.records.review_record_complete` decides it. Source text: "including all correspondence with the household and all case notes, digital or otherwise, taken or used by the eligibility worker that are applicable to the review period"
- Citation: 7 CFR 275.4(c).
- Source: record `qc.records.review_record_complete` (`settings/rules/snap-qc-procedure.json:2251`).
- Test: none.

### REP-12 State supplies the FNA Regional Office case records and Forms FNS-380, 380-1, 245 within this many days of a request

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.report.records_to_regional_office_days`. Source text: "within 10 days of receipt of a request for such information"
- Citation: 7 CFR 275.21(b)(3).
- Source: record `qc.report.records_to_regional_office_days` (`settings/rules/snap-qc-procedure.json:2308`).
- Test: `test/regional_record_requests.test.ts` checks the due date against this record, and that a missing record is refused.

### REP-13 A case still pending this many days after the sample month ends requires an immediate pending-case report

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.report.pending_case_report_days`. Source text: "For each case that remains pending 115 days after the end of the sample month, the State agency shall immediately submit a report"
- Citation: 7 CFR 275.21(b)(4).
- Source: record `qc.report.pending_case_report_days` (`settings/rules/snap-qc-procedure.json:2343`).
- Test: none.

### REP-14 Pending case is overdue when it is pending past 115 days and FNA finds the pending-case report does not justify it

- Priority P1. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.report.pending_case_overdue` decides it. Source text: "If FNS determines that the report in the first sentence of this paragraph (b)(4) does not sufficiently justify the case's pending status, the case shall be considered ..."
- Citation: 7 CFR 275.21(b)(4).
- Source: record `qc.report.pending_case_overdue` (`settings/rules/snap-qc-procedure.json:2378`).
- Test: none.

### REP-15 Pending-case report must contain reason not disposed, progress documentation and target completion date

- Priority P1. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.report.pending_report_contents` lists. Source text: "a report that includes an explanation of why the case has not been disposed of, documentation describing the progress of the review to date, and the date by which it ..."
- Citation: 7 CFR 275.21(b)(4).
- Source: record `qc.report.pending_report_contents` (`settings/rules/snap-qc-procedure.json:2432`).
- Test: none.

### REP-16 All required QC forms and supporting evidence are reported to FNA through SNAPQCS

- Priority P0. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.report.system_of_record` lists. Source text: "The State agency shall utilize SNAPQCS, FNS' automated, web-based QC System, to report all required QC forms"
- Citation: 7 CFR 275.21(b)(1).
- Source: record `qc.report.system_of_record` (`settings/rules/snap-qc-procedure.json:2485`).
- Test: none.

### REP-17 Every case selected in the sample month is accounted for and reflected in the appropriate report

- Priority P0. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.report.every_sampled_case_accounted` lists. Source text: "Every case selected for review during the sample month must be accounted for and reflected in the appropriate report(s)."
- Citation: 7 CFR 275.21(a).
- Source: record `qc.report.every_sampled_case_accounted` (`settings/rules/snap-qc-procedure.json:2523`).
- Test: none.

### REP-18 Release to FNA is refused when the findings no longer match their frozen hash

- Priority P0. Confidence Low.
- Given a supervisor clears a case, when its findings are frozen, then their SHA-256 is stored in `case_results.input_hash` (`server/db/schema.sql:423`), or in `negative_case_results.input_hash` for a negative case (`server/db/schema.sql:450`). When the case is released to FNA in a transmittal, the release is refused if the current findings no longer hash to the frozen value.
- Citation: Handbook 310 s.623, s.1240.
- Source: `server/domain/cases.ts:2038` and `server/domain/cases.ts:2086` compute the hash at freeze. Nothing compares it at release.
- Test: none.

## Corrective action (7 CFR 275.16 to 275.19)

### CAP-01 Plan lifecycle

- Priority P1. Confidence High.
- Given a draft plan, when it moves, then it goes draft, submitted, approved, in progress, closed (or withdrawn), never skipping a step, with an event row per move.
- Citation: 7 CFR 275.17-275.19.
- Source: `server/domain/corrective_actions.ts:34-42`.
- Test: `test/corrective_actions.verify.test.ts:57`, `test/corrective_actions.verify.test.ts:74`.

### CAP-02 A plan needs an owner before it is submitted

- Priority P1. Confidence High.
- Given a plan with no named owner, when it is submitted, then it is refused.
- Citation: 7 CFR 275.17(b).
- Source: `server/domain/corrective_actions.ts:44-54`.
- Test: `test/corrective_actions.verify.test.ts:171`.

### CAP-03 Nobody approves a plan they wrote

- Priority P1. Confidence Medium.
- Given the plan author, when the author tries to approve it, then the move is refused.
- Citation: none (separation of duties).
- Source: `server/domain/corrective_actions.ts:345`.
- Test: none.
- Note: No test found.

### CAP-04 Training must be passed before close

- Priority P2. Confidence High.
- Given a plan that requires a training module, when it is closed, then it stays open until its owner has passed the module.
- Citation: none (platform rule X-18.4).
- Source: `server/domain/corrective_actions.ts`.
- Test: `test/corrective_actions.verify.test.ts:218`.

### CAP-05 Due-soon and overdue flags

- Priority P2. Confidence High.
- Given a plan due date, when days left fall inside the agency's widest plan-due-soon alert rule, then the plan is due soon; below zero it is overdue.
- Citation: none (platform rule X-18.2).
- Source: `server/domain/corrective_actions.ts:110-145`.
- Test: `test/corrective_actions.verify.test.ts:112`.
- Note: The fallback window is hard-coded at `server/domain/corrective_actions.ts:135` when no alert rule is on. Move it to `server/config.ts`.

### CAP-06 State agency develops corrective action within this many days of receiving findings of each review

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.corrective_action.plan_days`. Source text: "Within 60 days of receipt of the findings of each review established below, State agencies shall develop corrective action"
- Citation: 7 CFR 275.3.
- Source: record `qc.corrective_action.plan_days` (`settings/rules/snap-qc-procedure.json:847`).
- Test: none.

### CAP-07 State corrective action required for deficiencies resulting from a payment error rate at or above this percent

- Priority P0. Confidence High (raised 2026-11-01: `test/corrective_actions.verify.test.ts` checks it on the rule engine and on Z3).
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.cap.payment_error_trigger_pct`. Source text: "Result from a payment error rate of 6 percent or greater"
- Citation: 7 CFR 275.16(b)(1).
- Source: record `qc.cap.payment_error_trigger_pct` (`settings/rules/snap-qc-procedure.json:2569`).
- Test: `test/corrective_actions.verify.test.ts`.

### CAP-08 State corrective action required for deficiencies resulting from a negative case error rate at or above this percent

- Priority P0. Confidence High (raised 2026-11-01: `test/corrective_actions.verify.test.ts` checks it on the rule engine and on Z3).
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.cap.negative_error_trigger_pct`. Source text: "including error rates of 1 percent or more in negative cases"
- Citation: 7 CFR 275.16(b)(2).
- Source: record `qc.cap.negative_error_trigger_pct` (`settings/rules/snap-qc-procedure.json:2604`).
- Test: `test/corrective_actions.verify.test.ts`.

### CAP-09 State corrective action required when this percent or more of the QC sample is coded not complete (applied separately to active and negative samples)

- Priority P0. Confidence High (raised 2026-11-01: `test/corrective_actions.verify.test.ts` checks it on the rule engine and on Z3).
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.cap.not_complete_trigger_pct`. Source text: "Result from 5 percent or more of the State agency's QC sample being coded"
- Citation: 7 CFR 275.16(b)(4).
- Source: record `qc.cap.not_complete_trigger_pct` (`settings/rules/snap-qc-procedure.json:2639`).
- Test: `test/corrective_actions.verify.test.ts`.

### CAP-10 Deficiency needs State-level corrective action: payment error rate 6% or more, negative error rate 1% or more, active not-complete share 5% or more, negative not-complete share 5% or more, underissuance or improper denial caused by State rules, or a deficiency found by FNA, GAO or an audit that is not isolated

- Priority P0. Confidence High (raised 2026-11-01: `test/corrective_actions.verify.test.ts` checks it on the rule engine and on Z3).
- Given the facts the source names, when a review reaches this check, then the test in `qc.cap.state_level_action_required` decides it. It checks six items: the payment and negative error rates (CAP-07, CAP-08), the not-complete share in the active sample and in the negative sample (CAP-09), underissuances or improper denials caused by State rules (7 CFR 275.16(b)(5)), and deficiencies found by FNA reviews, GAO or USDA audits or major-change reports, except isolated cases (7 CFR 275.16(b)(3)). Source text: "Deficiencies requiring action by the State agency or the combined efforts of the State agency and the project area(s)/management unit(s)"
- Citation: 7 CFR 275.16(b).
- Source: record `qc.cap.state_level_action_required` (`settings/rules/snap-qc-procedure.json:2674`).
- Test: `test/corrective_actions.verify.test.ts`.
- Note: Kept as its own rule. CAP-07 to CAP-09 do not hold the 275.16(b)(3) and (b)(5) items.

### CAP-11 Semiannual corrective action plan updates are received by FNA by May 1 and November 1 each year (month-day)

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the records' effective dates, when the platform needs these dates, then it uses the values in `qc.cap.update_due_may` (05-01) and `qc.cap.update_due_nov` (11-01). Source text: "These semiannual updates shall be received by FNS by May 1st and November 1st respectively."
- Citation: 7 CFR 275.17(a).
- Source: records `qc.cap.update_due_may` (`settings/rules/snap-qc-procedure.json:2774`) and `qc.cap.update_due_nov` (`settings/rules/snap-qc-procedure.json:2809`).
- Test: none.
- Note: Holds former CAP-12. One sentence in 7 CFR 275.17(a) gives both dates.

### CAP-12 Merged into CAP-11

- The November 1 date is in the same sentence of 7 CFR 275.17(a) as the May 1 date. CAP-11 holds both records.

### CAP-13 Semiannual update lists newly identified deficiencies, documentation of corrected deficiencies removed from the plan, and changes to planned actions

- Priority P1. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.cap.update_contents` lists. Source text: "Documentation that a deficiency has been corrected and is therefore being removed from the plan"
- Citation: 7 CFR 275.17(a).
- Source: record `qc.cap.update_contents` (`settings/rules/snap-qc-procedure.json:2844`).
- Test: none.

### CAP-14 State corrective action plan: required content

- Priority P1. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.cap.plan_content_complete` lists. Source text: "an outline of actions to be taken, the expected outcome of each action, the target date for each action, and the date by which each deficiency will have been eliminated"
- Citation: 7 CFR 275.17(b).
- Source: record `qc.cap.plan_content_complete` (`settings/rules/snap-qc-procedure.json:2897`).
- Test: none.

### CAP-15 Project area submits to the State agency, within this many days of identification, any newly found deficiency requiring incorporation into its corrective action plan

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.cap.project_area_report_days`. Source text: "shall be submitted to the State agency within 60 days of identification"
- Citation: 7 CFR 275.18(a).
- Source: record `qc.cap.project_area_report_days` (`settings/rules/snap-qc-procedure.json:2970`).
- Test: none.

### CAP-16 Corrective action priority factors: magnitude, geographic extent, anticipated results, and high probability of error

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.cap.priority_factors`. Source text: "Primary factors to be considered when determining the most serious deficiencies are"
- Citation: 7 CFR 275.16(c).
- Source: record `qc.cap.priority_factors` (`settings/rules/snap-qc-procedure.json:3005`).
- Test: none.

### CAP-17 State or project area promptly re-evaluates and replaces a corrective action found ineffective

- Priority P1. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.cap.reevaluate_ineffective_action` decides it. Source text: "shall promptly reevaluate the deficiency, causes, and the corrective action taken, and develop and implement new corrective actions"
- Citation: 7 CFR 275.19(c).
- Source: record `qc.cap.reevaluate_ineffective_action` (`settings/rules/snap-qc-procedure.json:3045`).
- Test: none.

## Liability and cost share (7 CFR 275.23, 7 USC 2013(a)(2), 7 USC 2025)

### LIA-01 State share of benefit costs by payment error rate

- Priority P0. Confidence High.
- Given a payment error rate exactly at a tier lower bound in `snap.cost_share.tiers`, when the share is found, then the higher tier applies, and the State cost is benefit costs times the share percent, rounded to the cent.
- Citation: 7 USC 2013(a)(2)(B)(i), added by P.L. 119-21 section 10105(a).
- Source: `server/domain/costshare.ts:31-57`; `server/domain/qc_rules.ts:132-146`; `server/routes/analytics.ts:157-180`; `server/domain/sample_service.ts:494-506`; record `snap.cost_share.tiers` (`settings/rules/snap-qc-liability.json:205`).
- Test: `test/costshare.test.ts:16-40`, `test/cost_share.verify.test.ts:74`.

### LIA-02 No cost share before FY2028

- Priority P0. Confidence High.
- Given a date before 2027-10-01, when tiers are asked for, then the platform answers `cost_share_not_in_effect` and names fiscal year 2028.
- Citation: 7 USC 2013(a)(2)(B)(i).
- Source: `server/domain/qc_rules.ts:133-146`.
- Test: `test/costshare.test.ts:40`.

### LIA-03 Federal share of administrative costs

- Priority P0. Confidence High.
- Given FY2027 or later, when administrative cost scenarios are run, then the federal share is the value in `snap.admin.federal_share_pct` and the State pays the rest. An earlier date is refused.
- Citation: 7 USC 2025(a), amended by P.L. 119-21 section 10106.
- Source: `server/domain/qc_rules.ts:147-163`; `server/domain/cost_scenarios.ts:45-57`; record `snap.admin.federal_share_pct` (`settings/rules/snap-qc-liability.json:257`).
- Test: `test/costshare.test.ts`, `test/cost_scenarios.verify.test.ts`.

### LIA-04 State-weighted payment error rate

- Priority P0. Confidence High.
- Given completed active reviews and each month's universe count, when the rate is computed, then each review stands for universe divided by completed reviews in its month. If any month with reviews has no frame, no rate is given.
- Citation: 7 CFR 275.23(b)(2).
- Source: `server/domain/sampling.ts:90-160`; `server/domain/sample_service.ts:475-530`.
- Test: `test/sampling.test.ts:139`, `test/sampling.test.ts:383`.
- Note: This is the rate before the federal regression. The regressed rate (`qc.rate.*`) has no code.

### LIA-05 Published rates shown beside the computed rate

- Priority P1. Confidence High.
- Given a fiscal year, when the rate screen is read, then the published agency and national rates for that year are shown with their source.
- Citation: FNS and FNA published SNAP payment error rates.
- Source: `settings/data/snap-state-error-rates.json`; `server/domain/sample_service.ts:492-494`.
- Test: `test/sampling.test.ts:459`, `test/cost_share.verify.test.ts:97`.

### LIA-06 Which year's error rate sets the share

- Priority P0. Confidence Low.
- Given FY2028, when the share is set, then the State elects its FY2025 or FY2026 rate. Given FY2029 or later, then the rate of the third preceding fiscal year is used.
- Citation: 7 USC 2013(a)(2)(B)(ii).
- Source: `settings/sources/usc-7-2013.txt:88-91`; `server/domain/costshare.ts:13-15` (NOT MODELLED).
- Test: none.
- Note: No code. `server/domain/sample_service.ts:485-500` shows a tier beside the same-year rate. SME: should that screen label the fiscal year the tier applies to?

### LIA-07 Delayed start to FY2029

- Priority P0. Confidence Low.
- Given a State whose FY2025 payment error rate times 1.5 is 20 percent or more, when the share is set, then the cost share starts in FY2029.
- Citation: 7 USC 2013(a)(2)(B)(iii)(I).
- Source: `settings/sources/usc-7-2013.txt:92-93`.
- Test: none.
- Note: No code. The notes on `snap.cost_share.tiers` list it as not modelled.

### LIA-08 Delayed start to FY2030

- Priority P0. Confidence Low.
- Given a State whose FY2026 payment error rate times 1.5 is 20 percent or more, when the share is set, then the cost share starts in FY2030.
- Citation: 7 USC 2013(a)(2)(B)(iii)(II).
- Source: `settings/sources/usc-7-2013.txt:94-95`.
- Test: none.
- Note: No code.

### LIA-09 Alaska rule

- Priority P0. Confidence Low.
- Given Alaska, when its cost share is set, then a rule specific to Alaska may apply.
- Citation: none found in the stored statute text.
- Source: `settings/sources/usc-7-2013.txt:70-96`.
- Test: none.
- Note: The stored text of 7 USC 2013(a)(2) names no State. SME: which enacted text is the "Alaska rule"? If it is the 1.5 times delay clause, merge it with the two rules above.

### LIA-10 State must pay at-risk liability within this many days of the final billing or appeal decision

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.liability.at_risk_payment_days`. Source text: "within 30 days of the date of the final billing"
- Citation: 7 CFR 275.23.
- Source: record `qc.liability.at_risk_payment_days` (`settings/rules/snap-qc-procedure.json:812`).
- Test: none.

### LIA-11 Merged into LIA-26

- The 105 percent trigger (`snap.qc.liability.trigger_pct_of_national`) is part of the liability test in 7 CFR 275.23(d)(2).

### LIA-12 Merged into LIA-26

- The second-consecutive-year condition (`snap.qc.liability.consecutive_years`) is part of the liability test in 7 CFR 275.23(d)(2).

### LIA-13 Merged into LIA-27

- The 6 percent floor (`snap.qc.liability.base_error_rate_pct`) is part of the liability amount in 7 CFR 275.23(d)(2).

### LIA-14 Merged into LIA-27

- The 10 percent multiplier (`snap.qc.liability.multiplier_pct`) is part of the liability amount in 7 CFR 275.23(d)(2).

### LIA-15 Merged into LIA-31 and LIA-32

- The 50 percent new-investment share is in 7 CFR 275.23(e)(1)(i); LIA-15 cited 275.23(d). LIA-32 holds the record; LIA-31 holds the at-risk share.

### LIA-16 Regressed average overissuance y1' = y1 + b1 (X1 - x1)

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.rate.regressed_overissued_avg`. Source text: "y 1 ′ = y 1 + b 1 ( X 1 − x 1 )"
- Citation: 7 CFR 275.23(b)(2)(i)(A).
- Source: record `qc.rate.regressed_overissued_avg` (`settings/rules/snap-qc-liability.json:292`).
- Test: none.

### LIA-17 Regressed average underissuance y2' = y2 + b2 (X2 - x2)

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.rate.regressed_underissued_avg`. Source text: "y 2 ′ = y 2 + b 2 ( X 2 − x 2"
- Citation: 7 CFR 275.23(b)(2)(i)(B).
- Source: record `qc.rate.regressed_underissued_avg` (`settings/rules/snap-qc-liability.json:359`).
- Test: none.

### LIA-18 Error-rate adjustment applies when State completes less than this percent of its required sample

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.rate.completion_adjust_threshold`, and the test in `qc.rate.completion_adjust_applies` applies the adjustment when the completion rate is below it. Source text: "Should a State agency fail to complete 98 percent of its required sample size, FNS shall adjust the State agency's regressed error rates"
- Citation: 7 CFR 275.23(b)(2)(iii).
- Source: records `qc.rate.completion_adjust_threshold` (`settings/rules/snap-qc-liability.json:426`) and `qc.rate.completion_adjust_applies` (`settings/rules/snap-qc-liability.json:461`).
- Test: none.
- Note: Holds former LIA-19.

### LIA-19 Merged into LIA-18

- The test that the completion rate is below 98 percent reads the LIA-18 value (7 CFR 275.23(b)(2)(iii)).

### LIA-20 Adjusted regressed overpayment rate r1'' = r1' + 2(1 - C) S1 (r1'' = r1' if sample fully completed)

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.rate.adjusted_overpayment_rate`. Source text: "r 1 ″ = r 1 ′ + 2(1− C ) S 1"
- Citation: 7 CFR 275.23(b)(2)(iii)(A).
- Source: record `qc.rate.adjusted_overpayment_rate` (`settings/rules/snap-qc-liability.json:510`).
- Test: none.

### LIA-21 Adjusted regressed underpayment rate r2'' = r2' + 2(1 - C) S2 (r2'' = r2' if sample fully completed)

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.rate.adjusted_underpayment_rate`. Source text: "r 2 ″ = r 2 ′ + 2(1− C ) S 2"
- Citation: 7 CFR 275.23(b)(2)(iii)(B).
- Source: record `qc.rate.adjusted_underpayment_rate` (`settings/rules/snap-qc-liability.json:601`).
- Test: none.

### LIA-22 State payment error rate = adjusted overpayment rate + adjusted underpayment rate (r1'' + r2'')

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.rate.adjusted_payment_error_rate`. Source text: "The adjusted regressed payment error rate is given by r 1 ″ + r 2 ″."
- Citation: 7 CFR 275.23(b)(2)(i)(D).
- Source: record `qc.rate.adjusted_payment_error_rate` (`settings/rules/snap-qc-liability.json:692`).
- Test: none.

### LIA-23 FNA announces national average and State error rates and liabilities by this date after the fiscal year ends (month-day)

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.rate.announce_by`. Source text: "FNS shall determine and announce the national average payment and negative case error rates for the fiscal year by June 30 following the end of the fiscal year."
- Citation: 7 CFR 275.23(c).
- Source: record `qc.rate.announce_by` (`settings/rules/snap-qc-liability.json:776`).
- Test: none.

### LIA-24 FNA assigns an error rate from best available information when it cannot accurately correct a State sampling, estimation or data-management deficiency

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.rate.assigned_when_uncorrectable` decides it. Source text: "If FNS cannot accurately correct the State agency's deficiency, FNS will assign the State agency a payment error rate or negative case error rate based upon the best ..."
- Citation: 7 CFR 275.23(b)(2)(ii).
- Source: record `qc.rate.assigned_when_uncorrectable` (`settings/rules/snap-qc-liability.json:811`).
- Test: none.

### LIA-25 Statistical probability required that the payment error rate exceeds the trigger before liability is established

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.liability.confidence_pct`. Source text: "liability for payment shall be established whenever there is a 95 percent statistical probability"
- Citation: 7 CFR 275.23(d)(2).
- Source: record `qc.liability.confidence_pct` (`settings/rules/snap-qc-liability.json:865`).
- Test: none.

### LIA-26 Liability established: rate exceeds 105 percent of the national performance measure with 95 percent probability for the second or subsequent consecutive year

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.liability.established` decides it. Its values: the 105 percent trigger in `snap.qc.liability.trigger_pct_of_national` and the second consecutive year in `snap.qc.liability.consecutive_years`. Source text: "for the second or subsequent consecutive fiscal year, a State agency's payment error rate exceeds 105 percent of the national performance measure"
- Citation: 7 CFR 275.23(d)(2).
- Source: records `qc.liability.established` (`settings/rules/snap-qc-liability.json:900`), `snap.qc.liability.trigger_pct_of_national` (`settings/rules/snap-qc-liability.json:8`) and `snap.qc.liability.consecutive_years` (`settings/rules/snap-qc-liability.json:54`).
- Test: none.
- Note: Holds former LIA-11 and LIA-12. `qc.liability.established` never reads `snap.qc.liability.trigger_pct_of_national`. The 105 percent comparison is folded into the input `v.probability_over_trigger_pct`.

### LIA-27 Liability amount = allotments issued in the second (or later) consecutive year x (State payment error rate - 6 percent) x 10 percent

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.liability.amount_cents`, which reads the 6 percent floor in `snap.qc.liability.base_error_rate_pct` and the 10 percent multiplier in `snap.qc.liability.multiplier_pct`. Source text: "multiplied by the difference between the State agency's payment error rate and 6 percent; multiplied by 10 percent"
- Citation: 7 CFR 275.23(d)(2).
- Source: records `qc.liability.amount_cents` (`settings/rules/snap-qc-liability.json:967`), `snap.qc.liability.base_error_rate_pct` (`settings/rules/snap-qc-liability.json:100`) and `snap.qc.liability.multiplier_pct` (`settings/rules/snap-qc-liability.json:135`).
- Test: none.
- Note: Holds former LIA-13 and LIA-14.

### LIA-28 National performance measure = sum over States of (State error rate x State share of total national allotments issued)

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.liability.national_performance_measure`. Source text: "The national performance measure is the sum of the products of each State agency's error rate multiplied by that State agency's proportion of the total value of national ..."
- Citation: 7 CFR 275.23(d)(1).
- Source: record `qc.liability.national_performance_measure` (`settings/rules/snap-qc-liability.json:1046`).
- Test: none.

### LIA-29 QC results are never used to determine negligence under 7 CFR 276.3, and liability under QC and negligence is never billed twice for the same loss

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.liability.not_negligence_basis` decides it. Source text: "FNS shall not bill a State for the same dollar loss under both provisions."
- Citation: 7 CFR 275.23(d)(4).
- Source: record `qc.liability.not_negligence_basis` (`settings/rules/snap-qc-liability.json:1084`).
- Test: none.

### LIA-30 Payment error rate and the 105 percent trigger are reviewable only if a liability amount is established; the national performance measure and prior-year rates are never appealable

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.liability.appeal_available` decides it. Source text: "shall be subject to administrative or judicial review only if a liability amount is established for that fiscal year"
- Citation: 7 CFR 275.23(d)(3).
- Source: record `qc.liability.appeal_available` (`settings/rules/snap-qc-liability.json:1138`).
- Test: none.

### LIA-31 FNA may designate up to this percent of the liability as at-risk for repayment if liability recurs the next fiscal year

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.liability.at_risk_max_pct`. Source text: "Designate up to 50 percent of the liability as “at-risk” for repayment"
- Citation: 7 CFR 275.23(e)(1)(ii).
- Source: record `qc.liability.at_risk_max_pct` (`settings/rules/snap-qc-liability.json:1192`).
- Test: none.
- Note: Holds the at-risk half of former LIA-15.

### LIA-32 New investment and at-risk percentages are each at most 50 percent of the liability

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.liability.allocation_within_100` decides it. It reads the new-investment maximum in `snap.qc.liability.max_investment_pct` ("Require the State agency to invest up to 50 percent of the liability", 7 CFR 275.23(e)(1)(i)) and the at-risk maximum in `qc.liability.at_risk_max_pct`. Source text: "Choose any combination of these options."
- Citation: 7 CFR 275.23(e)(1).
- Source: records `qc.liability.allocation_within_100` (`settings/rules/snap-qc-liability.json:1227`) and `snap.qc.liability.max_investment_pct` (`settings/rules/snap-qc-liability.json:170`).
- Test: none.
- Note: Holds former LIA-15. The record `snap.qc.liability.max_investment_pct` cites 7 CFR 275.23(d); its text is in 275.23(e)(1)(i).

### LIA-33 Good cause relief: what the State must show

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.goodcause.showing_required` decides it. Source text: "The State agency must demonstrate that the event had an adverse and uncontrollable impact on program operations during the relevant period, and the event caused an ..."
- Citation: 7 CFR 275.23(f).
- Source: record `qc.goodcause.showing_required` (`settings/rules/snap-qc-liability.json:1294`).
- Test: none.

### LIA-34 Recognized unusual events for good cause

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.goodcause.event_categories`. Source text: "The following are unusual events which State agencies may use as a basis for requesting good cause relief"
- Citation: 7 CFR 275.23(f)(1)-(5).
- Source: record `qc.goodcause.event_categories` (`settings/rules/snap-qc-liability.json:1347`).
- Test: none.

### LIA-35 Fallback waiver for disasters, civil disorders and strikes: W = (Ia/Ib) x (M/12 or Mp/18) x L, capped at L

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.goodcause.disaster_waiver_cents`. Source text: "W = Ia/Ib × [M/12 or Mp/18] × L"
- Citation: 7 CFR 275.23(f)(1)(iii).
- Source: record `qc.goodcause.disaster_waiver_cents` (`settings/rules/snap-qc-liability.json:1388`).
- Test: none.

### LIA-36 Effects of an event that ended before the second half (April-September) of the prior fiscal year are not considered, unless a direct uncontrollable impact on the error rate is shown

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.goodcause.prior_year_effects_excluded` decides it. Source text: "unless the State agency can demonstrate a direct uncontrollable impact on the error rate, the effects of disasters or civil disorders that ended prior to the second half ..."
- Citation: 7 CFR 275.23(f)(1)(iii).
- Source: record `qc.goodcause.prior_year_effects_excluded` (`settings/rules/snap-qc-liability.json:1454`).
- Test: none.

### LIA-37 Merged into LIA-40

- The 15 percent minimum (`qc.goodcause.caseload_growth_min_pct`) is read by the LIA-40 test.

### LIA-38 Merged into LIA-40

- The last-three-months exclusion is in the same sentence of 7 CFR 275.23(f)(3)(iv) as LIA-40.

### LIA-39 Caseload growth base period: twelve consecutive months ending with March of the prior fiscal year

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.goodcause.caseload_growth_base_months`. Source text: "the base period consisting of twelve consecutive months ending with March of the prior fiscal year"
- Citation: 7 CFR 275.23(f)(3)(iii)(A).
- Source: record `qc.goodcause.caseload_growth_base_months` (`settings/rules/snap-qc-liability.json:1578`).
- Test: none.

### LIA-40 Caseload growth is considered: growth is at least 15 percent and did not occur in the last three months of the fiscal year

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.goodcause.caseload_growth_considered` decides it, reading the 15 percent minimum in `qc.goodcause.caseload_growth_min_pct`. Source text: "caseload growth of less than 15% and/or occurring in the last three months of the subject fiscal year will not be considered"
- Citation: 7 CFR 275.23(f)(3)(iv).
- Source: records `qc.goodcause.caseload_growth_considered` (`settings/rules/snap-qc-liability.json:1613`), `qc.goodcause.caseload_growth_min_pct` (`settings/rules/snap-qc-liability.json:1508`) and `qc.goodcause.caseload_growth_excluded_final_months` (`settings/rules/snap-qc-liability.json:1543`).
- Test: none.
- Note: Holds former LIA-37 and LIA-38. The test never reads `qc.goodcause.caseload_growth_excluded_final_months`; the three months is fixed in the input name `v.growth_in_final_three_months`.

### LIA-41 Fallback caseload-growth waiver = (caseload growth percent / percent by which error rate exceeds national measure) x liability, capped at the liability

- Priority P0. Confidence Low.
- Given the inputs the record names, when the figure is needed, then it is computed with the formula in `qc.goodcause.caseload_growth_waiver_cents`. Source text: "divide the percentage of caseload growth increase arrived at in step 2 by the percentage the error rate for the subject fiscal year exceeds the national performance ..."
- Citation: 7 CFR 275.23(f)(3)(iii).
- Source: record `qc.goodcause.caseload_growth_waiver_cents` (`settings/rules/snap-qc-liability.json:1676`).
- Test: none.

### LIA-42 The ALJ's initial good-cause decision is the final determination for judicial review

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.goodcause.alj_decision_final` decides it. Source text: "The initial decision of the ALJ concerning good cause shall constitute the final determination for purposes of judicial review"
- Citation: 7 CFR 275.23(f)(8).
- Source: record `qc.goodcause.alj_decision_final` (`settings/rules/snap-qc-liability.json:1766`).
- Test: none.

### LIA-43 If the State wholly prevails (liability reduced to $0) after starting new investment, FNA pays this percent of the new investment expended

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.appeal.federal_match_pct_new_investment_when_state_wins`. Source text: "FNS shall pay to the State agency an amount equal to 50 percent of the new investment amount that was expended by the State agency"
- Citation: 7 CFR 275.23(g)(1).
- Source: record `qc.appeal.federal_match_pct_new_investment_when_state_wins` (`settings/rules/snap-qc-liability.json:1804`).
- Test: none.

### LIA-44 New investment plan is acceptable: directly tied to error reduction with specific objectives, new or increased spending beyond required administration, and funded in full by the State

- Priority P0. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.invest.plan_conditions_met` lists. Source text: "The activity or activities must be directly related to error reduction in the ongoing program, with specific objectives regarding the amount of error reduction, and type ..."
- Citation: 7 CFR 275.23(h)(1).
- Source: record `qc.invest.plan_conditions_met` (`settings/rules/snap-qc-liability.json:1839`).
- Test: none.

### LIA-45 Investment request includes liability amount offset, activity description, planned expenditures with schedule, anticipated impact, no-supplanting documentation, and no-reallocation statement

- Priority P1. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.invest.request_contents` lists. Source text: "A statement of the amount of money that is a quality control liability claim that is to be offset by investment in program improvements"
- Citation: 7 CFR 275.23(h)(2).
- Source: record `qc.invest.request_contents` (`settings/rules/snap-qc-liability.json:1919`).
- Test: none.

### LIA-46 Periodic investment report details the funds spent and their source, the actual activity, and its effect on errors with any planned-versus-actual discrepancy

- Priority P1. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.invest.progress_report_contents` lists. Source text: "A detailed description of the expenditure of funds, including the source of funds and the actual goods and services purchased or rented with the funds"
- Citation: 7 CFR 275.23(h)(4).
- Source: record `qc.invest.progress_report_contents` (`settings/rules/snap-qc-liability.json:1984`).
- Test: none.

### LIA-47 State repays new-investment funds not invested within this many days of notice of non-expenditure

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.invest.nonexpenditure_payback_days`. Source text: "the State agency has 30 days from the date of receipt of notification of non-expenditure of new investment funds to pay the Department the amount of funds not so invested"
- Citation: 7 CFR 275.23(j)(1).
- Source: record `qc.invest.nonexpenditure_payback_days` (`settings/rules/snap-qc-liability.json:2037`).
- Test: none.

### LIA-48 At-risk money for the prior year is payable when the subsequent year's liability is established and not reduced to $0

- Priority P0. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.at_risk.payment_due_trigger` decides it. Source text: "If the subsequent year's liability is reduced to $0, the at-risk money from for the prior fiscal year will not be required to be paid."
- Citation: 7 CFR 275.23(i).
- Source: record `qc.at_risk.payment_due_trigger` (`settings/rules/snap-qc-liability.json:2072`).
- Test: none.

### LIA-49 On appealed claims interest accrues from the earlier of the administrative appeal decision or this many months after the bill was received

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.interest.appeal_accrual_max_months`. Source text: "or from a date that is one year after the date the bill is received, whichever is earlier"
- Citation: 7 CFR 275.23(j)(1).
- Source: record `qc.interest.appeal_accrual_max_months` (`settings/rules/snap-qc-liability.json:2126`).
- Test: none.

### LIA-50 Interest rate basis: average bond-equivalent of weekly 90-day Treasury bill auction rates over the accrual period; simple interest; billed quarterly

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.interest.rate_basis`. Source text: "computed at a rate determined by the Secretary based on the average of the bond equivalent of the weekly 90-day Treasury bill auction rates during the period such ..."
- Citation: 7 CFR 275.23(j)(3).
- Source: record `qc.interest.rate_basis` (`settings/rules/snap-qc-liability.json:2161`).
- Test: none.

## Arbitration and federal re-review (Handbook 310 chapter 14, 7 CFR 275.3)

### ARB-01 Arbitration window

- Priority P0. Confidence High.
- Given a regional findings letter received on a date, when the window is computed, then day 1 is the next day and the window runs the days in `qc.arbitration_days`.
- Citation: Handbook 310 s.1422.
- Source: `server/domain/deadlines.ts:134-170`; `server/domain/disputes.ts:149-156`; `server/domain/qc_rules.ts:123-131`; record `qc.arbitration_days` (`settings/rules/snap-qc-procedure.json:43`).
- Test: `test/deadlines.test.ts:51`, `test/deadlines.test.ts:56`, `test/disputes.test.ts:41`.
- Note: `server/domain/deadlines.ts:24` says its notes come from the October 2021 Handbook; the record cites the October 2026 edition.

### ARB-02 Late disposition shortens the window

- Priority P0. Confidence High.
- Given a disposition 10 days late, when the window is computed, then it is 10 days shorter. Given lateness equal to or longer than the window, then no window is left.
- Citation: Handbook 310 s.1423.
- Source: `server/domain/deadlines.ts:142-152`.
- Test: `test/deadlines.test.ts:72`, `test/deadlines.test.ts:85`, `test/deadlines.test.ts:130`, `test/disputes.test.ts:61`.

### ARB-03 Weekend and holiday extension

- Priority P0. Confidence High.
- Given a last day on a Saturday, Sunday, or federal or agency holiday, when the window is computed, then it runs to the end of the next work day.
- Citation: Handbook 310 s.1433; 5 U.S.C. 6103(a).
- Source: `server/domain/deadlines.ts:92-130`, `server/domain/deadlines.ts:153-160`; record `qc.holiday_rules` (`settings/rules/snap-qc-procedure.json:78`).
- Test: `test/deadlines.test.ts:101`, `test/deadlines.test.ts:140`.
- Note: SME: the code applies the extension after the late-disposition cut (`server/domain/deadlines.ts:21`). The Handbook does not say which comes first.

### ARB-04 Informal resolution and revised letters

- Priority P0. Confidence High.
- Given informal resolution is under way, when days pass, then the clock keeps running. Given a revised findings letter, then a new full window starts.
- Citation: Handbook 310 s.1410, s.1420.
- Source: `server/domain/disputes.ts`.
- Test: `test/disputes.test.ts:74`.

### ARB-05 Requesting arbitration

- Priority P0. Confidence High.
- Given a dispute, when arbitration is requested, then it needs the director role, a fresh second sign-in step, a reason and a date inside the window. A request after the last day is refused.
- Citation: Handbook 310 s.1422; gate HG-6.
- Source: `server/domain/disputes.ts`.
- Test: `test/disputes.test.ts:144`, `test/disputes.test.ts:188`.

### ARB-06 Who may dispute

- Priority P1. Confidence High.
- Given a case, when a dispute is opened, then the case must be open and cleared, with no other open dispute, and the letter date cannot be in the future.
- Citation: Handbook 310 s.1410.
- Source: `server/domain/disputes.ts`.
- Test: `test/disputes.test.ts:105`.

### ARB-07 Arbitration packet

- Priority P1. Confidence High.
- Given a dispute, when the packet is built, then its checklist follows Handbook s.1421.
- Citation: Handbook 310 s.1421.
- Source: `server/domain/disputes.ts:30-40`.
- Test: `test/disputes.test.ts:297`.

### ARB-08 Arbitrator decision recorded once

- Priority P1. Confidence High.
- Given a request, when the decision is recorded, then it is recorded once and the dispute closes. Closing without arbitration needs the director and a reason.
- Citation: Handbook 310 s.1440.
- Source: `server/domain/disputes.ts`.
- Test: `test/disputes.test.ts:209`, `test/disputes.test.ts:271`.

### ARB-09 State reports a change in sampling procedures tied to a revised required sample size within this many days of effecting it

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.sampling_change_report_days`. Source text: "The State agency does not report a change in sampling procedures associated with a revision in its required sample size within 10 days of effecting the change"
- Citation: 7 CFR 275.3(d)(1)(i)(C).
- Source: record `qc.fed.sampling_change_report_days` (`settings/rules/snap-qc-procedure.json:1985`).
- Test: none.

### ARB-10 Federal active-case validation subsample target at the upper cap (sampling option 275.11(b)(1)(ii))

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.active_subsample_max`. Source text: "31,489 and over n′ = 400"
- Citation: 7 CFR 275.3(d)(1)(i)(A).
- Source: record `qc.fed.active_subsample_max` (`settings/rules/snap-qc-procedure.json:2020`).
- Test: none.

### ARB-11 Federal active-case validation subsample target at the floor (caseload 10,000 and under)

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.active_subsample_floor`. Source text: "10,000 and under n′ = 150"
- Citation: 7 CFR 275.3(d)(1)(i)(A).
- Source: record `qc.fed.active_subsample_floor` (`settings/rules/snap-qc-procedure.json:2055`).
- Test: none.

### ARB-12 Federal active subsample, option (b)(1)(ii), caseload 10,001 to 31,488: n' = slope*N + intercept

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.active_subsample_ii_formula`. Source text: "10,001 to 31,488 n′ = .011634 N + 33.66"
- Citation: 7 CFR 275.3(d)(1)(i)(A).
- Source: record `qc.fed.active_subsample_ii_formula` (`settings/rules/snap-qc-procedure.json:2090`).
- Test: none.

### ARB-13 Federal active subsample, option (b)(1)(iii): cap 400 at N 60,000 and over; n' = .005 N + 100 for 10,001 to 59,999; 150 at 10,000 and under

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.active_subsample_iii_formula`. Source text: "10,001 to 59,999 n′ = .005 N + 100"
- Citation: 7 CFR 275.3(d)(1)(i)(B).
- Source: record `qc.fed.active_subsample_iii_formula` (`settings/rules/snap-qc-procedure.json:2130`).
- Test: none.

### ARB-14 Federal negative-case validation subsample: 160 at N 5,000 and over; n' = .0188 N + 65.7 for 501 to 4,999; 75 under 500

- Priority P0. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.negative_subsample_formula`. Source text: "501 to 4,999 n′ = .0188 N + 65.7"
- Citation: 7 CFR 275.3(d)(3)(i).
- Source: record `qc.fed.negative_subsample_formula` (`settings/rules/snap-qc-procedure.json:2173`).
- Test: none.

### ARB-15 Case review and arbitration of all difference cases complete by this date after the fiscal year ends (month-day)

- Priority P1. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.rate.case_review_arbitration_done_by`. Source text: "The case review process and the arbitration of all difference cases shall be completed by May 31 following the end of the fiscal year."
- Citation: 7 CFR 275.23(c).
- Source: record `qc.rate.case_review_arbitration_done_by` (`settings/rules/snap-qc-liability.json:741`).
- Test: none.

## Error prediction guardrails

### GRD-01 A missing input gives "unavailable", never zero

- Priority P0. Confidence High.
- Given a case with no rent figure, when the Extra check list scores it, then only the features that need rent are unavailable, the result names the missing field, and nothing is read as zero or "low".
- Citation: OMB M-25-21 (see `docs/M-25-21_DETERMINATION.md`).
- Source: `server/domain/second_look_features.ts:5-20`; `server/domain/second_look_service.ts:349-432`.
- Test: `test/second_look_features.test.ts:166-219`, `test/second_look_service.test.ts:62`, `test/second_look_service.test.ts:263`.

### GRD-02 Cases the list was not built for are not scored

- Priority P0. Confidence High.
- Given a negative case, unreadable case data, a figure the computation refuses, or a program other than SNAP, when the list runs, then the result is "unavailable" with a reason.
- Citation: OMB M-25-21.
- Source: `server/domain/second_look_service.ts:358-378`.
- Test: `test/second_look_service.test.ts:276`, `test/second_look_service.test.ts:316`.

### GRD-03 The list cannot reach the sample

- Priority P0. Confidence High.
- Given any scoring run, when it finishes, then sample frames, plans, the drawn list and cases are unchanged. Sampled cases stay off the daily flag list for a window of at least 12 months.
- Citation: 7 CFR 275.11 (probability sampling).
- Source: `server/domain/second_look_service.ts:202-205`; `server/domain/sample_wall.ts`.
- Test: `test/second_look_service.test.ts:415`, `test/second_look_service.test.ts:450`, `test/qa_flags_sample_wall.test.ts:21-121`.

### GRD-04 A person makes every adverse decision

- Priority P0. Confidence High.
- Given any human gate, when settings load, then a gate with `systemMayDecide` true, or one whose role is not a human role, stops the server from starting.
- Citation: OMB M-25-21; agency human gates HG-1 to HG-14.
- Source: `server/config.ts:563-571`; `settings/policy/base.json:490-600`.
- Test: `test/policy.test.ts:236`, `test/policy.test.ts:515`, `test/auth.test.ts:356`.

### GRD-05 A model suggestion waits for a person

- Priority P0. Confidence High.
- Given a flagged sampled case, when the list runs, then one suggestion opens for its reviewer, the case cannot pass determination until that reviewer decides with a reason, and an accepted suggestion still writes no finding.
- Citation: gate HG-2.
- Source: `server/domain/second_look_service.ts:250-300`.
- Test: `test/second_look_service.test.ts:105`, `test/second_look_service.test.ts:192`, `test/second_look_service.test.ts:219`, `test/findings.verify.test.ts:41`.

### GRD-06 Prediction records are append-only

- Priority P0. Confidence High.
- Given a stored prediction, when anyone updates, deletes or truncates it, then the database refuses, and every run is audited with model and list digest.
- Citation: OMB M-25-21.
- Source: `server/domain/second_look_service.ts:255-290`.
- Test: `test/second_look_service.test.ts:238`, `test/second_look_service.test.ts:387`.

### GRD-07 Forecast says when evidence is weak or missing

- Priority P1. Confidence High.
- Given months with no finished reviews, when the next-month rate is forecast, then the rate is empty, and every rate shows how many cases stand behind it.
- Citation: none (platform rule X-16.7).
- Source: `server/domain/error_rate_forecast.ts:36-42`, `server/domain/error_rate_forecast.ts:90-120`.
- Test: `test/ml_modules.test.ts:49`.

### GRD-08 Model approval binds the model version and the code digest

- Priority P0. Confidence High.
- Given a model is approved, when it is approved, activated or loaded, then the approval records its version and the SHA-256 digest of its code, and each later step compares both against the approval. A step with no digest is refused.
- Citation: OMB M-25-21; NIST AI 100-1; FNA "Use of Advanced Automation in SNAP" memo (2025-02-24).
- Source: `settings/sources/omb-m-25-21.txt`, `settings/sources/nist-ai-100-1.txt` and `settings/sources/fna-snap-advanced-automation-memo-2025-02-24.txt` (on branch `harvest-build`).
- Code: the scoring code is the files in `SCORING_CODE_FILES` (`server/domain/second_look_rules.ts:340`), hashed in that order by `scoringCodeSha256` (`:350`). Publish writes it to the manifest as `learned[file].codeSha256` (`server/domain/second_look_publish.ts:82`, `:105`). The delivered Giannella lists carry it as the manifest's own `codeSha256` (`settings/screening/giannella-snap-qc/MANIFEST.json`). Load, proposal and approval refuse a list whose manifest digest is missing or differs from the running code (`checkCode`, `server/domain/second_look_rules.ts:384`, called at `:472`; `server/domain/second_look_settings.ts:235`, `:520`). The approval rests on evidence that records both the model version, the list's file digest (`second_look_evidence.rules_sha256`, `server/db/schema.sql:1699`), and the code digest (`second_look_evidence.code_sha256`, `:1701`), both NOT NULL. Evidence prepare stores the running code's digest (`server/domain/second_look_evidence.ts:486`, `:493`). Proposal and approval refuse evidence whose list digest or code digest differs (`checkScored`, `server/domain/second_look_settings.ts:181`, called at `:268`, `:525`), and so does each month run (`server/domain/second_look_service.ts:953`, `:963`).
- Test: `test/second_look_learned_end_to_end.test.ts:213`, `:230`, `:286`, `:358` (list digest at proposal, approval and run), `:545`, `:633` (evidence records both digests; evidence with no code digest cannot be stored), `:680` (code digest at proposal, approval and run); `test/second_look_rules.test.ts:102`, `:113`.
- Note: JAWN reference: `jawnarch` `origin/replit-current-2026-11-07`, `artifacts/jawn-quality-control/source/services/qcModelConfig.service.ts:183-186` at `e179302bb`. It skips the digest check when no digest is passed. The port requires the digest.

### GRD-09 A model whose version or digest differs is not loaded

- Priority P0. Confidence High.
- Given an approved model, when its version or code digest at load differs from the approval, then the model is not loaded and its scores show as "unavailable" with the reason.
- Citation: OMB M-25-21; NIST AI 100-1; FNA "Use of Advanced Automation in SNAP" memo (2025-02-24).
- Source: `settings/sources/omb-m-25-21.txt`, `settings/sources/nist-ai-100-1.txt` and `settings/sources/fna-snap-advanced-automation-memo-2025-02-24.txt` (on branch `harvest-build`).
- Code: a learned or delivered list whose manifest code digest differs from the running code is not loaded (`server/domain/second_look_rules.ts:384`, `:472`). A month run is refused with `bad_list` when the list does not load, and with `list_changed` when the list's digest or the running code's digest is not the one its approval evidence recorded (`server/domain/second_look_service.ts:913-973`). A refused run records every case of the month as `unavailable` with that code as `second_look_predictions.unavailable_reason`, under the approved digest, then reports the refusal (`refuse`, `:980-1020`). The case page reads those rows (`history`, `GET /api/second-look/cases/:id`) and shows each reason in plain words with what to do (`portal/pages/second_look_case_panel.tsx`, `UNAVAILABLE_WORDS`). The run list counts them as unavailable.
- Test: `test/second_look_learned_end_to_end.test.ts:230`, `:358` (list digest, `list_changed`), `:545` (manifest code digest, `bad_list`), `:680` (approved code digest, `list_changed`); `test/second_look_rules.test.ts:113`; `test/second_look_service.test.ts:465` (every reason has plain words on the case page).
- Note: Same JAWN reference as GRD-08. A load with no digest is refused.

## Consent and disclosure of income data (7 CFR 272.1(c); 26 CFR 301.7216-3; Rev. Proc. 2013-14)

The owner chose on 2026-11-08 to use the IRS use and disclosure wording for income consents. Consents are kept in the table `income_consents` (`server/db/schema.sql`). Its columns `purpose`, `recipient`, `kind` and `wording` do not exist yet.

### CON-01 A consent is either a use or a disclosure, never both

- Priority P0. Confidence Low.
- Given a consent is recorded, when it is saved, then `income_consents.kind` is `use` or `disclose`, one per consent. One document cannot authorize both a use and a disclosure.
- Citation: 26 CFR 301.7216-3(c)(1); Rev. Proc. 2013-14 section 5.04; 7 CFR 272.1(c).
- Source: `settings/sources/irs-rev-proc-2013-14.txt` (on branch `harvest-build`); `settings/sources/ecfr-7cfr-272.txt`.
- Test: none.

### CON-02 A consent records its purpose and its recipient

- Priority P0. Confidence Low.
- Given a consent is recorded, when it is saved, then it is refused unless `income_consents.purpose` and `income_consents.recipient` are filled.
- Citation: 26 CFR 301.7216-3(a)(3)(i)(B); Rev. Proc. 2013-14 section 5.04; 7 CFR 272.1(c).
- Source: `settings/sources/irs-rev-proc-2013-14.txt` (on branch `harvest-build`); `settings/sources/ecfr-7cfr-272.txt`.
- Test: none.

### CON-03 A consent runs out after the day it was given

- Priority P0. Confidence Low.
- Given a consent with an end date, when it is saved, then `expires_on` must be after `given_on`.
- Citation: Rev. Proc. 2013-14 section 5.04; 7 CFR 272.1(c).
- Source: `settings/sources/irs-rev-proc-2013-14.txt` (on branch `harvest-build`). Today `server/domain/employer_verification.ts:241` refuses only an end date before the given date, so an end date equal to it is accepted.
- Test: none.

### CON-04 The exact wording shown is kept on the consent

- Priority P0. Confidence Low.
- Given a person gives consent, when it is saved, then the exact words shown to the person are stored in `income_consents.wording`.
- Citation: Rev. Proc. 2013-14 section 5.04; 7 CFR 272.1(c).
- Source: `settings/sources/irs-rev-proc-2013-14.txt` (on branch `harvest-build`).
- Test: none.

### CON-05 An employer request needs a consent that is in force

- Priority P0. Confidence Medium.
- Given a consent that was withdrawn or has run out, when a reviewer asks the employer for income, then the request is refused with 409 `no_consent`, and the message says to record a new consent.
- Citation: 7 CFR 272.1(c).
- Source: `server/domain/employer_verification.ts:139-150`.
- Test: none.

### CON-06 IRS or SSA income is blocked until the agency confirms its handling rules

- Priority P0. Confidence High.
- Given the agency has not confirmed how IRS and SSA data is handled, when anyone enters or loads income from the IRS or SSA, then it is refused with 409 `restricted_off`.
- Citation: 7 CFR 272.1(c); 26 CFR 301.7216-3.
- Source: `server/domain/income.ts:213`.
- Test: `test/income.verify.test.ts:295`.

## Outside the requested groups: management evaluation (7 CFR 275.5 to 275.9, 275.20) and the ended bonuses (7 CFR 275.24)

### OTH-01 State ME review schedule is due to the FNA regional office this many days before the next review year

- Priority P2. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.me_schedule.submit_days_before`. Source text: "shall submit its review schedule to the appropriate FNS regional office at least 60 days prior to the beginning of the next year's review period"
- Citation: 7 CFR 275.20(a).
- Source: record `qc.me_schedule.submit_days_before` (`settings/rules/snap-qc-procedure.json:637`).
- Test: none.

### OTH-02 FNA notifies State agencies of minimum program areas to be reviewed at least this many days before the review year

- Priority P2. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fns_notice_target_areas_days`. Source text: "FNS will notify State agencies of the minimum program areas to be reviewed at least 90 days before the beginning of each annual review period"
- Citation: 7 CFR 275.8(a).
- Source: record `qc.fns_notice_target_areas_days` (`settings/rules/snap-qc-procedure.json:707`).
- Test: none.

### OTH-03 FNA reviews each State management evaluation system at least this often (months)

- Priority P2. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.me_review_interval_months`. Source text: "FNS will review each State agency's management evaluation system on a biennial basis"
- Citation: 7 CFR 275.3(b).
- Source: record `qc.fed.me_review_interval_months` (`settings/rules/snap-qc-procedure.json:1915`).
- Test: none.

### OTH-04 FNA conducts a management evaluation of at least this many State QC systems annually, to the maximum extent practicable

- Priority P2. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.fed.qc_system_me_min_per_year`. Source text: "FNS will conduct a management evaluation (ME) of at least two State Quality Control systems annually"
- Citation: 7 CFR 275.3(c).
- Source: record `qc.fed.qc_system_me_min_per_year` (`settings/rules/snap-qc-procedure.json:1950`).
- Test: none.

### OTH-05 ME review frequency by project area size: large every 1 year, medium every 2, small every 3 (unless FNA approves an alternate schedule)

- Priority P2. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.me.review_interval_years`. Source text: "once every year for large project areas, once every two years for medium project areas, and once every three years for small project areas"
- Citation: 7 CFR 275.5(b)(1).
- Source: record `qc.me.review_interval_years` (`settings/rules/snap-qc-procedure.json:3104`).
- Test: none.

### OTH-06 Under any approved alternate ME schedule every project area is reviewed at least this often (years)

- Priority P2. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.me.alt_schedule_max_years`. Source text: "In any alternate schedule, each project area must be reviewed at least once every three years."
- Citation: 7 CFR 275.5(b)(2).
- Source: record `qc.me.alt_schedule_max_years` (`settings/rules/snap-qc-procedure.json:3143`).
- Test: none.

### OTH-07 State agency establishes its plan schedule for reviewing national target areas within this many days

- Priority P2. Confidence Low.
- Given a case, plan or fiscal year inside the record's effective dates, when the platform needs this value, then it uses the value in `qc.me.target_area_plan_schedule_days`. Source text: "State agencies have 60 days in which to establish a plan schedule for such reviews."
- Citation: 7 CFR 275.8(a).
- Source: record `qc.me.target_area_plan_schedule_days` (`settings/rules/snap-qc-procedure.json:3178`).
- Test: none.

### OTH-08 Management unit: when it may be proposed to FNA

- Priority P2. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.me.management_unit_approvable` decides it. Source text: "establishment of management units solely for the purpose of reducing the frequency of review will not be approved by FNS"
- Citation: 7 CFR 275.6.
- Source: record `qc.me.management_unit_approvable` (`settings/rules/snap-qc-procedure.json:3213`).
- Test: none.

### OTH-09 Project areas with a significant influx of migratory workers are monitored during migrations, with contact to local migrant councils or advocacy organizations

- Priority P2. Confidence Low.
- Given the facts the source names, when a review reaches this check, then the test in `qc.me.migrant_monitoring_required` decides it. Source text: "State agencies shall also establish a system for monitoring those project areas' operations which experience a significant influx of migratory workers during such ..."
- Citation: 7 CFR 275.5(b)(4).
- Source: record `qc.me.migrant_monitoring_required` (`settings/rules/snap-qc-procedure.json:3271`).
- Test: none.

### OTH-10 ME review plan: required content

- Priority P2. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.me.review_plan_complete` lists. Source text: "State agencies shall develop a review plan prior to each ME review."
- Citation: 7 CFR 275.9(b)(1).
- Source: record `qc.me.review_plan_complete` (`settings/rules/snap-qc-procedure.json:3330`).
- Test: none.

### OTH-11 ME review worksheet records, per sub-unit, requirements reviewed, method, deficiencies and causes, records sampled with selection method and share not subject to review, and extent of deficiency

- Priority P2. Confidence Low.
- Given an item of this kind, when it is checked, then it is refused unless it holds what `qc.me.worksheet_complete` lists. Source text: "State agencies shall use a review worksheet to record all review findings."
- Citation: 7 CFR 275.9(d)(1).
- Source: record `qc.me.worksheet_complete` (`settings/rules/snap-qc-procedure.json:3391`).
- Test: none.

### OTH-12 to OTH-26 High performance bonuses ended after fiscal year 2017

- Removed ids: OTH-12, OTH-13, OTH-14, OTH-15, OTH-16, OTH-17, OTH-18, OTH-19, OTH-20, OTH-21, OTH-22, OTH-23, OTH-24, OTH-25, OTH-26. Each named one `qc.bonus.*` record from 7 CFR 275.24.
- P.L. 115-334 section 4013(d) limits the bonus payments in 7 U.S.C. 2025(d)(2) to "through fiscal year 2017" and adds 7 U.S.C. 2025(d)(6)(B): "The Secretary shall not award performance bonus payments to State agencies in fiscal year 2019 for fiscal year 2018 performance." Read 2026-11-08 at congress.gov (`PLAW-115publ334.htm`).
- 7 U.S.C. 2025(d)(2) is headed "Fiscal years 2005 through 2017". Paragraph (d)(6) asks for new performance criteria from fiscal year 2018 and sets no bonus. Read 2026-11-08 at govinfo (`USCODE-2023-title7`, section 2025).
- 7 CFR 275.24 is still in the eCFR (last amended 2016-12-22), but the statute ended the payments it describes.
- The owner chose to remove repealed bonus rules. The 15 `qc.bonus.*` records are gone from `settings/rules/snap-qc-liability.json`.
