---
description: "How the platform reads case extracts from an agency's eligibility system, maps them to one case record, and recalculates each allotment, with what is not built."
---

# Eligibility-system (IEE) adapters: design

{% hint style="warning" %}
This page waits for the owner's decision. The questions at the end need an answer from Graham before the open items become rules. Facts on this page come from the code on October 23, 2026.
{% endhint %}

## What the layer does

The eligibility system, called the integrated eligibility and enrollment system (IEE) here, is where an agency certifies SNAP cases. The adapter layer reads case extracts from it, turns each case into one standard record, and recalculates the allotment with the platform's rules.

The layer reads only. It never writes to the eligibility system. It never touches sample selection. Under [7 CFR 272.8(a)(1)](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-272/section-272.8) (checked October 23, 2026 on eCFR), an agency shall maintain and use an income and eligibility verification system, and by means of it may request wage and benefit information. The rule does not say the agency must use any one source.

The recalculated allotment is a second opinion. A difference from the agency's allotment is a variance for a person to read. It is not an error finding.

## What is built

| Part                                                       | Status                                                    | Where                                                                                                    |
| ---------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Connectors: upload, path, https, SFTP                      | Built. SFTP takes a read-only client the agency supplies  | `server/iee/connector.ts`                                                                                |
| Readers: delimited, fixed-width, JSON lines                | Built                                                     | `server/iee/readers.ts`                                                                                  |
| Mapping from an agency's columns to the case record        | Built                                                     | `server/iee/mapping.ts`                                                                                  |
| Case record, version 1                                     | Built                                                     | `server/iee/canonical.ts`                                                                                |
| Approval of each mapping                                   | Built                                                     | `server/iee/field_mapping_approvals.ts`                                                                  |
| Saved extracts in append-only tables                       | Built                                                     | `server/iee/saved_extracts.ts`                                                                           |
| Daily schedule for path and https sources                  | Built. Runs when `QCP_SCHEDULER=1`                        | `server/iee/schedule.ts`                                                                                 |
| Recalculation and comparison                               | Built                                                     | `server/iee/recompute.ts`, `server/iee/case_for_recompute.ts`                                            |
| Routes and the Eligibility system page                     | Built                                                     | `server/routes/iee.ts`, `portal/pages/eligibility_system.tsx`, `portal/components/app/iee_schedules.tsx` |
| Real SFTP client                                           | Not built. No SSH library ships                           | `server/iee/connector.ts`                                                                                |
| Read-replica SQL connector                                 | Not built                                                 | None                                                                                                     |
| Header and trailer checks for fixed-width and JSON lines   | Not built. Only delimited files have them                 | `server/iee/readers.ts`                                                                                  |
| Deny-list report and "dropped by policy" report            | Not built. The layer reads only the mapped columns        | `server/iee/mapping.ts`                                                                                  |
| Code and description match checks, frequency conversion    | Not built                                                 | `server/iee/mapping.ts`                                                                                  |
| Federal tax information fields and a separate store        | Not built                                                 | None                                                                                                     |
| Link from each QC case to its extract                      | Not built                                                 | None                                                                                                     |
| Parameter resolver, scope registry, source-freshness check | Not built. Only the utility allowance anchor is filled in | `server/iee/parameters.ts`                                                                               |
| Retention jobs for saved extracts                          | Not built                                                 | None                                                                                                     |
| Hand-worked golden set                                     | Not built                                                 | None                                                                                                     |
| Version contract for live calls                            | Not built                                                 | None                                                                                                     |

## How a load works

```mermaid
flowchart TD
    A[Connector reads the files] --> B[Reader splits rows]
    B --> C{Header and trailer match?}
    C -- No --> X[Refuse the whole file]
    C -- Yes --> D[Mapping builds one case record per case]
    D --> E{Row valid?}
    E -- No --> R[Reject the row with source, line and reason]
    E -- Yes --> F[Keyed digest replaces the case number]
    F --> G[Save extract, cases and rejects]
    G --> H[Recalculate each allotment]
    H --> I[Match, variance, unavailable or error]
```

The header and trailer check applies to delimited files. A bad header or a wrong trailer count refuses the whole file. A bad row is rejected by line number and reason, and the other rows load.

## Connectors

All four connectors implement `IeeConnector`, which has one method, `read`. None can write.

| Kind   | Behavior                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------- |
| Upload | A person uploads the file. The body limit is 64 MB                                                                  |
| Path   | Reads a file under the folder in `QCP_IEE_ROOT`. A path with `..`, an absolute path or a symlink is refused         |
| https  | A GET request only, to a host in `QCP_IEE_HOSTS`, with headers from `QCP_IEE_HEADERS`. A body that stalls times out |
| SFTP   | Takes a read-only client. The agency supplies the client                                                            |

Errors are redacted before they reach a log or a page. A circuit breaker stops a source after 3 failures in a row and waits 60 seconds. The breaker lives in memory for each schedule.

## Readers

| Reader      | Header check                              | Trailer check      |
| ----------- | ----------------------------------------- | ------------------ |
| Delimited   | The header must match the mapping exactly | Optional row count |
| Fixed-width | None                                      | None               |
| JSON lines  | None                                      | None               |

`LIMITS` in `server/iee/readers.ts` caps file size and field length. A file with a NUL byte is refused as binary.

## The mapping

A mapping is a declarative file for one jurisdiction. It names:

- the layout of the case file and the member file
- the column that holds the case number, and the columns that join a member to a case and order members
- an optional worker column
- a rule for each column: how to read it (`as` is whole number, yes or no, or cents) and where the fact came from (`prov`)
- a `testOnly` flag

A cents column must name its `unit`. Duplicate cases, duplicate members, members with no case and bad member order are rejected. A code with no entry in the mapping becomes `unmapped_code`. Only mapped columns are read.

The case number never leaves the loader. `caseKeyOf` in `server/iee/mapping.ts` turns it into a keyed digest (HMAC). `server/iee/load_extract.ts` derives the key from the platform's data key.

`settings/iee/composite-test.json` is the example mapping. It is `testOnly`, and the tests use it. `test/iee/composite.ts` generates the test data.

### Approving a mapping

A mapping changes what the platform believes about every case, so it goes through a gate.

```mermaid
stateDiagram-v2
    [*] --> Proposed: System administrator proposes
    Proposed --> Active: QC director approves
    Proposed --> Rejected: QC director rejects
    Proposed --> Withdrawn: Proposer withdraws
    Active --> Superseded: A later version takes over
```

- The system administrator proposes with `iee:configure`.
- The QC director decides. The director needs a second sign-in step and never decides on their own proposal.
- The server refuses a decision that is stale or whose digest does not match.
- A `testOnly` mapping cannot be proposed in production.
- A jurisdiction with no approved mapping has none. The registry never falls back to another jurisdiction.

## The case record

`CanonicalCase` in `server/iee/canonical.ts` is version 1. Each fact is either `{ok: true, value}` or `{ok: false, reason}`. Money is whole cents. A provenance map marks each field as S, J or R.

| Group      | Fields                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------- |
| Household  | `householdSize`, `members` (sequence, age, disabled, ABAWD), `married`, `children`                  |
| Income     | `earned`, `unearned`, `childSupport`                                                                |
| Deductions | `medical`, `dependentCare`, `rent`, `utility`, `utilityFacts`, `suaAnchorCents`                     |
| Flags      | `homeless`, `homelessActual`, `categorical`, `bbce`, `expedited`, `initialMonth`, `monthsSinceCert` |
| Agency     | `agencyAllotmentCents`, `agencyMonthlyIncomeCents`, `reportedAmountsCents`, optional `workerRef`    |

The record holds no name, address, date of birth, Social Security number, federal tax information, case status or office.

## Saved extracts

`IeeExtractStore` in `server/iee/saved_extracts.ts` saves:

- the digest of each file and the mapping version
- the case records, keyed by the digest of the case number
- every reject, with source, line and reason

It saves no raw row. There is no raw-row table.

The same bytes under the same source label are not loaded twice. The tables `iee_extracts`, `iee_rejects`, `iee_cases` and the recalculation tables are append-only through the `iee_immutable` trigger. A guard protects `iee_mappings`.

Loading needs `iee:load`. Every refusal writes an audit entry. A test-only mapping is refused in production, and a mapping must be the approved one.

## Schedules

A schedule loads one source each day at a set time in UTC.

- Kinds are path and https. SFTP has no schedule.
- A person with `iee:configure` creates a schedule.
- A different person with `iee:load` turns it on. Either person turns it off. Anyone with `iee:load` can run it now.
- A timed run retries up to 3 times a day. A timer in `server/app.ts` checks every 5 minutes when `QCP_SCHEDULER=1`.
- A failed load never changes data already saved.

## Recalculation

`IeeRecompute` in `server/iee/recompute.ts` recalculates the allotment for each case in an extract.

1. A person with `iee:load` (the QC director) starts a run for an extract.
2. The server refuses if no rules are in force for the jurisdiction and month.
3. It works in batches of 200. A run can resume after a stop. A rerun adds a new run and changes no earlier one.
4. Each case ends as `match`, `variance`, `unavailable` or `error`.

The agency's allotment is only compared. It is never an input. A test proves the result does not change when the agency's figure changes.

## Proof that the layer stays in its lane

The tests in `test/iee*.test.ts` hold these checks:

- Nothing under `server/iee/` names the sample tables or sampling code.
- Connectors expose no write method.
- The saved tables refuse updates and deletes.
- The recalculation ignores the agency's figure.

## Open questions for Graham

1. SFTP. Do you want the platform to ship an SSH client, or do you want each agency to supply one?
2. Fixed-width and JSON lines. Do you want the same header and trailer checks as delimited files?
3. Federal tax information. The decision of October 16, 2026 puts these fields in a second database on a FedRAMP-authorized Postgres (see [Database](DATABASE.md)). Nothing is built. Until then, should the mapping refuse these fields outright?
4. Retention. The platform saves no raw rows. Is that the rule, or does an agency need a raw copy?
5. Link to QC cases. Do you want each QC case to point to the extract it came from?

## Defects found while writing this page

- `docs/DATABASE.md` line 53 says the regulation requires IRS data. 7 CFR 272.8(a)(1) says an agency shall maintain and use an income and eligibility verification system and may request wage and benefit information. It does not require IRS data.
- `server/iee/readers.ts`: the fixed-width and JSON lines readers skip the header and trailer checks that the delimited reader runs.
