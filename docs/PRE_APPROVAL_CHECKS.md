---
description: "How the agency's eligibility staff get an advice-only note on a pending case that looks like past cases with one wrong element, and what is not built."
---

# Extra checks before approval

An extra check is advice for a worker. It says a pending case looks like past cases where one element was wrong. It never holds up approval. It never changes the 30-day processing clock in [7 CFR 273.2(g)(1)](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-273/subpart-A/section-273.2) (checked October 23, 2026 on eCFR).

## What is built

| Part                                                  | Status                                                              | Where                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Daily run over the newest pending-case extract        | Built. Runs on the hourly job when `QCP_SCHEDULER=1`                | `server/domain/pre_approval.ts`, `server/background.ts`           |
| Rule lists for single elements                        | Built. The live repo publishes none yet                             | `server/domain/second_look_elements.ts`, `second_look_publish.ts` |
| Case lookup, supervisor counts, recorded answers      | Built                                                               | `server/domain/pre_approval.ts`, `server/routes/pre_approval.ts`  |
| Page `/pre-approval`                                  | Built                                                               | `portal/pages/pre_approval_checks.tsx`                            |
| Case stage (application, recertification, change)     | Not built. The case record from the eligibility system has no stage | `server/iee/canonical.ts`                                         |
| Three questions a supervisor asks, for each flag kind | Not built                                                           | None                                                              |
| Days left before the case must be finalized           | Not built                                                           | None                                                              |

## How it works

```mermaid
flowchart TD
    A[Newest extract with the source label in settings] --> B{Same extract and same lists already run?}
    B -- Yes --> Z[Skip]
    B -- No --> C[Leave out cases in the QC sample]
    C --> D{SNAP case?}
    D -- No --> U[Count as unchecked]
    D -- Yes --> E[Apply each element list]
    E --> F[Store one flag per case and element]
    F --> G[Worker looks up a case and records an answer]
```

{% stepper %}
{% step %}
### Publish element lists

The learner builds one rule list for each FNS-380-1 element code that has enough past cases. Each list is written with a digest to the delivery folder. `publishElementLists` in `server/domain/second_look_publish.ts` refuses lists built on seeded labels.
{% endstep %}

{% step %}
### Name the extract

The agency sets `preApproval.enabled` and `preApproval.sourceLabel` in `server/config.ts`. The label names the extract that lists pending cases. With either setting missing, no run happens.

A run also needs the Recheck flagged cases list settings to be on (approved at gate HG-10). An emergency off stops every run and hides the flags already shown. Each element list is used only when stored evidence for that list passes every promotion gate. The evidence must have scored the list's current file with the running scoring code in the last 180 days. A list without it is left out.
{% endstep %}

{% step %}
### Run

`PreApprovalService.generate` reads the newest extract with that label. It checks SNAP cases only and counts the rest as unchecked. It stores a flag for each case and element in `preapproval_flags`, under a run in `preapproval_runs`. A row holds a keyed digest of the case number and never the number itself.
{% endstep %}

{% step %}
### Look up a case

The worker enters a case number. The server turns the number into a digest and looks it up. A missing case, a case with no flag and a case outside the worker's scope all return the same empty result.
{% endstep %}

{% step %}
### Record an answer

The worker picks one of three answers. A new answer replaces the old one on screen. Both stay on record in `preapproval_responses`.
{% endstep %}
{% endstepper %}

Cases in the QC sample are left out of every run. This follows the sample wall in `server/domain/sample_wall.ts`. With no value for `qcSafeguards.sampleWallMonths` in `server/config.ts`, every case that was ever in the QC sample is left out. A value limits the wall to that many months. The check never touches sample selection. See [Recheck flagged cases list: design](SECOND_LOOK_DESIGN.md#proof-that-the-list-cannot-reach-the-sample).

## Answers

| Answer              | Meaning                                            | Extra rule                         |
| ------------------- | -------------------------------------------------- | ---------------------------------- |
| `checked_no_change` | The worker checked the element and changed nothing | None                               |
| `checked_fixed`     | The worker checked the element and fixed the case  | None                               |
| `not_needed`        | The worker judges the check does not apply         | A reason of at least 10 characters |

## Who sees what

`settings/policy/base.json` holds the starting permissions. An agency can change them through the Access settings page. `portal/lib/permission_labels.ts` holds the plain labels.

| Role                   | Sees                                                  | Records an answer |
| ---------------------- | ----------------------------------------------------- | ----------------- |
| Eligibility worker     | Own cases                                             | Yes               |
| Eligibility supervisor | Team cases, counts for each element, worker reference | Yes               |
| Local office lead      | Cases for the office                                  | No                |
| Call center staff      | Cases for the office                                  | No                |

No count or ranking is kept for a single worker. The supervisor sees counts for each element and a worker reference, and never a count for one person.

## Limits to state in any pilot

- The only element lists on file come from a seeded practice run in `ml_pipeline/PIPELINE.md`. That run gave a rule for 4 of 53 element codes. A list built on seeded labels shows a practice banner, and the page makes no accuracy claim.
- Codes with no list show "no check yet" and a reason.
- The case record has no stage, so the page cannot show whether a case is an application, a recertification or a change.
- The agency must name the pending-case extract with `preApproval.sourceLabel`.
- The run needs a pending-case extract from the eligibility system. See [Eligibility system adapters](IEE_ADAPTERS_DESIGN.md).

## Pages and routes

| Item             | Value                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| Page             | `/pre-approval`, with a "Look up a case" form, a "Checks by element" table and "Cases with extra checks" |
| List summary     | `GET /api/pre-approval`                                                                                  |
| Lookup           | `POST /api/pre-approval/lookup`. A POST keeps the case number out of the URL                             |
| Record an answer | `POST /api/pre-approval/respond`                                                                         |

## Tests

`test/pre_approval.test.ts` holds the checks for this page.

## Open questions for Graham

1. Case stage. Do you want the eligibility system mapping to carry the case stage, so the page can show it?
2. Supervisor questions and days left. Both appear in earlier plans and have no code. Keep them on the list or drop them?
