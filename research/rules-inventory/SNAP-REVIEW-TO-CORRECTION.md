# SNAP review-to-correction test fixture

**Test-fixture result:** In one generated active-review test case, QC expected
**$298.00** for October 2025. The case recorded a **$198.00 agency
authorization**; the fixture payment record separately showed **$198.00
originally issued**. After a
**$100.00 supplemental issuance**, the recorded total matched the frozen
expectation. Authorized staff confirmed the correction and separately marked the
hearing order carried out.

**Scope:** This verifies application behavior with generated test records only.
Task 69 does not seek or use real case records, payment data, or production data.

## Source and case evidence

- Follow `productWorkflows[0].verifiedRulePath` in the
  [portfolio analytics roadmap](../../analysis/jawnarch/harvest/portfolio-analytics-roadmap.json).
  The saved register occurrence
  `43be293dc38b0cb0a5ad13a992b29f791b5386c62be3666e0960bdbc5c00f69a`
  points to `/records/0/record` in the
  [recovered QC rule body](../rules-mining/recovered-jawnarch/qc-platform/rules-001.json).
  Its rule identity, scope, dates, unit, expression, declared inputs, citation
  and snippet hash match `qc.amount` in the
  [local SNAP seed](../../settings/rules/snap.json).
- The reviewer completed the workbook and a different supervisor cleared the
  case. Frozen round 1 held the input and rule-set hashes, FNS-380-1 Item 8
  underissuance, the `qc.chosen_allot` result of 29,800 cents, and the
  `qc.amount` result of 10,000 cents with its Item 10 citation. The director
  released the review to a local QC upload file through the existing release
  check. The file was not sent to SNAP-QCS.
- The adverse-action notice linked by review number to a household hearing.
  The test checked the pending-benefit amount, refused self-approval of the
  hearing decision, and exercised a reversal with a compliance deadline. A
  separate Regional Office dispute on the same case was resolved informally
  by the director. Neither decision by itself confirmed that payment occurred.

## The only new product connection

Ordinary corrective action plans already link to a case and record who closed
them, but could not compare observed payments with a frozen amount. In
**Corrective actions**, staff can now choose **Verify a SNAP underpayment
correction** when opening a plan for a complete, released active review. The
plan links to the specific frozen round; it does not recalculate it against
current rules or edit it. Existing plan approval and training requirements
remain in force.

To close a tracked plan, an authorized staff member checks the agency payment
record for the sampled month and enters the original and supplemental amounts
and the evidence reference. Missing evidence, an original issuance different
from the frozen authorization, or a total even one cent away from the frozen
expectation leaves the plan open. Closure records the evidence and who
confirmed it in the plan's existing history. It makes no payment, changes no
eligibility decision, and does not mark a hearing order carried out. Ordinary
plans are unchanged and do not display a payment confirmation.

## How it was verified

- [Workflow test using generated records](../../test/snap_payment_correction.test.ts): ran
  the existing review service and authenticated application routes on an
  isolated database. Compared the frozen result, complete case rows, sample
  frame, plan, list, and QC upload file before and after the correction. Also
  checked unauthorized closure, a different agency scope, missing evidence,
  and both kinds of amount mismatch.
- [Signed-in browser test](../../test/snap_payment_correction.browser.ts):
  opened the plan, viewed the cited baseline, rejected a one-cent shortfall,
  confirmed the payment, and reopened history after reload on a narrow
  viewport. Other case and approval steps were fixture setup for this browser
  test, not browser clicks. The separate case-handoff browser test also passed.
- The focused 95-test suite included case findings/history/lines, hearings,
  disputes, corrective actions, sampling, and database migrations.

This exercises one workflow with manually entered fixture evidence. It does not
establish that QC can read a live payment ledger, verify payment provenance
automatically, reconcile other recovery or issuance patterns, or cover every
program, jurisdiction, or historical period.

## Separate overissuance and recovery verification

For October 2025, a separate generated active review froze a **$398.00 agency
authorization**, a **$298.00 QC expectation**, and **$100.00 overissuance**.
The agency record separately showed $398.00 issued. The workflow accepts a
posted collection or benefit offset only when the agency case number and
benefit month match, the actual original issuance agrees with the frozen
authorization, and exactly $100.00 was applied to that month. It records the
agency claim reference, posting reference, method, amount, and confirming
staff member.

[7 CFR 273.18](https://www.ecfr.gov/current/title-7/section-273.18) distinguishes
establishing a SNAP claim, calculating its amount using benefits actually
received, and collecting it. The QC plan records already-posted evidence for
the sampled month. It does not establish or close an agency claim, apply an
offset, or determine whether a different amount is properly collectible.

The [recovery workflow test](../../test/snap_overpayment_recovery.test.ts)
checks that absent, pending, mismatched, or unauthorized evidence cannot close
the plan or produce a closure entry. It compares the frozen result, case and
sample records, released upload, hearing decision and Regional dispute
before and after confirmation. The
[signed-in browser test](../../test/snap_payment_correction.browser.ts) checks
that staff cannot confirm an unverified or one-cent-short offset and can
reopen the verified record after reloading.
