# JAWN SNAP rules: qc-lifecycle (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### L-001 QC review lifecycle (status field `qcReviews.reviewStatus`)
**Category:** State transition
**Priority:** P0
**Source:** `qcCaseReview.service.ts:290`, `qcCaseReview.service.ts:325`, `qcCaseReview.service.ts:721`, `qcSupervisor.routes.ts:219-225`, `qcSupervisor.routes.ts:324`, `lapseRisk.routes.ts:88`
**Plain English:** A sampled case enters QC as `selected`. A supervisor can move it to `supervisor_approved`. Code elsewhere also expects `pending_supervisor_review`, `completed`, and a display-only `In Progress`.
**Specification:**
```
Given a case sampled for sample month 03/2026
When createQCReview runs
Then a row is inserted with reviewStatus='selected', reviewNumber='QC-<caseId>-032026', assignedReviewerId=<creator>, and a 'create' audit row citing 7 CFR 275.11

Given a review with no stored row
When getQCReview is called
Then it returns a synthetic review with reviewStatus='In Progress', snapResult='SNAP Positive', isComplete=false (the row is not persisted)

Given a review row with a null status
When it is read
Then it defaults to 'In Progress'
```
**Parameters:** status vocabulary seen: `selected`, `pending_supervisor_review`, `supervisor_approved`, `completed`, `In Progress`, `pending_hitl_review` (`lapseRisk.routes.ts:88`). The `reviewNumber` format is `QC-{caseId}-{MMYYYY}`.
**Edge cases handled:** `getQCReview` is idempotent per (caseId, sampleMonth). Audit logging is skipped when persistent logging is off (`qcCaseReview.service.ts:1009`).
**Suspected defect:**
1. No code in the assigned files ever writes `pending_supervisor_review`. Creation writes `selected` and the supervisor route writes `supervisor_approved`. Nothing writes `completed` either. `sampling-status` counts both, so `pendingAuthorization` is probably always 0 unless another file does the write. Grep found only the three files listed above.
2. `saveQCReview` (`:771`) generates a fresh `uuidv4()` for `reviewId` on every call. It never updates `qcReviews`, so it only writes an audit row against an ID that points to no review. `reviewData.caseId ? uuidv4() : uuidv4()` is a no-op ternary. Status, `isComplete` and findings are never persisted.
3. The status strings mix snake_case and Title Case.
4. No transition guard exists. See L-002.

**Confidence:** Medium
**SME question:** What is the full status vocabulary and legal transition graph for a QC review (selected, in progress, pending supervisor review, approved, completed, reopened or disputed)?

---

### L-002 Supervisor authorization of a sampled case
**Category:** State transition / authorization
**Priority:** P0
**Source:** `qcSupervisor.routes.ts:27-32`, `qcSupervisor.routes.ts:293-359`
**Plain English:** A supervisor authorizes each sampled case before it counts toward the FNS-810/811 error-rate calculation. Authorization stamps the supervisor and the time.
**Specification:**
```
Given review R in tenant T in any status (including 'selected' or already 'completed')
When a qc_supervisor, supervisor, program_admin or jurisdiction_admin POSTs /sampling-authorize/R
Then reviewStatus='supervisor_approved', supervisorId=<user id, or 'unknown'>, updatedAt=now; HTTP 200

Given R does not exist in the caller's tenant
Then HTTP 404

Given a caller whose tenantId is null
Then the tenant filter is dropped and any review ID can be updated
```
**Parameters:** allowed roles are the four listed above. `notes` is validated at max 2000 characters.
**Edge cases handled:** a 404 is returned for a cross-tenant ID.
**Suspected defect:**
1. There is no precondition on current status. A `selected` review can skip the review stages. A `completed` review can be downgraded to `supervisor_approved`. Re-approval is silently allowed.
2. There is no separation check between the reviewer (`assignedReviewerId`) and the supervisor, despite the header citing "organizational independence".
3. The `notes` field is parsed but never stored.
4. The audit table `qcAuditLog` is not written on authorization, although the comment claims a "7-year audit trail required by 7 CFR 275.24".
5. A null `tenantId` removes tenant scoping (`:312-318`). That is a cross-tenant write risk.
6. `supervisorId` falls back to the string `'unknown'`.

**Confidence:** Medium
**SME question:** Must the supervisor differ from the reviewer? Which statuses may legally be authorized? Is the 7-year retention cite (7 CFR 275.24) verified?

---

### L-003 115-day FNS review window
**Category:** Policy / deadline
**Priority:** P0
**Source:** `qcSupervisor.routes.ts:37-38`, `qcSupervisor.routes.ts:234-249`
**Plain English:** The dashboard shows how many days remain in a 115-day window. The code starts the window on the first day of the current calendar month.
**Specification:**
```
Given today is 2026-10-10 (local server time)
When /sampling-status is called
Then monthStart=2026-10-01; windowEnd=2026-10-01+115d=2027-01-24; daysRemaining=ceil((windowEnd-now)/86,400,000)=107; regulatoryDeadline='Jan 24, 2027'
Past the end, daysRemaining is clamped to 0.
```
**Parameters:** `FNS_REVIEW_WINDOW_DAYS=115`, hardcoded. The window anchor is the calendar month start. The computation uses server-local time, not UTC.
**Suspected defect:**
1. The anchor is the wrong date. The 115-day period in 7 CFR 275.21 runs from the end of the sample month to the date the case disposition is reported, on a per-case basis. A moving "first of this month" anchor means every day of the current month reports a deadline relative to the same date.
2. The window is not tied to each review's own `sampleMonth`. Two comments cite different authorities for the same 115 days: 7 CFR 275.11 (`:11`, `:38`; wrong, the 115-day window is in 7 CFR 275.21) and Handbook 310 section 190 (`:99`).
3. `Math.ceil` plus local time makes the result time-zone dependent (`toLocaleDateString` is also locale and TZ bound).
4. The window ignores `fiscalYear`, so `?fiscalYear=2024` still shows today's window.

**Confidence:** Low
**SME question:** What is the start event and end event of the 115-day clock, per case? Is it the sample month end, and is the day counted calendar or business?

---

### L-004 Sampling target of 60
**Category:** Policy / threshold
**Priority:** P0
**Source:** `qcSupervisor.routes.ts:34-35`, `qcSupervisor.routes.ts:211-231`
**Plain English:** Completion is measured against a fixed minimum of 60 authorized reviews.
**Specification:**
```
Given 45 reviews with status 'supervisor_approved' or 'completed' and 10 'pending_supervisor_review' in FFY 2026
When /sampling-status?fiscalYear=2026 is called
Then sampledThisMonth=55 (all statuses), authorized=45, pendingAuthorization=10, completionRate=min(1,45/60)=0.75
```
**Parameters:** `FNS_MIN_SAMPLE_SIZE=60`.
**Suspected defect:**
1. The sample size is hardcoded. Federal QC sample sizes depend on state caseload (about 300 to 1,200 or more per year for active cases) and are set per state. A fixed 60 is not a federal figure I can verify.
2. The field `sampledThisMonth` actually counts the whole fiscal year, not one month.
3. `rawFY` defaults to `getFullYear()` (calendar year), which conflicts with L-005's fiscal-year rule.
4. The count of all statuses includes any `rejected` or `dropped` reviews.

**Confidence:** Low
**SME question:** What is the required sample size per state, and does it come from the FNS-approved sampling plan?

---

### L-005 Federal fiscal year assignment
**Category:** Calculation / policy
**Priority:** P0
**Source:** `qcCaseReview.service.ts:703-705`
**Plain English:** A review belongs to the federal fiscal year that runs October to September.
**Specification:**
```
Given a review created on 2026-10-05 (month index 9)
When createQCReview runs
Then federalFiscalYear=2027

Given a review created on 2026-09-30
Then federalFiscalYear=2026
```
**Parameters:** the cutoff is month index >= 9 (October).
**Edge cases handled:** server-local month, no time-zone handling.
**Suspected defect:** the FFY is derived from the creation date, not from the sample month. A September 2026 sample reviewed in October 2026 is filed under FFY 2027, which is wrong for error-rate reporting. QC fiscal year is by sample month. The `sampling-status` default (`:183`) uses the calendar year, which is inconsistent with this rule.
**Confidence:** High (the logic is explicit). The defect is a policy question: SME to confirm FFY follows sample month.

---

### L-008 Sample-month policy as-of date
**Category:** Effective-date logic
**Priority:** P0
**Source:** `qcCaseReview.service.ts:163-185`
**Plain English:** Benefit parameters used in a QC review are those in effect on the first day of the sample month.
**Specification:**
```
Given sampleMonth '10/2026'
When policy parameters are fetched
Then asOfDate='2026-10-01', timeZone='UTC'
Given '13/2026' or '2026-10'
Then an error POLICY_AS_OF_INVALID is thrown
Given '3/2026'
Then '2026-03-01'
```
**Parameters:** format `MM/YYYY`.
**Suspected defect:** none in the lookup itself. `getQCReview` stores `sampleMonth` as supplied, with no check that it is not in the future, so only the month format is validated. The FPL lookup (`getSNAPIncomeLimits(householdSize)` at `:374`) takes no as-of date, so the income limit is not time-travelled while the allotment is. In a review of a prior fiscal year it can mix two years of parameters. `getIncomeEntriesWithPriorMonths` computes prior months (`_getPriorMonth`) but never uses them, so `priorMonth1..3` stay null for real data.
**Confidence:** High for the as-of rule; the gap is a defect.

---

### L-009 NSTR supervisor approval queue
**Category:** State transition / eligibility
**Priority:** P0
**Source:** `qcSupervisor.routes.ts:48-94`
**Plain English:** Supervisors must approve every NSTR (not subject to review) classification before the case is excluded from the error rate. The queue lists pending items.
**Specification:**
```
Given 40 PQA queue items with status 'pending' (first 25 fetched), 12 flagged nstrPending=true or rootCause containing 'nstr' or predictedErrorType='nstr_classification'
When /nstr-pending is called
Then at most 10 are returned, each with status 'pending_supervisor' and attemptCount from metadata.contactAttempts (default 0)
```
**Parameters:** `limit` 25 fetched, 10 returned.
**Suspected defect:**
1. Filtering happens after truncation to 25. NSTR items beyond the first 25 pending are never shown, and `count` equals the displayed number (max 10), so it understates the backlog.
2. There is no approve or reject endpoint for NSTR in this file. The only mutation is `sampling-authorize`, so the stated rule "supervisor must approve NSTR before exclusion" is not enforced in this code.
3. The substring match `includes('nstr')` could match unrelated text.
4. `contactAttempts` is exposed, but there is no minimum attempt threshold (Handbook 310 requires documented attempts for a not-completed outcome).

**Confidence:** Low
**SME question:** What are the NSTR rule and the contact-attempt minimum, and where is the approval transition meant to live?

---

### L-010 Supervisor sign-off queue and overdue hours
**Category:** Deadline / display
**Priority:** P1
**Source:** `qcSupervisor.routes.ts:103-156`
**Plain English:** Completed reviews without sign-off appear with the hours past their FNS-310 deadline.
**Specification:**
```
Given a pending item with reviewNotes set, correctedAt empty, fns310Deadline 2026-10-08T00:00Z and now 2026-10-10T12:00Z
Then overdueHours=round(60h)=60, findingStatus='error_found' if errorAmount>0 else 'no_error'
Given no deadline or deadline in the future
Then overdueHours=null
```
**Parameters:** limit 50 fetched, 10 returned, rounded to hours.
**Suspected defect:**
1. The queue is defined as `reviewNotes && !correctedAt`. That tests the PER/PQA queue, not `qcReviews.reviewStatus`. It can disagree with `sampling-status` counts.
2. `fns310Deadline` is read from the queue item and is not computed here, so the rule that creates it is not in these files.
3. The "error_found" label depends on `errorAmount > 0` with no variance tolerance (see L-006).

**Confidence:** Medium
**SME question:** Where is `fns310Deadline` set, and what is its formula?

---
