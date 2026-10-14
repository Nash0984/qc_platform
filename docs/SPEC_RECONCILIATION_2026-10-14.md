# Specification against the code, 2026-10-14

The specification (Claude Docs, "SNAP QC Platform Requirements Specification") was last re-dated 2026-10-12/13. This note compares its 130 rows not marked Built with what the code does today. It was made by reading each module's purpose line, its tables and routes, and by searching for the feature. A verdict of "Built" here means the code exists. It does not mean a test covers it. "Tested" is said only where a named test file does.

Verdicts: **Built** (code exists), **Partial** (some of it exists, the gap is named), **Open** (nothing found), **Outside** (the spec's own scope puts it out of the first release), **Needs a person** (blocked on an outside input).

## Spec says not built or unchecked, but the code has it

| Row | Spec says | Code says |
|---|---|---|
| DE-1.6 | Unchecked | Built. Case list and board show every case a reviewer holds, each in its own stage (`cases.ts` list, board). Not tested for ten cases in five stages. |
| DE-1.7 | Partial | Built and tested. `sampling.test.ts`: an unlisted or repeated record is refused. |
| DE-2.1 | Partial | Built. `case_events` records every stage change with who, when and why, from "Case received from the sample list". The case page shows it. |
| DE-2.3 | Unchecked | Built. The board shows stage, hours in stage and days left, and refreshes from a server event stream (`/api/board/stream`). Not tested. |
| DE-4.6 | Partial | Built 2026-10-14. A returned letter raises an alert (`returned_mail`). |
| DE-5.1 | Partial | Built 2026-10-14. `notifications.reminders` schedule, ships empty. |
| DE-5.6 | Partial | Built 2026-10-14. `open-source` SMTP and text-gateway provider. |
| DE-9.4 | Partial | Mostly built. Tier 0 State rules exist for DE, MD, PA, NJ, IL, NY, VA, CA, ME. The Delaware options and the "shows the federal value it overrode" display need a closer look. |
| DE-10.1 to DE-10.4 | Partial/Not built | The checks exist in `ops.ts` (refuses another environment's or tenant's database, identifier scan, targets, evidence, releases with a different approver). No cloud deployment and no pipeline exist. |
| DO-4.1, DO-4.3, DO-4.4 | Partial/Not built | Built in `reviewerReports.ts`: cases submitted and cleared, time in stage, cycle time, rework, overdue, monthly trend, error types per reviewer for supervisors. Not shown to eligibility roles (Memo 16-02). |
| DB-3 | Not built | Built. `sampling.ts` `requiredSample` and `sampleService` set frames and plans. Covered by `sampling.test.ts`. |
| DB-4, DB-5 | Partial | Built. `sampleService.paymentErrorRate` returns the weighted rate beside the published State and national rate. FY2025 State rates are in `config/data`. The cost-share tier says "not in force" before FY2028. |
| DB-8 | Unchecked | Built. `documents/service.ts`: hashed, versioned, typed, verified by a person, with a disposal process. |
| DB-9 | Not built | Partial. Reviewers have a work list of their cases with due dates; there is no separate task list. |
| X-1.1 | Not built | Built. A State is two files (`deployment.json`, `policy.json`), loaded by `loadStateConfig`. |
| X-1.2 | Not built | Likely built (`QCP_STATE`, deployment checks in `server.ts` and `deployment.ts`). Confirm the refusal message. |
| X-1.3 | Partial | Built for nine jurisdictions at tier 0. Missouri and Arizona wait on sources. |
| X-3.1 to X-3.3, X-3.5 | Not wired/Not built | Built. The second-look list runs on a sampled case, stores model id and version, features, rule list hash and the result. It is advisory (a flag only creates a suggestion that a person decides). |
| X-4.1 to X-4.3 | Not built | Built in `src/iee`: connectors (file, folder, https, SFTP), approved per-State mappings, reject report, raw-file digests kept, test-only mappings refused in production. |
| X-4.4 | Not built | Open. Loads run on request; no schedule. |
| X-5.3, X-5.5 | Not built/Unchecked | Built. Documents are linked to requirements and stored as hashed, versioned content. |
| X-5.1, X-5.2, X-5.4 | Not built | Open (no legibility or relevance screening). |
| X-7.1 to X-7.3 | Data loaded/Partial | Built. Official rates wired; cost-share tiers read from dated rules; the year the statute specifies is applied. |
| X-8.2 | Partial | Built. `snapqcs.ts` `validateExport` names the field for each invalid record. Schema is the one fetched (database 10.17). |
| X-10.1 | Not built | Partial. Policy chat exchanges record model, version, question, passages and answer. Other AI outputs: second-look predictions record model and inputs. Reviewer decision for the chat answer needs checking. |
| X-10.4 | Not built | Partial. `case_results.input_hash` hashes the inputs. The rule set hash is not stored with the result. |
| X-10.5 | Not built | Built for policy chat (`feature_switches`, config `policyChat.enabled`). The second-look list has its own emergency switch. |
| X-11.1 | Not built | Partial. Letter templates carry a language. No second-language template set is loaded. |
| X-16.1, X-16.3, X-16.4, X-16.8, X-16.9, X-16.10 | Not built | Built or partly built. Labelled-case upload and join, fairness by group, promotion gates, a rule-list manifest with SHA-256, "unavailable, never low risk", drift records. |
| X-17.2, X-17.3, X-17.6, X-17.7 | Partly built | Built; the spec's own "to verify" notes remain. |
| X-18.1, X-18.2, X-18.4 | Not built | Built 2026-10-14 (workflow, due flags, training before close). Alerts and X-18.3 remain. |
| X-19.5 to X-19.9 | Not built | Mostly built. Policy chat answers only from cited rule and source passages, has an off switch, and records each exchange. Case context and the rule verification level on each answer need a closer look. |
| X-20.1 to X-20.6 | Not built | Mostly built. `identity.ts`: household members, a person index number, near matches proposed for a supervisor to confirm (no automatic merge), keyed hashes for name, date of birth and Social Security last four. Unlink and reverse needs checking. |

## Still open (nothing found in the code)

- Reviewer: DB-10 (printable case file PDF).
- Security and operations: DE-6.5, DE-6.7, DE-6.8, S-9, S-13 (a real backup and restore), S-14. The mechanisms to record targets and evidence exist; the work does not.
- QA and post-QA: X-2.1 to X-2.7, X-14.1 to X-14.4.
- Letters: X-13.1, X-13.2, X-13.3 (change-of-address check), X-13.5 (interpreter booking).
- Reports: X-7.4, X-7.5, X-15.1, X-15.2.
- Income and documents: X-5.1, X-5.2, X-5.4, X-6.1 to X-6.5.
- Models: X-16.2 (accuracy tracked over time), X-16.5, X-16.6, X-16.7, X-10.3 (machine-checkable proof).
- Manual: X-19.1 to X-19.4.
- Identity: X-20.7 (data dictionary), X-20.9 to X-20.11 (live adapter; the spec says it stays off until a State supplies a feed).
- X-17.5 (certificate with expiry and refresher).
- Medicaid: X-12.1, X-12.2.
- X-4.4 (scheduled loads).

## Outside the first release (the spec's own scope)

X-4.1 and the live parts of X-20.8 to X-20.11 are listed under "integration with state eligibility systems" as out of scope (DQ-10). The code built them anyway as the IEE work. Keep them; do not extend them without a State asking.

## Needs a person

DE-9.3 (official FNS-380 schema), DE-5.6 approval by Delaware, DE-6.5/6.7/6.8 targets (provisional values approved 2026-10-14), DE-7 Okta tenant, S-4 modes (Mode 3 default, all three kept open), S-16 to S-18 (7 CFR 277.18), O-1, O-3 to O-6, the GitHub repository.

## Not yet verified

Rows where the table says "need a closer look" or "confirm" above. Nothing there is claimed as done.
