---
description: 'The starting duties of the QC supervisor role, the permission that backs each one, the public source for it, and the limits the code enforces.'
---

# QC supervisor duties (configuration, with sources)

The duties are a starting set. An agency changes them later. The source of truth is `roles.qc_supervisor` in `settings/policy/base.json`, which holds a `duties` list and a `permissions` list. An agency file at `settings/agencies/<agency>/policy.json` extends the base file. Agencies change permissions through the Access settings page. See [Role model](ROLE_MODEL.md).

`portal/lib/permission_labels.ts` holds the plain label for each permission.

## Supervisory review queue

The queue shows cases awaiting a second-party decision in the supervisor's authorized scope. It identifies the assigned reviewer, due date, and reopened reviews. A supervisor cannot clear or return a case using a queue link or direct request unless the server authorizes that case and that action. If the supervisor originally worked the case, a different reviewer must perform the second-party review. A return takes the case back to the assigned reviewer with the recorded reason; the back link from the case returns to the supervisory queue.

QC clearance is not approval of a federal upload file. The QC director approves the frozen file separately and records the send only after an external upload. Recording the send is not federal acceptance. If a case is reopened before the send is recorded, any file holding its old review is withdrawn, even if it had been approved.

## Duties

| Duty                                                                                                         | Permission                                         | Public source                                                  |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | -------------------------------------------------------------- |
| Assign cases to reviewers                                                                                    | `case:assign`                                      | NYC HRA QC Case Review Supervisor posting                      |
| Review and correct subordinate work                                                                          | `case:read:unit`, `case:return`, `case:amend:unit` | NYC HRA posting                                                |
| Verify that workbooks are complete and follow Food and Nutrition Administration (FNA, formerly FNS) guidance | Supervisory review step                            | NYC HRA posting                                                |
| Second-party review of error and non-error cases, then clear them                                            | `case:clear`                                       | QC Policy Memo 16-02; SNAP-QCS 380 schema                      |
| Reopen a cleared case before it is released to FNA, with a reason, and clear it again                        | `case:reopen`                                      | Handbook 310 section 1240; owner decision 2026-11-08           |
| Coach and train reviewers, without incentives to undercount                                                  | `coaching:read:unit`, `coaching:errors:unit`       | Minnesota QC Lead Worker posting; Memo 16-02                   |
| Answer agency disputes on the unit's cases                                                                   | `dispute:respond`                                  | FNS Handbook 310                                               |
| Review prioritized SNAP QC cases                                                                             | `second_look:work`                                 | [SNAP QC Review Prioritization: design](SECOND_LOOK_DESIGN.md) |

The file lists a duty for supervising error causation analysis and fiscal impact summaries. The role holds no `ca:*` permission. The permissions `ca:*` belong to policy staff, eligibility supervisors, eligibility workers and local office leads. See the first open question below.

## What the code enforces

| Rule                                                                                                                                                                                                                                                                                                                      | Where                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Clearing a case needs a second sign-in step inside the time window set by `auth.mfa.stepUpMinutes` in `settings/policy/base.json`                                                                                                                                                                                         | `server/domain/cases.ts`                                          |
| A supervisor cannot clear a case they reviewed                                                                                                                                                                                                                                                                            | `server/domain/cases.ts`                                          |
| Reopening a case needs `case:reopen`, a reason of at least 5 characters, a second sign-in step and a cleared case not yet released. The case reviewer cannot reopen it (SOD-8). The case goes back to supervisory review, the next clearing freezes a new round, and a draft upload file that holds the case is withdrawn | `server/domain/cases.ts`                                          |
| An amendment is limited to the case narrative and the worksheet narrative, and needs a recorded reason                                                                                                                                                                                                                    | `server/domain/cases.ts`                                          |
| A return needs a comment when `workflow.supervisoryReview.returnRequiresComment` is set                                                                                                                                                                                                                                   | `server/domain/cases.ts`                                          |
| An agency may turn on a second-party review with `workflow.secondPartyReview` (off by default; Handbook 310 section 154.6 makes it optional). A chosen case needs the review recorded before supervisory review, and the person who records it cannot clear the case                                                      | `server/domain/second_party_reviews.ts`, `server/domain/cases.ts` |
| A supervisor opens, revises, lists and reads disputes. Asking for arbitration, deciding it and closing it need the QC director                                                                                                                                                                                            | `server/domain/disputes.ts`                                       |
| Assigning a prioritized SNAP QC case works only for a reviewer who reports to the supervisor                                                                                                                                                                                                                              | `server/domain/second_look_service.ts`                            |
| Error types for each reviewer, by element and cause, go only to that reviewer's own supervisor, and carry the label "For coaching and training only. Not for ranking, comparing or disciplining reviewers."                                                                                                               | `server/domain/reviewer_reports.ts`                               |

## Not built

- A permission for the error causation and fiscal impact summary duty.

{% hint style="info" %}
Open question for Graham: the duties file lists supervision of error causation analysis and fiscal impact summaries, and the role holds no `ca:*` permission. Do you want to add one, or drop the duty?
{% endhint %}

{% hint style="info" %}
Open question for Graham: the earlier page said coaching shows workload and rework only, with no reviewer error counts. `coaching:errors:unit` now shows error types, counts and dollars for each reviewer to that reviewer's supervisor. Do you want to keep this permission on the role?
{% endhint %}

{% hint style="info" %}
Open question for Graham: which duties does your agency add, such as a QC lead worker tier, sampling oversight or a federal re-review contact? Send a job description and it becomes a configured role.
{% endhint %}
