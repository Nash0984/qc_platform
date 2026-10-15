# Pilot readiness: Extra check list

Plain language, per `docs/COPY_STANDARD.md`. This file is a working draft for a State QC unit pilot. It does not replace the State's own approvals.

## 1. Who tests, and how

Test with the people who will use the list. Five to eight people give most of what you will learn.

| Role | Task to try | What to watch for |
| --- | --- | --- |
| QC reviewer | Open the work list. Pick a case. Record "Reviewed, no issue", "Reviewed and corrected", or "Not reviewed" with a reason. | Do they understand the list is a starting point? Do they look for why a case is listed? (They should not see it.) |
| QC supervisor | Assign a case to one of your reviewers. Open a case page and read the Extra check list panel. | Can they find the panel? Do they confuse "listed" with "error"? |
| QC director | Read the evidence. Propose settings. Approve as the second person. Switch the list off in an emergency. | Do they know who must approve? Does the reason box get a real reason? |
| Administrator | Check that the administrator cannot see cases. | The list and case pages must refuse. |

Run each session in 45 minutes: 5 to warm up, 10 on their normal work, 20 on the tasks, 10 for questions. Use synthetic cases only. Ask people to think aloud. Do not explain the screen first.

Record for every task: finished or not, time taken, wrong turns, and the exact words the person used for any part they could not name. Change our words to theirs, if the meaning stays the same.

## 2. Checks before the pilot starts

- [ ] A QC director and a second approver exist. Proposer and approver are different people.
- [ ] The evidence is less than 180 days old and passed every check.
- [ ] The list is switched off until settings are approved.
- [ ] Reviewers cannot open the Extra check list panel on a case page.
- [ ] The State has read and agreed the wording "This list is a starting point, not a finding."
- [ ] The M-25-21 determination note is signed by the decision maker and dated.
- [ ] Axe scan: no violations on the pages in section 4.
- [ ] Keyboard only: you can reach every control and see where the focus is.
- [ ] The page works at 375, 768, 900 and 1280 pixels wide with no sideways scrolling.
- [ ] Backups and a restore test are recorded on the System health page.
- [ ] Everyone in the pilot knows the emergency switch-off steps (section 3).

## 3. Runbook

Owner: State QC director. Frequency: as needed.

### A. Emergency switch-off
Use when the list may be causing harm or a fault, and you cannot wait for the normal two-person path.

Before you start: you are signed in as a QC director and you signed in with a second step in the last few minutes.

1. Open **Extra check list**, then **Settings and evidence**.
2. Choose **Switch the list off now**.
3. Write why. Use at least 10 characters. The reason goes in the audit trail.
4. Confirm.

Expected: the banner reads "The extra check list is off". Runs stop. The case panel shows no new results.
If it fails: if you are asked to sign in again, sign in and repeat. If you are not a QC director, ask one. If the page does not load, ask your administrator to check System health.

To turn the list back on you need the full path: new evidence that passes every check, a proposal, and a second person to approve. The emergency step cannot turn it on.

### B. Evidence is too old or fails a check
Symptom: approval is refused with "evidence no longer passes", or the evidence is more than 180 days old.
1. Prepare the evidence again: score the rule list against past cases with known results.
2. Confirm that every labelled case came from the random QC sample, not from cases the list sent for extra review.
3. Propose the settings again, naming the new evidence.
4. A second person approves.

### C. A run fails or looks wrong
1. Do not edit results. Past runs are kept and cannot be changed.
2. Switch the list off (A) if people may be misled.
3. Record what happened on the System health page.
4. Run again after the cause is fixed. The new run is a new record.

### D. Escalation
| Situation | Who | How |
| --- | --- | --- |
| The list may be harming households or staff | State QC director | Emergency switch-off, then phone |
| Wrong or missing results | State QC director | Record on System health |
| Sign-in or access problem | Administrator | Accounts page or help desk |
| Possible privacy incident | State security manager | Per State incident policy |

## 4. Risk register for the pilot

Scale: likelihood and impact are Low, Medium or High.

| # | Risk | Likelihood | Impact | Level | What reduces it | Owner |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Reviewers treat "listed" as "error" and stop looking at other cases | Medium | High | High | The page says "starting point, not a finding". Position in the list means nothing. Train with the walkthrough. | QC director |
| 2 | Reviewers see why a case was listed and change how they review | Low | High | Medium | Blinding in the code and a test. Only supervisors and directors read the case panel. | QC director |
| 3 | The list is used to rank or judge reviewers | Low | High | Medium | The list shows no per-reviewer flag counts (QC Policy Memo 16-02). | QC director |
| 4 | The list misses errors or flags some groups far more often | Medium | High | High | Back-test, hold-out year, fairness table, gates before approval. Re-test on every rule change. | Data lead |
| 5 | Evidence goes stale and nobody notices | Medium | Medium | Medium | The 180-day limit blocks approval. Add a calendar reminder at 150 days. | QC director |
| 6 | The list changes which cases the Federal sample draws | Low | High | Medium | The code never touches the sample tables. A test proves it. | Engineering |
| 7 | A text or layout problem makes the page hard to use with a screen reader or keyboard | Low | Medium | Low | Axe scan clean at four widths. Keyboard test in section 2. Repeat after each release. | Engineering |
| 8 | One person approves their own proposal | Low | High | Medium | The system blocks it (proposer is not approver). Audit trail checked monthly. | Security manager |
| 9 | Required notice or letter wording is changed without a legal check | Low | High | Medium | Notice text comes from the State's approved letters. Copy standard says do not reword. | Policy lead |
| 10 | The USDA agency rename (FNS to FNA) causes confusion | Medium | Low | Low | The app says "FNA (formerly FNS)" on first use. Form numbers keep their printed name. | Product |

## 5. After the pilot
- Count: tasks finished, time per task, wrong turns, and which words people changed.
- Compare reviewed flagged cases that needed a correction with the comparison group. If flagged cases are not corrected more often, switch the list off and say so.
- Write down what the State will change before a wider rollout.
