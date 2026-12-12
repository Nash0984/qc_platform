# JAWN SNAP rules: timelines (extracted, unverified against official text)
Source: ../jawn-reference/legacy/jawn; `_live/*` cited by function name.

### L-011 Corrective action plan (CAP) lifecycle
**Category:** State transition / policy
**Priority:** P0
**Source:** `seedCorrectiveActionPlans.ts:3-22`, `seedCorrectiveActionPlans.ts:46-65`, `seedCorrectiveActionPlans.ts:76-124`, `seedCorrectiveActionPlans.ts:148-154`; `cap_action_items` seeded at `:156-245`
**Plain English:** A state at or above a 6% payment error rate needs a documented CAP. The seed shows these CAP states: `in_progress`, `submitted`, `closed`. Action items are `pending`, `in_progress`, `completed`.
**Specification:**
```
Given a CAP with status 'submitted', due_date 14 days in the past and approved_at NULL
Then it is overdue and awaits FNS written approval; the seed note says "escalation pending"
Given a CAP closed after approval (approved 55 days before closing, submitted 70 days before)
Then status 'closed', closed_at and closed_by set (the seed sets these in a separate UPDATE)
```
**Parameters:** trigger rate 6% (per comment; the seed uses trigger_error_rate values 0.0821, 0.0731, 0.0688); target 5.50%; sample due-date offsets of +72 days, −14 days and submitted_at+90 days; `auto_flagged` boolean; `cfr_citation` '7 CFR § 275.16'.
**Edge cases handled:** idempotent by tenant row count (skip if any exist). A conflict on `cap_number` is overwritten (`DO UPDATE`) on rerun.
**Suspected defect:**
1. This is seed data only, so no transition logic, trigger evaluation or due-date computation is in these files. All inferred states come from demo rows.
2. The comment says "Per 7 CFR 275.16 ... ≥ 6%". 275.16 covers corrective action planning, but the actual trigger is the Section 275.16 / 275.23 liability determination based on the 105% / 115%-of-national-rate tests. A fixed 6% is not the statutory test. SME to confirm.
3. The "90 days" due-date offset and "Month 2 of 3" progress note imply a 90-day CAP but are demo content.
4. The 'overdue' CAP is status 'submitted', not a distinct 'overdue' state, so overdue is derived and not stored.
5. The 'closed' sample has `current_error_rate` 0.0412 against target 0.0550, which supports a close-on-target rule. That is inferred only.
6. Demo tenant 'US' and the `seedCorrectiveActionPlans` rows are indistinguishable from production rows (no demo flag), and re-seeding overwrites edited rows.
7. A closed CAP's `closedDue` is 90 days after `closedAt`, so the due date falls after the close date. That is an internally inconsistent fixture.

**Confidence:** Low
**SME question:** What triggers a CAP (error rate or liability test), what are the CAP states and the submission and approval deadlines, and who may close one?

---

### L-012 SNAP notice timelines and appeal-right flags
**Category:** Deadline / notice policy
**Priority:** P0
**Source:** `seedSnapNoticeTemplates.ts:17-195` (per-template lines: interview scheduling `:19-42`, NOMI `:44-68`, expiration `:70-92`, required verification `:94-117`, requested verification `:119-141`, work requirements `:143-167`, adverse action `:169-194`)
**Plain English:** Each notice type carries a response or appeal period in days and a flag for hearing rights.
**Specification:**
```
Given a SNAP_ADVERSE_ACTION_TERMINATION notice dated 2026-10-10
Then the text says benefits end on the stated date, a hearing may be requested within 90 days (to 2027-01-08), and requesting a hearing BEFORE the end date continues benefits pending the decision
Given SNAP_MISSED_INTERVIEW
Then the household has 30 days from the application date to complete an interview and 10 days from the notice to call
Given SNAP_REQUIRED_VERIFICATION
Then 10 days to provide documents
```
**Parameters (`timelyFilingDays`, `appealRights`):**

| Notice | Days | Appeal rights |
|---|---|---|
| Interview scheduling | 10 | false |
| Missed interview (NOMI) | 10 | false |
| Expiration | 30 | false |
| Required verification | 10 | false |
| Requested verification | 10 | false |
| General work requirements | 90 | true |
| Adverse action termination | 90 | true |

Also: Grade 6 readability target; lookup key is noticeType + jurisdiction + language.
**Edge cases handled:** idempotent skip if the same noticeType, jurisdiction and language exist. A changed template is never updated, so an edit to this seed won't change an existing environment.
**Suspected defect:**
1. The adverse action notice should be sent at least 10 days before the effective date (7 CFR 273.13(a)(1)). Nothing in the template or the file enforces that advance-notice period. The seeded `timelyFilingDays` of 90 is the hearing-request window (273.15(g): 90 days), which is a different number, and is the only day count on the template.
2. The termination notice says "benefits may continue" only if a hearing is requested before the end date. Under 273.15(k) continuation depends on a request within the notice period (before the effective date), and it excludes certain actions. That nuance is not captured.
3. The expiration notice should go out before the end of the certification period, and the 30-day figure here is only the `timelyFilingDays` value, not a deadline. The notice carries no appeal-rights flag and no mention of the 30-day (Date of Application) rule.
4. The NOMI says "30 days from your application date" and "10 days from this notice". 273.2(g) sets 30 days from application for processing, and the 10-day NOMI cure is a state practice. The NOMI does not state the later of the two.
5. The interview scheduling notice has `appealRights: false`, but 273.2(e) is not a hearing-right event. This is fine.
6. `formNumber` values like `DHS/FIA 361` are Maryland form numbers on a `jurisdictionCode: 'us'` row. That is a state-specific value in a federal template.
7. The work requirements notice lists exemptions: child under 6, pregnant, unable to work, or working 30+ hours. The federal exemption for child is "under age 6" for ABAWD, but ABAWD covers more recent OBBBA changes. This text predates them, and "30 hours per week" is hardcoded policy text.
8. The count is 7 templates but the header states "7 new English-language templates". It is consistent.

**Confidence:** Medium
**SME question:** Should the timelyFilingDays value be treated as the response window, the hearing request window, or both, and where is the 10-day advance-notice rule enforced?

---

### L-013 Fair hearing statutory window
**Category:** Deadline
**Priority:** P0
**Source:** `seedHearingProgramConfig.ts:6`, `seedHearingProgramConfig.ts:15-17`, `seedHearingProgramConfig.ts:59-84`; compare `seedSnapNoticeTemplates.ts:176,185`
**Plain English:** The hearing config says SNAP has a 10-day statutory window and 3 continuances, with a separate decider. The notice template tells households they have 90 days.
**Specification:**
```
Given tenant 'us', jurisdiction 'US', program 'snap'
When the seed runs
Then hearing_officer_can_schedule=true, can_mark_held=true, can_issue_preliminary=false, alj_can_schedule=false, alj_can_decide=true, require_separate_decider=true, statutory_window_days=10, max_continuances=3, is_active=true
```
**Parameters:** `statutory_window_days=10`, `max_continuances=3`, applied to snap, medicaid and tanf identically.
**Suspected defect:**
1. Conflict of values. The notice says 90 days to request a hearing, and the config says 10. The label "statutory window" is ambiguous: 7 CFR 273.15(c) gives 90 days to request, and the 10-day figure matches the advance-notice period. 273.15(c)(2) gives 60 days for the decision-and-issuance clock after the request. The seed applies one 10-day number to all three programs.
2. `DO UPDATE` overwrites all columns on each run, wiping any state-specific tuning.
3. `max_continuances=3` has no SNAP source. 273.15(c)(2) allows the household to postpone once, for up to 30 days. A cap of three is not a federal figure.
4. The tenant check uses lowercase `'us'` while the jurisdiction is `'US'`, which is a case-sensitivity trap.
5. The SNAP hearing decision timeline is not modelled (not in these files).

**Confidence:** Low
**SME question:** What does `statutory_window_days` measure for SNAP (request window, decision deadline, or notice period), and what is the continuance rule?

---

### L-014 Labeling window and out-of-window alert
**Category:** Policy / alert threshold
**Priority:** P1
**Source:** `qcAlertDispatcher.service.ts:13-61`, `qcOutcomeLabeler.service.ts:390-403`, `qcModelConfig.service.ts:87`
**Plain English:** When more than 10 prediction rows sit unlabeled beyond a 30-day window, QC operations are alerted, at most once an hour per program and tenant.
**Specification:**
```
Given programCode SNAP, tenant T1, outOfWindowCount=11, windowDays=30, no alert sent in the last hour
When maybeAlert runs
Then a webhook POST is sent: "QC Alert: SNAP has 11 unlabeled rows outside the 30-day labeling window (threshold: 10)"
Given outOfWindowCount=10
Then no alert (strictly greater than)
Given a second call 30 minutes later
Then suppressed by cooldown
```
**Parameters:** threshold env `jawn_qc_out_of_window_alert_threshold` default 10; cooldown env `jawn_qc_alert_cooldown_ms` default 3,600,000 ms (1 hour); `labelingWindowDays` 30; webhook is `jawn_qc_ops_webhook_url`, falling back to `SLACK_WEBHOOK_URL`. The webhook URL is a secret and is not recorded here.
**Suspected defect:**
1. The cooldown timestamp is set before the webhook is checked or sent (`:35` before `:40`). If no webhook is configured, or the POST fails, the alert is still suppressed for an hour and no one is notified.
2. The cooldown is held in process memory, so it resets on restart and is not shared across instances.
3. `alertOutOfWindowRows` is defined, but no caller appears in the labeler file. Nothing calls it, and the file never computes "out of window". The 30-day window is not applied anywhere in the labeler.
4. `getConfig()` returns a code constant, so `labelingWindowDays` is not DB-driven despite the header comments.
5. This is an ML-ops alert about prediction labels. It is not a federal QC deadline.

**Confidence:** Medium
**SME question:** Is the 30-day labeling window a business policy or an arbitrary operational default?

---
