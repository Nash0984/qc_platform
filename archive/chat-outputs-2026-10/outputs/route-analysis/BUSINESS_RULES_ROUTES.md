# Business rules: API route layer (addendum)

24 rule cards (RULE-162 onward) from the 20 route and test files, extracted from executable code; narrative comments were not used as evidence. Authority citations are quoted as written in code unless a card says it was checked against a source.

By category: Validation 11, Calculation 7, Policy 4, Lifecycle 2. Citation checks passed: 24 of 24. Execution evidence is in SECURITY_FINDINGS.md.

| ID | Name | Category | Priority | Source | Confidence |
| --- | --- | --- | --- | --- | --- |
| RULE-162 | Applicant may read or report work hours only for a case in their own household | Validation | P0 | `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:151-162` | High |
| RULE-163 | Self-reported monthly hours: 0 to 744 | Validation | P1 | `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:128-132` | High |
| RULE-164 | Work status response is limited to an allow-list of fields | Validation | P1 | `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:68-98` | High |
| RULE-165 | Combined SNAP work-rule status and Medicaid community-engagement status | Calculation | P0 | `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:421-445` | High |
| RULE-166 | Staff-recorded work hours and exemptions | Validation | P1 | `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:465-485` | Medium |
| RULE-167 | CMS community-engagement compliance rate | Calculation | P0 | `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:141-153` | High |
| RULE-168 | CMS report default reporting period | Calculation | P1 | `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:74-77` | High |
| RULE-169 | Medicaid community-engagement exemption categories | Policy | P0 | `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:238-268` | Medium |
| RULE-170 | CMS report states its statutory authority and deadlines | Policy | P0 | `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:151-167` | Medium |
| RULE-171 | QC supervisor roles and the pending NSTR queue | Validation | P1 | `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:27-67` | High |
| RULE-172 | QC reviews awaiting supervisor sign-off and overdue hours | Calculation | P1 | `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:104-144` | Medium |
| RULE-173 | QC sampling status: sample size, window and fiscal year | Calculation | P0 | `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:181-261` | High |
| RULE-174 | QC supervisor authorization of a sampled review | Lifecycle | P0 | `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:316-342` | Medium |
| RULE-175 | Lapse-risk queue for eligibility workers | Calculation | P1 | `artifacts/jawn-iee/source/api/routes/lapseRisk.routes.ts:59-154` | High |
| RULE-176 | EBT theft claim intake | Validation | P0 | `artifacts/jawn-iee/source/api/routes/ebtTheftClaim.routes.ts:51-63` | High |
| RULE-177 | EBT theft claim timing statements | Policy | P0 | `artifacts/jawn-iee/source/api/routes/ebtTheftClaim.routes.ts:184-187` | Medium |
| RULE-178 | EBT claim access control | Validation | P0 | `artifacts/jawn-iee/source/api/routes/ebtTheftClaim.routes.ts:209-245` | High |
| RULE-179 | RAC Z3 contract: which rules are returned | Lifecycle | P0 | `artifacts/jawn-iee/source/api/routes/racZ3Contract.routes.ts:83-97` | High |
| RULE-180 | Case-data contract: three read operations bound to the key's tenant | Validation | P0 | `artifacts/jawn-iee/source/api/routes/caseDataContract.routes.ts:896-914` | High |
| RULE-181 | Applicant sees only their own determination explanation | Validation | P0 | `artifacts/jawn-iee/source/api/routes/applicantDetermination.routes.ts:45-75` | High |
| RULE-182 | Call-center metrics definitions | Calculation | P1 | `artifacts/jawn-iee/source/api/routes/callCenter.routes.ts:102-124` | High |
| RULE-183 | Lifecycle demo family stage labels | Policy | P2 | `artifacts/jawn-iee/source/api/routes/lifecycleFamilies.routes.ts:44-56` | High |
| RULE-184 | Workforce reassignment and activity logging rules | Validation | P1 | `artifacts/jawn-iee/source/api/routes/workforceIntelligence.routes.ts:27-49` | Medium |
| RULE-185 | Screener saved sessions are paused; public city advisory stays open | Validation | P0 | `artifacts/jawn-iee/source/api/routes/screener.savedSessionAccess.routes.test.ts:173-177` | Medium |

### RULE-162: Applicant may read or report work hours only for a case in their own household
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:151-162`
**Plain English:** An applicant should reach a case's work-requirement status or report hours only for a case in one of their own households.
**Specification:**
```
Given an authenticated applicant and a case id
  When  the applicant has at least one household
  Then  allow only if the case id is among the cases of those households, otherwise HTTP 403
  When  the applicant has NO household
  Then  the check is skipped and the request proceeds
```
**Parameters:** none
**Edge cases handled:** Applies identically to GET /my-status/:caseId and POST /self-report/:caseId.
**Suspected defect:** Fail-open: the ownership check runs only when a household exists. Verified by running the handler: a user with no household read status of case 987654 and wrote 40 hours to it (SEC-01).
**Confidence:** High - Confirm the intended behavior for an applicant without a household (it should be refusal).

### RULE-163: Self-reported monthly hours: 0 to 744
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:128-132`
**Plain English:** Self-reported hours must be a number from 0 to 744 (31 days times 24 hours) with optional notes of up to 2,000 characters.
**Specification:**
```
Given a self-report body
  Then  hours is a number >= 0 and <= 744; notes optional, at most 2000 characters; otherwise HTTP 422
```
**Parameters:** min 0; max 744; notes max 2000
**Edge cases handled:** The staff route /client/:id/hours accepts any non-negative number with no upper bound.
**Suspected defect:** Inconsistent bounds between applicant and staff routes.
**Confidence:** High

### RULE-164: Work status response is limited to an allow-list of fields
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:68-98`
**Plain English:** Only 23 named fields of the work-requirement status may be returned to an applicant.
**Specification:**
```
Given a raw status object
  Then  copy only fields in the allow-list; drop everything else
```
**Parameters:** allow-list includes clientCaseId, exemptionType, currentMonthHours, averageMonthlyHours, complianceStatus, sanctionLevel, swicaWageRecordFound, swicaVerifiedHours, requiredMonthlyHours, hoursDeficit, isExempt, requirementInEffect and others
**Edge cases handled:** Missing keys are simply absent.
**Suspected defect:** The allow-list includes whether a wage record was found and the verified hours, which is income-related information.
**Confidence:** High

### RULE-165: Combined SNAP work-rule status and Medicaid community-engagement status
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:421-445`
**Plain English:** Staff see one status that overlays the Medicaid hours and exemption flags on the SNAP time-limit status.
**Specification:**
```
Given a case
  When  the Medicaid status exists
  Then  currentMonthHours = Medicaid hours (else the SNAP value); requiredMonthlyHours = Medicaid value else 0; hoursDeficit else 0; the age-exempt-cohort, exempt, subject-to-requirement and in-effect flags = Medicaid values else false
```
**Parameters:** defaults: 0, 0, false, false, false, false
**Edge cases handled:** Missing Medicaid status yields zeros and false flags, which reads as 'not subject' and 'not in effect'.
**Suspected defect:** Missing data is displayed as 'not subject to the requirement', not as unknown.
**Confidence:** High - The actual Medicaid work-hours rules are in medicaidWorkHours.service, which was not supplied.

### RULE-166: Staff-recorded work hours and exemptions
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/workRequirement.routes.ts:465-485`
**Plain English:** Staff can record hours for a client and record exemptions; Medicaid exemptions must be one of the known categories.
**Specification:**
```
Given a staff request
  Then  hours must be a number >= 0; a Medicaid exemptionCategory must be in the MedicaidExemptionCategory list, else HTTP 400
```
**Parameters:** hours >= 0 (no maximum)
**Edge cases handled:** The handler validates with a schema and then reads the raw body.
**Suspected defect:** Validate-then-read-raw-body (SEC-07); no upper bound on hours.
**Confidence:** Medium

### RULE-167: CMS community-engagement compliance rate
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:141-153`
**Plain English:** Compliance rate is compliant divided by compliant plus non-compliant, to one decimal place.
**Specification:**
```
Given counts by status
  When  compliant + non-compliant > 0
  Then  rate = round(compliant / (compliant + non-compliant) x 1000) / 10 (a percent)
  Otherwise null
  And   exempt and pending/unknown are excluded from the rate
```
**Parameters:** rounding 0.1
**Edge cases handled:** No denominator gives null.
**Suspected defect:** Pending and unknown enrollees are excluded, so a large unverified group does not lower the rate.
**Confidence:** High - Does CMS define the rate this way?

### RULE-168: CMS report default reporting period
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:74-77`
**Plain English:** When no period is given, the aggregate report covers roughly the last three months.
**Specification:**
```
Given no startMonth
  Then  start = current year - month where month = (m - 2 < 0 ? 12 + m - 2 : m - 2 + 1) for m = zero-based current month
  And   end = current month
```
**Parameters:** three months
**Edge cases handled:** Works for March through December.
**Suspected defect:** Wrong in January and February: the start (for example 2026-10) falls after the end (2026-01), so the default query returns nothing and the year is not rolled back (expression executed).
**Confidence:** High

### RULE-169: Medicaid community-engagement exemption categories
**Category:** Policy
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:238-268`
**Plain English:** The report lists five exemption categories with citations.
**Specification:**
```
Given the exemption breakdown
  Then  categories are: pregnant, disability_verified, full_time_student, caretaker_child_under_6, medically_frail
```
**Parameters:** 5 categories; citations 42 U.S.C. 1396o-1(b) and 42 CFR 440.315 as written
**Edge cases handled:** None.
**Suspected defect:** Does not match how CMS describes the rule in the sources I checked: American Indians and Alaska Natives and certain caregivers are excluded groups, and education at least half time counts as a qualifying activity, not an exemption. The citations are as written in code and not verified.
**Confidence:** Medium - Reconcile this list with the statute and the CMS interim final rule (CMS-2454-IFC).

### RULE-170: CMS report states its statutory authority and deadlines
**Category:** Policy
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/cmsAggregateReporting.routes.ts:151-167`
**Plain English:** Each report carries a statutory citation and two dates.
**Specification:**
```
Given a report
  Then  statutoryAuthority = '42 U.S.C. 1396o-1 as amended by P.L. 119-21 section 4001'; cmsImplementationDeadline = 2026-10-01; requirementEffectiveDate = 2027-01-01
```
**Parameters:** fixed strings
**Edge cases handled:** None.
**Suspected defect:** In the sources I checked, the provision is section 71119 of P.L. 119-21 and states must implement by January 1, 2027; I found no October 1, 2026 deadline. These are hard-coded text.
**Confidence:** Medium - Confirm the citation and what the 2026-10-01 date refers to.

### RULE-171: QC supervisor roles and the pending NSTR queue
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:27-67`
**Plain English:** Only QC supervisors and above see the pending NSTR classification queue.
**Specification:**
```
Given the queue of pending items
  Then  keep an item when metadata.nstrPending is true, or its root cause contains 'nstr', or its predicted type is 'nstr_classification'; show the first 10
```
**Parameters:** roles: qc_supervisor, supervisor, program_admin, jurisdiction_admin; limit 25 fetched, 10 shown
**Edge cases handled:** Unassigned items show 'Unassigned'.
**Suspected defect:** Membership test is by text matching on free-text fields.
**Confidence:** High

### RULE-172: QC reviews awaiting supervisor sign-off and overdue hours
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:104-144`
**Plain English:** Completed reviews with notes and no correction date are listed with how many hours past their deadline they are.
**Specification:**
```
Given pending items
  Then  keep items with reviewNotes and no correctedAt; overdueHours = round((now - fns310Deadline) / 3,600,000) when the deadline has passed
```
**Parameters:** limit 50 fetched, 10 shown
**Edge cases handled:** No deadline gives null.
**Suspected defect:** The fns310 deadline is the 30-day value set when the case was queued (see the QC rule cards), not a regulatory date.
**Confidence:** Medium

### RULE-173: QC sampling status: sample size, window and fiscal year
**Category:** Calculation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:181-261`
**Plain English:** The page shows progress toward a fixed sample of 60 and a 115-day window.
**Specification:**
```
Given a fiscal year (default: the calendar year) and a tenant
  Then  count reviews by status; authorized = supervisor_approved + completed; completionRate = min(1, authorized / 60)
  And   window end = first day of the current month + 115 days; days remaining = ceil((end - now) / 1 day)
```
**Parameters:** sample size 60; window 115 days
**Edge cases handled:** Invalid year gives HTTP 400.
**Suspected defect:** Executed on 2026-10-06: default fiscal year 2026 (FFY 2027 began 2026-10-01); deadline Jan 24, 2027 versus 2027-01-23 for the September sample month under 7 CFR 275.21(b)(2), which counts from the END of the sample month; 7 CFR 275.11(b) sets annual sample sizes by caseload tier, not a fixed 60.
**Confidence:** High - What sample size and window should apply to this state?

### RULE-174: QC supervisor authorization of a sampled review
**Category:** Lifecycle
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/qcSupervisor.routes.ts:316-342`
**Plain English:** A supervisor advances a review from pending to supervisor_approved and the supervisor id is recorded.
**Specification:**
```
Given a review id and a supervisor
  When  the review exists (and belongs to the tenant when the user has one)
  Then  set status supervisor_approved, supervisorId, updatedAt; otherwise HTTP 404
```
**Parameters:** statuses: pending_supervisor_review -> supervisor_approved
**Edge cases handled:** Unknown id returns 404.
**Suspected defect:** When the user has no tenant the tenant condition is dropped (SEC-03). The regulatory basis cited in the comments could not be found in the text of 7 CFR 275.11 I retrieved.
**Confidence:** Medium - Is a per-case supervisor authorization a federal requirement or a state practice?

### RULE-175: Lapse-risk queue for eligibility workers
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/lapseRisk.routes.ts:59-154`
**Plain English:** A worker sees their approved cases expiring in the next 14 days that have no recertification in progress, ranked by predicted churn.
**Specification:**
```
Given a worker
  Then  approved, non-deleted cases assigned to the worker that expire within 14 days, excluding any whose household and program already have a newer case in a pipeline status; at most 50
  And   riskLevel = critical if <= 3 days, high if <= 7, else medium; highRisk when churn score >= 0.6
  And   sort by churn score, then risk level, then days left
```
**Parameters:** window 14 days; thresholds 3 / 7 days; churn 0.6; limit 50
**Edge cases handled:** Missing churn row gives score 0.
**Suspected defect:** One extra query per case for the name and one for churn (N+1).
**Confidence:** High

### RULE-176: EBT theft claim intake
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/ebtTheftClaim.routes.ts:51-63`
**Plain English:** A claim needs a theft type, a date range and a positive amount in cents.
**Specification:**
```
Given a claim
  Then  theftType in {skimming, account_compromise, card_stolen}; dates YYYY-MM-DD with start <= end; amount a positive integer in cents; notes up to 2000 characters; a denial reason needs at least 10 characters
```
**Parameters:** enum of 3; notes 2000; denial reason >= 10
**Edge cases handled:** Invalid input gives HTTP 400.
**Suspected defect:** No check that the theft date is within any authorized replacement period.
**Confidence:** High

### RULE-177: EBT theft claim timing statements
**Category:** Policy
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/ebtTheftClaim.routes.ts:184-187`
**Plain English:** The system tells users a supervisor reviews within 24 hours and cites replacement timing.
**Specification:**
```
Given a filed or approved claim
  Then  message cites '7 CFR 274.6(c)' for a 24-hour review and '7 CFR 274.6(b)' for 10 federal business days; statutory citation '7 CFR 274.6; CAA 2023 section 3'
```
**Parameters:** fixed strings
**Edge cases handled:** None.
**Suspected defect:** Federal authority to replace electronically stolen SNAP benefits expired December 20, 2024 (FNS and several states), so this flow can promise replacement the state is not authorized to give for later thefts; the 24-hour and 10-business-day statements and the citations were not verified.
**Confidence:** Medium - Which claims, if any, may still be approved, and on what authority?

### RULE-178: EBT claim access control
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/ebtTheftClaim.routes.ts:209-245`
**Plain English:** Applicants can see claims only for their own cases; any staff member can see any case's claims.
**Specification:**
```
Given a case id
  When  the user is staff
  Then  allow (no tenant check)
  When  the user is an applicant
  Then  allow only if the case is in one of their households; refuse if they have none
```
**Parameters:** staff roles: 6
**Edge cases handled:** Applicant with no household is refused (HTTP 403).
**Suspected defect:** Staff reads and writes are not scoped to a tenant (SEC-02, executed).
**Confidence:** High

### RULE-179: RAC Z3 contract: which rules are returned
**Category:** Lifecycle
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/racZ3Contract.routes.ts:83-97`
**Plain English:** Another product can read approved, in-force solver rules for a jurisdiction and program, with provenance.
**Specification:**
```
Given jurisdiction, program and an as-of date (default today)
  Then  return rules where representation = 'z3', status = 'approved', effective_date <= as-of and (no expiration or expiration >= as-of), ordered by rule, version
  And   a rule with no solver logic stops the request
```
**Parameters:** contract approval flag and three version headers must match
**Edge cases handled:** Unapproved contract gives HTTP 503; header mismatch gives 412.
**Suspected defect:** None; this is the pattern to keep.
**Confidence:** High

### RULE-180: Case-data contract: three read operations bound to the key's tenant
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/caseDataContract.routes.ts:896-914`
**Plain English:** Another product (QC) reads case outcomes, history or features through one versioned, API-key-protected call.
**Specification:**
```
Given a contract request
  Then  the contract must be approved, headers must match, the request tenant must equal the key's tenant, and each query filters by tenant
  And   operations are fetch_case_outcomes, fetch_case_history, fetch_case_features
```
**Parameters:** 3 operations
**Edge cases handled:** Tables without a tenant column are filtered in memory by case id.
**Suspected defect:** Lifecycle and activity tables have no tenant column (data-model gap).
**Confidence:** High

### RULE-181: Applicant sees only their own determination explanation
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/applicantDetermination.routes.ts:45-75`
**Plain English:** An applicant gets the plain-language proof bullets for their most recent determination only.
**Specification:**
```
Given an authenticated applicant with product authority
  Then  find their non-deleted cases in their tenant by client identifier; return the latest determination's plain-language explanation; none gives null
```
**Parameters:** returns id, case, program, eligibility, explanation, date
**Edge cases handled:** No cases returns null data.
**Suspected defect:** None; this is the pattern to keep.
**Confidence:** High

### RULE-182: Call-center metrics definitions
**Category:** Calculation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/callCenter.routes.ts:102-124`
**Plain English:** First-call resolution, handle time and satisfaction are computed from the rep's logs for the day or period.
**Specification:**
```
Given a rep's logs
  Then  FCR = round(100 x calls with firstCallResolution / calls); average handle time = round(total seconds / calls); satisfaction = mean of non-empty scores to one decimal; transfers = calls with outcome transferred
```
**Parameters:** periods: today, 7 days, 30 days
**Edge cases handled:** No calls gives 0 or null.
**Suspected defect:** Queue depth, wait time, agents and abandonment are hard-coded (SEC-05); appointments are not stored.
**Confidence:** High

### RULE-183: Lifecycle demo family stage labels
**Category:** Policy
**Priority:** P2
**Source:** `artifacts/jawn-iee/source/api/routes/lifecycleFamilies.routes.ts:44-56`
**Plain English:** Ten demo families are labeled by the last four digits of the case number.
**Specification:**
```
Given a case whose number starts LC-
  Then  the stage label comes from a fixed table keyed by the suffix, not from the case's status
```
**Parameters:** 10 families
**Edge cases handled:** Unknown suffixes are skipped.
**Suspected defect:** Labels can contradict the case (SEC-06, executed).
**Confidence:** High

### RULE-184: Workforce reassignment and activity logging rules
**Category:** Validation
**Priority:** P1
**Source:** `artifacts/jawn-iee/source/api/routes/workforceIntelligence.routes.ts:27-49`
**Plain English:** Supervisors can reassign a case with a reason; workers log time on task by section.
**Specification:**
```
Given a reassignment
  Then  case id a positive integer, target worker non-empty, reason 1 to 500 characters
  Given an activity
  Then  section is one of 11 values; duration 0 to 86,400 seconds
```
**Parameters:** reason <= 500; duration <= 86400; 11 sections
**Edge cases handled:** Equity data is withheld with a reason when a segment has too few observations.
**Suspected defect:** Audit of the reassignment is fire-and-forget (SEC-08).
**Confidence:** Medium

### RULE-185: Screener saved sessions are paused; public city advisory stays open
**Category:** Validation
**Priority:** P0
**Source:** `artifacts/jawn-iee/source/api/routes/screener.savedSessionAccess.routes.test.ts:173-177`
**Plain English:** Saving, reading and claiming screener sessions, and the likelihood view, return HTTP 403 for everyone until an authorization review is done.
**Specification:**
```
Given a request to GET session, POST sessions/save, GET likelihood or POST sessions/:id/claim
  Then  HTTP 403 with code SAVED_SESSION_ACCESS_PAUSED before any data access
  And   POST chi-check stays public and returns calculations for 7 programs
```
**Parameters:** 4 paused endpoints; 7 programs
**Edge cases handled:** Asserted by the test file only; the route source was supplied separately.
**Suspected defect:** The pause implies an unresolved access-control problem in saved sessions.
**Confidence:** Medium - What was the authorization problem and what will re-enable the endpoints?

## Rules requiring SME confirmation

- **RULE-162** (Applicant may read or report work hours only for a case in their own h): Confirm the intended behavior for an applicant without a household (it should be refusal).
- **RULE-165** (Combined SNAP work-rule status and Medicaid community-engagement statu): The actual Medicaid work-hours rules are in medicaidWorkHours.service, which was not supplied.
- **RULE-166** (Staff-recorded work hours and exemptions): Confidence Medium
- **RULE-167** (CMS community-engagement compliance rate): Does CMS define the rate this way?
- **RULE-169** (Medicaid community-engagement exemption categories): Reconcile this list with the statute and the CMS interim final rule (CMS-2454-IFC).
- **RULE-170** (CMS report states its statutory authority and deadlines): Confirm the citation and what the 2026-10-01 date refers to.
- **RULE-172** (QC reviews awaiting supervisor sign-off and overdue hours): Confidence Medium
- **RULE-173** (QC sampling status: sample size, window and fiscal year): What sample size and window should apply to this state?
- **RULE-174** (QC supervisor authorization of a sampled review): Is a per-case supervisor authorization a federal requirement or a state practice?
- **RULE-177** (EBT theft claim timing statements): Which claims, if any, may still be approved, and on what authority?
- **RULE-184** (Workforce reassignment and activity logging rules): Confidence Medium
- **RULE-185** (Screener saved sessions are paused; public city advisory stays open): What was the authorization problem and what will re-enable the endpoints?
