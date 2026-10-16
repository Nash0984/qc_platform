# Security findings: 20 route and test files

Scope: 16 route files and 4 test files supplied on 2026-10-06 (about 400 KB). Method: syntax-tree inventory of every endpoint, then reading and running the real handlers against fake stores for the High and Medium findings. Findings supported only by a comment were dropped.

**Summary:** 9 findings (3 High, 5 Medium, 1 needs mount-level evidence). 14 execution checks, all confirmed. Automated heuristics produced 15 'logs an error but answers success' candidates and 18 'tenant filter disappears' candidates; I narrowed them by reading code, and only items confirmed by reading or running appear below (for example lapseRisk was a false positive: it returns 500). The unreviewed candidates are not claimed. Secrets: 0 literal credentials found. Instruction-shaped text in source: 0. Dependency scan: not applicable (no manifest in this batch).

| ID | Severity | CWE | Finding | Location | Evidence |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | High | CWE-639 (IDOR) / CWE-285 | Applicant work-requirement routes skip the ownership check for any user who has no household | `workRequirement.routes.ts:153-163; workRequirement.routes.ts:229-238` | EXEC (H-01a, H-01b, H-01c) |
| SEC-02 | High | CWE-863 / CWE-639 | EBT theft claims: staff of any tenant can read, file and resolve claims by id; the data calls take no tenant | `ebtTheftClaim.routes.ts:247-249; ebtTheftClaim.routes.ts:304-316` | EXEC for the read (H-02b); static for approve, deny, replace |
| SEC-03 | High | CWE-639 / CWE-284 | Tenant filter silently disappears when the caller's tenant is null (CMS report, QC sampling status, QC sampling authorization) | `cmsAggregateReporting.routes.ts:94-95; qcSupervisor.routes.ts:206-207; qcSupervisor.routes.ts:317-320` | EXEC for the report (H-03c); static for QC supervisor |
| SEC-04 | Medium | CWE-755 / CWE-390 | CMS community-engagement report reports success with an empty result when the database query fails | `cmsAggregateReporting.routes.ts:114-118` | EXEC (H-03a); expression run for the date bug |
| SEC-05 | Medium | CWE-345 (data authenticity) / CWE-1059 | Call center appointment confirmation and queue metrics are fabricated | `callCenter.routes.ts:352-358; callCenter.routes.ts:64-72` | EXEC (H-05a, H-05b) |
| SEC-06 | Medium | CWE-639 / CWE-1068 | Lifecycle demo-family endpoint has no tenant condition and labels cases from their case number, not their state | `lifecycleFamilies.routes.ts:132-134; lifecycleFamilies.routes.ts:167-168` | EXEC (H-06) |
| SEC-07 | Medium | CWE-20 | Several routes validate the request body and then read the unvalidated body | `callCenter POST /logs and /appointments; workRequirement POST /client/:id/hours and /exemption; navigator POST submit-on` | Static (AST pattern; handler text read for workRequirement and callCenter) |
| SEC-08 | Medium | CWE-778 | Audit failures are swallowed on sensitive actions | `12 fire-and-forget audit calls (for example callCenter POST /logs, navigator submit-on-behalf, workforce reassign); empt` | Static |
| SEC-09 | Needs evidence | CWE-306 (if truly ungated) | Routes with no gate inside the file: navigator goals, peers, KPIs, sessions, exports, county assignments (7 routes); outreach (8); research patterns (24); screener (7, intentionally public) | `see route-inventory.csv` | Static; mount configuration not supplied |

### SEC-01 (High): Applicant work-requirement routes skip the ownership check for any user who has no household
- **CWE:** CWE-639 (IDOR) / CWE-285
- **Location:** workRequirement.routes.ts:153-163; workRequirement.routes.ts:229-238
- **Exploit scenario:** A logged-in applicant whose account has no household calls GET /my-status/<any case id> and reads that case's work-requirement status (including whether a wage record was found and the verified hours), and POST /self-report/<any case id> to write hours onto someone else's case. An applicant who already has a household is correctly refused, so the hole is invisible in normal testing.
- **Fix:** Invert the guard: refuse unless the case belongs to one of the caller's households (and the caller's tenant); do the check in a single tenant-scoped query; add a negative test for a user with no household. Use the fail-closed pattern already present in ebtTheftClaim.routes.ts.
- **Evidence:** EXEC (H-01a, H-01b, H-01c)

### SEC-02 (High): EBT theft claims: staff of any tenant can read, file and resolve claims by id; the data calls take no tenant
- **CWE:** CWE-863 / CWE-639
- **Location:** ebtTheftClaim.routes.ts:247-249; ebtTheftClaim.routes.ts:304-316
- **Exploit scenario:** A worker in tenant B requests GET /api/.../42/ebt-theft-claims and receives the claims for case 42 in tenant A. Case ids are sequential integers, so enumeration is trivial. Approve, deny and mark-replaced are keyed by claim id alone.
- **Fix:** Pass the caller's tenant into every service call and filter on it; verify the case or claim belongs to that tenant before returning or changing it; add cross-tenant negative tests.
- **Evidence:** EXEC for the read (H-02b); static for approve, deny, replace

### SEC-03 (High): Tenant filter silently disappears when the caller's tenant is null (CMS report, QC sampling status, QC sampling authorization)
- **CWE:** CWE-639 / CWE-284
- **Location:** cmsAggregateReporting.routes.ts:94-95; qcSupervisor.routes.ts:206-207; qcSupervisor.routes.ts:317-320
- **Exploit scenario:** A staff identity with no tenant gets the community-engagement report aggregated across every tenant, and a QC supervisor with no tenant can advance ANY review to supervisor_approved by id. Depends on whether such identities exist; the code makes the null case an all-tenants case instead of a refusal.
- **Fix:** Treat a missing tenant as an error (HTTP 403) on every tenant-scoped route; do not build the filter conditionally.
- **Evidence:** EXEC for the report (H-03c); static for QC supervisor

### SEC-04 (Medium): CMS community-engagement report reports success with an empty result when the database query fails
- **CWE:** CWE-755 / CWE-390
- **Location:** cmsAggregateReporting.routes.ts:114-118
- **Exploit scenario:** A missing table or a timeout produces HTTP 200, success=true and zero enrollees, compliant and non-compliant. A state submitting this to CMS would be submitting a clean-looking blank. The same expression also gives a start month later than the end month in January and February, which returns nothing.
- **Fix:** Return an error (HTTP 5xx) with a request id when the query fails; fix the default period arithmetic and test January and February.
- **Evidence:** EXEC (H-03a); expression run for the date bug

### SEC-05 (Medium): Call center appointment confirmation and queue metrics are fabricated
- **CWE:** CWE-345 (data authenticity) / CWE-1059
- **Location:** callCenter.routes.ts:352-358; callCenter.routes.ts:64-72
- **Exploit scenario:** POST /appointments returns status 'scheduled' and a confirmation number but stores nothing; a caller leaves believing an interview is booked. GET /queue/live shows a real daily call count beside hard-coded zeros for queue depth and abandonment.
- **Fix:** Persist appointments and return the stored record, or return HTTP 501 until implemented; compute queue metrics from real data or omit them.
- **Evidence:** EXEC (H-05a, H-05b)

### SEC-06 (Medium): Lifecycle demo-family endpoint has no tenant condition and labels cases from their case number, not their state
- **CWE:** CWE-639 / CWE-1068
- **Location:** lifecycleFamilies.routes.ts:132-134; lifecycleFamilies.routes.ts:167-168
- **Exploit scenario:** A worker sees demo-pattern cases across tenants, and a case that was denied is displayed as 'Determined Eligible - Z3 Verified' because the label comes from the last four digits of the case number. Demo data is wired into a production route.
- **Fix:** Remove the route from production builds or scope it to a demo tenant; derive labels from real case state.
- **Evidence:** EXEC (H-06)

### SEC-07 (Medium): Several routes validate the request body and then read the unvalidated body
- **CWE:** CWE-20
- **Location:** callCenter POST /logs and /appointments; workRequirement POST /client/:id/hours and /exemption; navigator POST submit-on-behalf, upload-on-behalf, process-document, screen-client, goals
- **Exploit scenario:** Validation passes on the schema but the handler destructures req.body, so extra or differently typed fields reach services (for example hours with no upper bound on the staff route, durationSeconds sent as a string and converted with Number()).
- **Fix:** Always read parsed.data; make schemas strict; set bounds (hours at most 744 as on the applicant route).
- **Evidence:** Static (AST pattern; handler text read for workRequirement and callCenter)

### SEC-08 (Medium): Audit failures are swallowed on sensitive actions
- **CWE:** CWE-778
- **Location:** 12 fire-and-forget audit calls (for example callCenter POST /logs, navigator submit-on-behalf, workforce reassign); empty catch around audit in ebtTheftClaim; non-blocking audit on healthBreakers reset
- **Exploit scenario:** A case reassignment, an on-behalf submission or an operator breaker reset succeeds with no audit record when the audit write fails, and nothing alerts.
- **Fix:** Write the audit event in the same transaction as the change, or fail the action; alert on audit failure.
- **Evidence:** Static

### SEC-09 (Needs evidence): Routes with no gate inside the file: navigator goals, peers, KPIs, sessions, exports, county assignments (7 routes); outreach (8); research patterns (24); screener (7, intentionally public)
- **CWE:** CWE-306 (if truly ungated)
- **Location:** see route-inventory.csv
- **Exploit scenario:** If the router is not gated where it is mounted, anyone could read case-pattern and navigator data or write navigator goals. The screener's public routes are deliberate; its saved-session routes are paused with HTTP 403 pending an authorization review, which its own tests assert.
- **Fix:** Confirm the mount-level gate from the route registry for each router and add an in-file default-deny so a missing mount gate cannot expose a router.
- **Evidence:** Static; mount configuration not supplied

## Execution evidence (real handlers, fake stores)

- H-01a (confirmed): applicant with NO household reads work-requirement status of arbitrary case 987654 -> HTTP 200; fields returned: clientCaseId, isSubjectToWorkRequirement, currentMonthHours, swicaWageRecordFound, swicaVerifiedHours
- H-01b (confirmed): same applicant WRITES 40 self-reported hours onto case 987654 -> HTTP 200
- H-01c (confirmed): an applicant WITH a household is correctly refused for a case that is not theirs -> HTTP 403 (the guard works only after a household exists)
- H-02a (confirmed): EBT claims guard is fail-closed for an applicant with no household -> HTTP 403 (the correct pattern; compare H-01)
- H-02b (confirmed): a worker from TENANT-B reads claims for case 42 -> HTTP 200; the data call received only the case id ([42]), no tenant
- H-03a (confirmed): database failure -> HTTP 200, success=true, tracked=0, compliant=0 (a report that looks real but is empty)
- H-03b (confirmed): report states statutory authority "42 U.S.C. §1396o-1 as amended by P.L. 119-21 §4001" and an implementation deadline of 2026-10-01
- H-03c (confirmed): tenant filter present with a tenant (true); with tenantId = null the query has NO tenant condition (true) so it aggregates every tenant
- H-04a (confirmed): on 2026-10-06 the default fiscal year is 2026, but federal fiscal year 2027 began on 2026-10-01
- H-04b (confirmed): "regulatoryDeadline" = Jan 24, 2027 (first day of the current month + 115 days); 7 CFR 275.21(b)(2) counts 115 days from the END of the sample month, which for the September 2026 sample month is 2027-01-23
- H-04c (confirmed): target sample size is fixed at 60; 7 of 60 reports 11.7% complete; 7 CFR 275.11(b) sets annual sample sizes by caseload tier (hundreds of cases)
- H-05a (confirmed): POST /appointments returns status "scheduled" with confirmation APPT-1791320701207 and persists nothing (inserts: 0)
- H-05b (confirmed): GET /queue/live reports the real call count (37) next to hard-coded values: in queue 0, agents available 1, abandonment 0
- H-06 (confirmed): a case with status "denied" is shown as "Determined Eligible — Z3 Verified"; rows from two tenants returned together (2); the query has no tenant condition

## Controls that are done well

- caseDataContract.routes.ts: API key with scope, an approval flag, version and provenance headers, a check that the requested tenant equals the key's tenant, and a tenant filter on each query (tables without a tenant column are filtered in memory by case id).
- racZ3Contract.routes.ts: approved, effective-dated rules only; a rule with no solver logic stops the request instead of being skipped.
- applicantDetermination.routes.ts: owner-scoped and tenant-scoped, returns only an allow-listed plain-language explanation.
- auth.initialAdminToken test: wrong and missing setup tokens return the same 404 body; the legacy first-user bootstrap is retired by default.
- workRequirement.routes.ts: the status response is passed through an allow-list of 23 fields.
- ebtTheftClaim.routes.ts: the applicant ownership check is fail-closed (contrast SEC-01).

## Not covered

Navigator, outreach and research-pattern route files were inventoried but not read in depth (31, 32 and 43 endpoints). The middleware (auth, role checks), the services behind these routes and the mount registry were not supplied.
