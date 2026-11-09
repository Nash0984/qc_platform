---
description: 'What the Extra check list does today, who works it, how an agency turns it on, the evidence it needs first, and what is not built.'
---

# Extra check list: design

{% hint style="warning" %}
This page waits for the owner's decision. The questions at the end need an answer from Graham before the open items become rules. Facts on this page come from the code on October 23, 2026.
{% endhint %}

## What the list does

The Extra check list ranks cases that deserve a closer look. Reviewers and supervisors then spend limited time where errors are more likely.

A listed case is a starting point for a person. The list never makes a finding. It never changes a benefit. It never delays or denies anything for a household.

The list uses only the figures the agency certified. It reads them before the QC reviewer's work, so it can run on a case before review.

The list never chooses, shrinks or reorders the federal QC sample. [7 CFR 275.11](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-275/subpart-C/section-275.11) (Code of Federal Regulations, checked October 23, 2026) requires each agency to keep a sampling plan that follows probability sampling principles. A test scan proves the list code cannot reach sample selection. See [Proof that the list cannot reach the sample](#proof-that-the-list-cannot-reach-the-sample).

## What is built

| Part                                                          | Status                                                          | Where                                                                                               |
| ------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 19 case features from certified figures                       | Built                                                           | `server/domain/second_look_features.ts`                                                             |
| Rule list loader with a digest check                          | Built                                                           | `server/domain/second_look_rules.ts`                                                                |
| Rule learner, one list for all cases and one per element      | Built. A command in the demo tools runs it on public data files | `server/domain/second_look_train.ts`, `server/domain/second_look_elements.ts`, `tools/demo/seed.ts` |
| Append-only record of every look at a case                    | Built                                                           | `second_look_predictions` in `server/db/schema.sql`                                                 |
| Monthly run and the supervisor's work list                    | Built. A person starts each run                                 | `server/domain/second_look_service.ts`                                                              |
| Settings with approval and an immediate turn-off              | Built                                                           | `server/domain/second_look_settings.ts`                                                             |
| Evidence: back-test, held-out year, fairness, promotion gates | Built                                                           | `server/domain/second_look_evidence.ts`, `second_look_backtest.ts`, `second_look_fairness.ts`       |
| Monthly accuracy check                                        | Built. A person starts each check                               | `server/domain/model_monitoring.ts`                                                                 |
| Pages: Extra check list, and a panel on the case page         | Built                                                           | `portal/pages/second_look_list.tsx`, `portal/pages/second_look_case_panel.tsx`                      |
| Suggestion to the reviewer on one sampled case                | Not built. The method exists and nothing calls it               | `SecondLookService.scoreSampledCase`                                                                |
| Scheduled monthly run                                         | Not built. The job entry point exists and no timer calls it     | `SecondLookService.runJob`                                                                          |
| Scoring the agency's whole monthly file                       | Not built. A run reads only the cases loaded for QC review      | `SecondLookService.scoreFile`                                                                       |
| Labelled cases drawn from the agency's own closed reviews     | Not built. The reader exists and no route or job calls it       | `server/domain/labelled_cases.ts`                                                                   |
| Checks from the engine's own recalculation                    | Not built in this list                                          | See [Eligibility system adapters](IEE_ADAPTERS_DESIGN.md)                                           |
| Recalibration of a list from new outcomes                     | Not built                                                       | `ml_pipeline/PIPELINE.md`, row M6                                                                   |

## How one case is checked

```mermaid
flowchart TD
    A[Certified figures for one case] --> B{Active SNAP case?}
    B -- No --> U1[Unavailable: case type or program not modelled]
    B -- Yes --> C[Engine recalculates with the rules for the sample month]
    C -- Fails --> U2[Unavailable: calculation failed]
    C --> D[19 features, each a number or unavailable]
    D --> E[Pick the rules for the household size band]
    E --> F{Does any rule fire?}
    F -- Yes --> G[Flagged, with the rules that fired]
    F -- No --> H{Could every rule be checked?}
    H -- Yes --> I[Not flagged]
    H -- No --> U3[Unavailable, naming the missing inputs]
```

A rule that fires is certain, whatever else is missing. A rule with one condition that is definitely false is false, even if another input is missing.

The household size bands are 1, 2 to 3, and 4 or more. A list with no active rule for a band gives `unavailable` for that band. It never gives `not flagged`.

A missing input never reads as low risk and never as high risk. The result is `unavailable`, with the missing inputs named. The list records that result and shows it. The list does not stop the case or send it anywhere. See [Open questions for Graham](#open-questions-for-graham).

## The 19 features

The features come from the case as the agency certified it. The code refuses any other input, such as the reviewer's figures. The refusal code is `not_certified_figures`.

Each feature is a number or `unavailable` with the inputs it needed. A value that is not a finite number, or a household member list shorter than the household, makes the feature unavailable. The code never fills in 0, false or today's date.

Two features need care:

- `rawben_rel_max` uses the benefit the agency certified, divided by the maximum allotment for the household size. It never uses the engine's recalculation.
- `unc_rawben_rel_max` uses the engine's own figures for the maximum allotment and the deductions, with net income allowed below zero and no cap, so a household whose deductions exceed its income reads above 1.0 (Better Government Lab brief, May 22, 2026).

`FEATURE_NAMES` and `FEATURE_LABELS` in `server/domain/second_look_features.ts` hold the names and the plain labels. `settings/screening/giannella-snap-qc/DATA_DICTIONARY.md` holds the upstream meaning of each one. Features that need facts the case record lacks, such as months since certification, stay unavailable. The eligibility system supplies those facts when the case has a record there. See [Eligibility system adapters](IEE_ADAPTERS_DESIGN.md).

## Rule lists

A rule is a list of conditions joined by `&`. Each condition compares one feature with a number, using `<`, `<=`, `>` or `>=`. The loader parses rules into typed conditions and never uses `eval`.

| List kind | Where it comes from                                                                                                                                                                                                        | Used for                                                   |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Delivered | Four Delaware files from `snap_qc` version 2.7.0 (blended or national-only, at a 5 percent or 10 percent review budget). Public data, fiscal years 2022 to 2024. They sit in `settings/screening/giannella-snap-qc/lists/` | The Extra check list                                       |
| Learned   | The learner, from labelled QC cases. File names start with `learned_`                                                                                                                                                      | The Extra check list, after the same evidence and approval |
| Element   | The learner, one list for each FNS-380-1 element code with enough cases. File names look like `learned_el<code>.csv`                                                                                                       | [Extra checks before approval](PRE_APPROVAL_CHECKS.md)     |

Every list passes the same checks when it loads:

- The file's SHA-256 digest (a fixed-length fingerprint of the file) must match the one in `MANIFEST.json`. A file that differs is refused.
- A file over the limits in `LIMITS` in `server/domain/second_look_rules.ts` is refused before parsing. The limits cover file size, rows, columns, field length and conditions per rule.
- A list with no core rule in any band is refused.
- A learned list also needs its model card digest (`cardSha256`) and its scoring code digest (`codeSha256`) in its `learned` manifest entry. The card must match its digest. The code digest must match the code the server runs. A list with either digest missing or different is refused, and the message says to publish the list again and approve it again.
- A delivered list needs the manifest's own `codeSha256`: the scoring code the delivered lists were last checked against. It must match the code the server runs. A missing or different digest is refused, and the message says to check the delivered lists against the running code, record its digest in `MANIFEST.json`, prepare new evidence and approve the list again.

The scoring code is the files named in `SCORING_CODE_FILES` in `server/domain/second_look_rules.ts`, in that order: the feature builder and the rule loader and screen. Its digest is the SHA-256 of their `sha256sum` lines, so `sha256sum server/domain/second_look_features.ts server/domain/second_look_rules.ts | sha256sum` run from the repository root gives the same value. The publish step writes it. A change to either file means every learned list must be published again, then get new evidence and a new approval. For the delivered lists, `test/second_look_rules.independent.test.ts` checks them against the changed code, then the new digest goes into `MANIFEST.json` as `codeSha256`. `test/second_look_rules.test.ts` fails until it does.

The digest proves the file is the one on record. It does not prove who wrote the file.

Each rule has a role. `core` rules fill the review budget. `buffer` rules are substitutes. The settings choose whether to use `core` alone or `core` and `buffer`.

The learner builds a short list for each household size band. It tries rules on the earlier cases, then runs one false-discovery pass (Benjamini-Hochberg, 10 percent, with at least 30 earlier cases per rule) over every rule it tried, so a search that tries many patterns cannot pass chance finds off as rules. It keeps an admitted rule only if the rule also holds on later cases that the learner never used to build it, and it ranks the kept rules by the lower bound of their earlier-case precision. The later cases confirm rules and never pick among them. The strictness of that test is the setting `qcSafeguards.ruleZ` in `server/config.ts`. The setting `qcSafeguards.errorLabel` chooses whether a label counts an error the way the payment error rate does (7 CFR 275.12(f)) or counts any variance. The model card for each learned list records whether the labels were real or seeded. A list built on seeded labels supports no accuracy claim, and the publish step refuses to write it to the live delivery folder.

## Record of every look

Each look at a case writes one row to `second_look_predictions`. Triggers refuse any update, delete or truncate. A new run writes new rows.

A row holds:

- the model id and version, the list file and its digest, and the review budget
- the rule roles in use
- the result: `flagged`, `not_flagged` or `unavailable`, and the reason when unavailable
- the ranks of the rules that fired, the missing inputs, and the feature values
- the provenance `unvalidated_prior`, and who or what ran the look

A month run whose approved list does not load, or whose list file is not the one the approval scored, still writes one row for each case of the month. The result is `unavailable` and the reason is the refusal's code: `bad_list` (the list, its card or its scoring code digest does not match) or `list_changed` (the list was published again, or the scoring code changed, after its evidence). The row holds the digest the approval scored. The run row counts every case as unavailable, the work list is empty, and the audit entry has outcome `failure` with the reason. The person or job that started the run gets the refusal (409) with what to do. The case page shows each reason in plain words that say what to do, never the code.

A database check keeps `unavailable` and its reason together. The audit entry holds the result, reason, model, version and digest. It does not hold the figures.

## Who does what

`settings/policy/base.json` sets which role holds each permission. An agency can change this through the Access settings page. `portal/lib/permission_labels.ts` holds the plain label for each permission. The table shows the shared starting policy.

| Task                                             | Who                                                                      | Extra rule                                                          |
| ------------------------------------------------ | ------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Start a run for a sample month                   | QC director                                                              | The list must be on                                                 |
| Work the list and record a decision              | QC supervisor. A QC reviewer works only the cases a supervisor gave them | A decision is never edited. A reviewed decision is final            |
| Give a case to a reviewer                        | QC supervisor                                                            | The reviewer reports to that supervisor                             |
| Read run reports and see why each case is listed | QC director, policy staff, Federal reviewer                              | These people cannot decide or assign                                |
| Prepare evidence and propose a settings change   | Agency administrator                                                     | A reason of at least 10 characters                                  |
| Approve or reject a settings change              | QC director                                                              | A second sign-in step, a note, and never the person who proposed it |
| Turn the list off at once                        | One QC director                                                          | A second sign-in step and a reason. No second person                |

## The work list

A run scores every Active case loaded for one sample month. Negative cases are `unavailable`, because the lists were built from Active SNAP cases.

The work list holds every flagged case plus an equal number of cases that were not flagged, drawn at random. The second group is the comparison group. If fewer unflagged cases exist, the group is as large as the cases allow, and the run counts show the shortfall.

The list is in a seeded random order. The seed is stored with the run, so the same run reproduces. The seed is never sent to a browser.

The person who works the list sees a case number and whether a decision exists. They do not see which group a case is in or which rules fired until they record a reviewed decision. A "not reviewed" decision shows neither, and a newer decision can follow it. A reviewed decision is final, so a person cannot see the group and then change the answer. People with read access see both from the start.

When the list is turned off, including an emergency off, the people who work a list made under the settings cannot open it, record a decision or give a case to a reviewer. People with read access can still read it.

A decision is one of three values:

- reviewed, no issue
- reviewed and corrected
- not reviewed, with a reason of at least 10 characters

The run report compares the share corrected in the flagged group with the share corrected in the comparison group. That comparison shows whether flagging finds more problems than chance. The report holds no names, no figures and no counts for a single person.

A decision on the list causes no action for a household.

## Settings and turning the list on

With no approved settings, the list is off. A run is refused unless the active settings say the list is on. Each run records the settings version it ran under.

Each settings change is versioned and stays on record. The pages call a change "Changes" and the stop button "Switch off now".

```mermaid
stateDiagram-v2
    [*] --> Proposed: Agency administrator proposes
    Proposed --> Active: QC director approves
    Proposed --> Rejected: QC director rejects
    Proposed --> Withdrawn: Proposer withdraws
    Active --> Superseded: A later version takes over
```

Approval of a change is refused as stale if the active version moved after the proposal. A rollback is a new proposal.

Each published FNS 380-1 element list has the same approval on its own. Its changes carry the element code, have their own versions, and always use rule roles core and buffer, the roles its evidence is checked with. A change to one element never changes the work list's version. An emergency switch-off can name one element, and it stops that element's list only. Pre-approval checks use an element list only while that element's approved setting is on and its evidence passes. They still run only while the work list is on, because the work list's emergency switch-off stops every run.

{% stepper %}
{% step %}
### Prepare the evidence

The agency administrator uploads labelled past cases and confirms that every case came from the random QC sample. The server reads the cases in memory and keeps only a digest of the file, counts and rates. It also keeps the SHA-256 of the list file it scored (`rules_sha256`) and of the scoring code that scored it (`code_sha256`). A proposal, an approval and each month run refuse the change (`list_changed`) when the list has other bytes now, because it was published again after the evidence was prepared, or when the code running now is not the code that scored the evidence. The message says to prepare new evidence and approve again. It runs the back-test, the held-out latest year and the fairness report. Evidence older than `MAX_EVIDENCE_AGE_DAYS` in `server/domain/second_look_evidence.ts` is refused.
{% endstep %}

{% step %}
### Propose the change

The agency administrator names the list file, the rule roles, the evidence and a reason of at least 10 characters. The server loads the list again and runs the promotion gates. It refuses the proposal if a gate fails. The list file must follow the budget file name pattern or be a learned list. Turning a list on also needs an open record in the model source register for the source that `MANIFEST.json` names in `source`. The register is in `server/domain/model_sources.ts` (X-3.5). A folder whose manifest names no source holds only lists the agency learned from its own reviews.
{% endstep %}

{% step %}
### Approve the change

The QC director signs in with a second sign-in step inside the time window set by `auth.mfa.stepUpMinutes` in `settings/policy/base.json`. The director writes a note of at least 10 characters. The server loads the list again and runs the gates with the director as approver. It refuses the change if the director also proposed it or prepared the evidence. It checks the model source record again, so a record ended after the proposal stops the approval.
{% endstep %}

{% step %}
### Start a run

The QC director starts a run for a sample month. The run reads the active settings.
{% endstep %}

{% step %}
### Work the list

Supervisors assign cases to their reviewers. Each person records a decision for each case.
{% endstep %}
{% endstepper %}

Turning the list off needs no evidence and no second person, because stopping the list cannot raise anyone's risk. The new version is marked as an emergency change. Turning the list on again takes the full path.

The settings hold no default list. The proposer names one. The upstream project keeps the blended list as its default, and the national-only list stays loadable.

## Evidence before go-live

| Term            | Meaning                                                             |
| --------------- | ------------------------------------------------------------------- |
| Base rate       | The share of scored cases with an error                             |
| Precision       | The share of flagged cases that had an error                        |
| Recall          | The share of all error cases that the list flagged                  |
| Lift            | Precision divided by the base rate                                  |
| Wilson interval | A 95 percent range for a rate. The true value is probably inside it |
| Held-out year   | The latest year, scored apart from the rest                         |

The back-test scores a list against labelled cases as they stood at certification. It reports the number flagged, precision, recall, lift, and the share of error dollars in flagged cases. Each rate has a Wilson interval. Cases the list cannot score are counted apart and never read as right or wrong.

The evidence service also runs a held-out latest year and the fairness report. It warns, and does not block, when a result is nearly perfect or one input almost decides the answer alone. Such a result often means an input was filled in after the QC review.

The promotion gates are in `evaluatePromotion` in `server/domain/second_look_fairness.ts`. The numbers are in `defaultPolicy` in `server/domain/second_look_evidence.ts`.

| Gate          | What it checks                                                                                                              |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Sample        | Enough scored cases and enough flagged cases. The flagged minimum comes from a power calculation recorded in `POLICY_BASIS` |
| Accuracy      | The low end of precision beats the base rate by the required factor                                                         |
| Availability  | The share of cases the list cannot score stays under the limit                                                              |
| Held-out year | A held-out year exists                                                                                                      |
| Health        | When the list replaces a live one, labelled production results are in line with the back-test                               |
| Separation    | The approver is not the person who prepared the evidence                                                                    |

A missing piece of evidence fails its gate. Every gate is reported, so a person sees all that failed.

The labels must come from random-sample cases. A case the list sent for extra review never serves as a label. This prevents a loop where the list judges itself.

The code can compare two lists on the same cases (`compareLists` in `server/domain/second_look_backtest.ts`). No page offers this yet.

## Fairness

The fairness report compares groups the agency names, such as household size. It reports aggregates only. It marks a group `insufficient_data` when the group is too small, using `MIN_GROUP_DEFAULT` and `MIN_GROUP_ERRORS` in `server/domain/second_look_fairness.ts`.

For each group the report gives the false-flag rate first. That is the share of error-free households pulled for extra review. It then gives recall, precision and the share unavailable. Fisher's exact test compares each group with the rest. The Holm method corrects for the number of tests. A difference counts only when it is at least `MIN_DIFFERENCE_DEFAULT`.

The approver reads the report. The report never blocks a go-live and never changes a rule. Race and ethnicity are never inputs. Disability is an input: it is part of `elderly_disabled_i`.

Four inputs describe who is in the household. They can stand in for protected traits such as age, disability and family status, so they are protected proxies:

- `elderly_disabled_i`: an elderly or disabled member
- `children_i`: children in the household
- `married`: a married couple in the household
- `percent_abawd`: the share of members who are able-bodied adults without dependents

Each one is also a fairness group on every labelled case from the agency's own reviews, named after the input. The values are yes or no, and none, some or all for `percent_abawd`. A case with no value for the input is shown and not compared. Household size and office are groups too. The code does not yet record why an agency keeps these four as inputs. See [Open questions for Graham](#open-questions-for-graham).

## Monthly accuracy check

The accuracy check compares two figures that use the same measure. The approval evidence states the back-test precision: the share of flagged cases with a QC error. The check counts the same share on real cases: the flagged cases on work lists whose final QC result is an error. A supervisor's recheck decision does not change it. Only closed reviews count, and only cases scored by the exact file the evidence scored (same name and digest). The health gate uses the same figure. A person starts the check from the Settings tab. It raises an alert when a month falls short.

A month with fewer than `THIN_REVIEWED` reviewed cases is labelled thin and never judged. The check uses the levels thin, ok, warning and alert, defined in `server/domain/model_monitoring.ts`.

Not built: a timer that runs the check, and a re-check of a flag after a set number of days.

## Proof that the list cannot reach the sample

Four tests prove the list stays away from sample selection:

- `test/second_look_service.test.ts` and `test/second_look_worklist.test.ts` each hold a read-the-code proof. The list modules and their tables never name the sample tables or the sampling code.
- The same two files each hold a run proof. After scoring and working the list, the sample frames, plans, drawn list and cases are exactly as they were.
- `test/iee.test.ts` scans `server/iee/`. Nothing there names the sample tables, and only the extract store and the mapping registry touch the database.

[Extra checks before approval](PRE_APPROVAL_CHECKS.md) goes further: it leaves every case in the QC sample list out of its run.

## Rules about use

- A flag changes who looks at a case first. It never changes what a household receives.
- No flag may delay a notice, issuance or hearing.
- Run reports and the work list show no counts for a single reviewer. The list must not feed reviewer evaluation.
- The determination under the Office of Management and Budget memorandum M-25-21 is a draft and nobody has signed it. See [OMB M-25-21 determination](M-25-21_DETERMINATION.md). It stops being true if the list feeds a household-facing action or influences the sample.

## Where the delivered lists come from

Eric Giannella of the Better Government Lab, Georgetown University, wrote `snap_qc` under the Apache 2.0 license. `settings/screening/giannella-snap-qc/SOURCE.md` records the version and commit.

The upstream README gives these limits, which apply here:

- The public data shows an agency 43 percent to 91 percent of its own error cases.
- On the upstream benchmark, the median agency's precision is 0.3182 at the 5 percent budget and 0.2976 at the 10 percent budget.
- The README says to expect lower numbers than the training figures.

The lists are an unvalidated prior until an agency tests them on its own cases. The agency's own back-test is the deciding test.

The review of the earlier risk-screen code and the plan for the learner are in [Review of the predictive modules](ML_PIPELINE_REVIEW_2026-10-14.md).

## Open questions for Graham

1. Missing inputs. The earlier design said an unavailable case goes to manual review. The code records and shows `unavailable` and routes nothing. Do you want a routing step?
2. Whole monthly file. The earlier decision (October 13, 2026) covered the sampled cases and the agency's entire monthly file. A run reads only the cases loaded for QC review. Do you want the run to read extracts from the eligibility system?
3. The `homeless` feature. `server/domain/second_look_features.ts` line 196 uses the household's homeless flag. Upstream codes it as "a homeless shelter deduction was applied". A household that chose actual shelter costs differs. Do you want the feature to read `homeless` and not `homelessActual`?
4. Households that are not eligible. `unc_rawben_rel_max` still gives a number when the engine finds the household ineligible. Upstream may leave such cases out of that column. Check the technical documentation before relying on a back-test.
5. Dollar year. The rule thresholds are in 2026 dollars, as mined. The code applies them to the dollars of the sample month with no adjustment. What rule do you want for later years?
6. View of the work list. A supervisor sees the whole list for the agency, not only their own unit. Do you want a unit limit?
7. Household makeup inputs. Who records the reason to keep the elderly or disabled feature and the children feature as inputs?
8. Sign-off. Will you sign the M-25-21 determination?
9. Element lists without the work list. Pre-approval checks run only while the work list is on, so an approved element list does nothing while the work list is off. Should an approved element list run on its own?

## Defects found while writing this page

- `server/domain/second_look_service.ts` lines 242 and 464 read the `cases` table without `kind='qc'`. A pre-sample QA review (`kind='qa'`) in the same sample month would be scored and could appear on the work list. Other queries filter on `kind='qc'`.
