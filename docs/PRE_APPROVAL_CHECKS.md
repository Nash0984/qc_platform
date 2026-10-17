# Extra checks before approval

An extra check is advice. It tells a worker that a pending case looks like past cases where one element was wrong. It does not hold up approval and does not change the 30-day processing clock (7 CFR 273.2).

## How it works

1. Each element code (FNS 380-1) with enough past cases has its own rule list, learned from certified QC cases and published with a digest (`secondLookPublish.publishElementLists`).
2. A run reads the pending-case extract, applies each list, and stores a flag per case and element. Only a keyed digest of the case number is stored.
3. The worker looks up a case by number, or the supervisor sees the team's cases. Staff in the county and call center see the note for their office.
4. The worker records an answer. Answers are never changed, and a new answer replaces the old one on screen while both stay on record.

## Who sees what

| Role              | See                                             | Record |
| ----------------- | ----------------------------------------------- | ------ |
| iee_worker        | own cases                                       | yes    |
| iee_supervisor    | team cases, worker reference, counts by element | yes    |
| county_staff      | office cases                                    | no     |
| call_center_staff | office cases                                    | no     |

No count or ranking is kept per worker. A lookup returns the same empty result for a missing, clear or out-of-scope case.

## Limits to state in any pilot

- Evidence so far is seeded practice data. The screen shows a practice banner and makes no accuracy claim.
- 4 of 53 element codes have a rule. The rest show "no check yet" with a reason.
- The case stage (application, recertification, change) cannot be read from the canonical model, so it is not shown.
- The State must name the extract that lists pending cases (`preApproval.sourceLabel`).
- The hourly job runs only when notifications are configured and `QCP_SCHEDULER=1`.

## Screen

Page `/pre-approval`. Parts: SummaryBox "Advice only", Banner for practice data and unchecked cases, lookup form, a card per case, a Disclosure for why, and a three-choice answer form. See `DESIGN_TOKENS.md` for the parts.

## Not built yet

Pulled in from earlier design and planning artifacts on 2026-10-16 (spec, Open work tracker, items A22).

- Each flag kind (wages, shelter, household, time limits) carries three questions a supervisor asks the worker.
- Each flag shows the days left before the case must be finalized.
