# Specification against the code, 2026-10-14

The specification (Claude Docs, "SNAP QC Platform Requirements Specification") was last re-dated 2026-10-12/13. This note compares its 130 rows not marked Built with what the code does today. It was made by reading each module's purpose line, its tables and routes, and by searching for the feature. A verdict of "Built" here means the code exists. It does not mean a test covers it. "Tested" is said only where a named test file does.

Verdicts: **Built** (code exists), **Partial** (some of it exists, the gap is named), **Open** (nothing found), **Outside** (the spec's own scope puts it out of the first release), **Needs a person** (blocked on an outside input).

## Spec says not built or unchecked, but the code has it

| Row | Spec says | Code says |
|---|---|---|
| X-15.1, X-15.2 | Open | Built 2026-10-14. Review results by month and county office (totals equal analytics totals); State and Regional Office agreement by month and element, with arbitration decisions. Needed one new field, the elements a Regional Office result found differently. Checked by script, not tested. The first report counts released cases only, so its office rates match the office error-rate alerts (X-18.3) exactly. Rows only count released Active cases with a Regional Office result; 275.21 names no statistical summary, so the page calls the first report the State's own. |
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
| DB-10 | Not built | Built 2026-10-14 (case page button, `GET /api/cases/:id/file.pdf`). Checked on an empty demo case only; not tested with findings, contacts and documents. |
| DB-9 | Not built | Built 2026-10-14. "My tasks" page and `GET /api/my-tasks`: open review tasks, missing or requested documents and waiting decisions across the reviewer's cases, soonest first. Checked by script on demo cases. |
| DB-7 | Partial | Built except the import from State systems (out of the first release, DQ-10). A contact now records its source and the date the information is from; two new types, "Household document" and "State system record". Checked by script. |
| DB-1 | Unchecked | Measured once, not passed: `scripts/load-check.ts` loads 320 cases (twice the monthly volume) and prints timings. The response target is still "TBD" in the spec, and the run was one user on an in-memory database. |
| X-2.1, X-2.2 | Not built | Built 2026-10-14. "QA reviews" page (`sample:manage`): the State sets reviews per worker per month; a draw takes that many cases for each worker from the latest extract or an uploaded list, never a case in the QC sample; each draw keeps its seed and the count it used, and a new count applies to the next draw only. A supervisor starts a drawn review (the case number must be the drawn case) and it becomes a case of kind "qa": same stages, screens and rules as a QC case, but left out of the sample list, QC totals, payment error rate, reviewer reports, training analysis and transmittals, and a database guard refuses to mark it sent to the Federal office. It ends at second-party review. Checked by script, not tested. Replit has no QA review form to copy (its QC folder holds prediction models, corrective-action sweeps and rate reports). Gaps: the worker column must be mapped in the extract (`workerCol`), else cases go under "unassigned"; the 115-day clock is applied to QA reviews; other readers of cases (letters, hearings, call center) still list QA cases, which is intended. |
| X-2.3 to X-2.7 | Not built | Built 2026-10-14. QA error rates by month, office (stands in for locality), unit, worker and cause; corrections with due dates and late alerts; State-editable cause list; daily flagged list (recompute differences plus State-set rules, fixed field list); accountability view. Checked by script, not tested. Gaps: errors count only once recorded; flagged rows show a case digest, not a case number; the daily job needs notifications on and `QCP_SCHEDULER=1`. |
| X-14.1 to X-14.3 | Not built | Built 2026-10-14. X-14.1: State-set alert rules and plan due dates already existed; an overdue plan escalates to managers by role (decided, no named person). X-14.2: monthly audit draw with a separate share for State QA lead, vendor, federal and peer auditors; score, result and escalation recorded; nobody audits their own review; a QA lead enters the federal result because federal accounts are read-only. New `qa_vendor` role. X-14.3: feedback with score and escalation flag, tied to an audit or free-standing, reported by reviewer and month. Checked by script, not tested. Gap: a vendor sees review number, month and office, not the case. |
| X-5.1, X-5.2, X-5.4, X-6.1, X-6.2 | Not built | Built 2026-10-14. File checks from the bytes alone, with plain reasons; a person confirms or dismisses each flag; measurement against State-labelled sample files, and no automatic screening at upload until one is on file. Income lines (reviewer-entered or read from the extract's earned and unearned totals) with method, date, standard met and four flags. Checked by script, not tested. Gaps: JPEG sharpness is not measured directly; PNG files that are not plain 8-bit are checked for size only; there is no upload page for documents. Upload, checklist, versions, retention, hold and disposal are now on the case page tab (checked by type check only, not tested). |
| X-6.3, X-6.4, X-6.5 | Not built | Built 2026-10-14, checked by script, not tested. X-6.3: a reviewer records consent, drafts the employer request from the State's own wording (none is built in), logs it, and logs the answer; an answer with an amount becomes an employer-or-payroll verification. Works only while the State turns it on. X-6.4: wage data loads by file, by electronic feed (service role, permission `intake:wage`) or typed in; bad rows come back in a reject report; the case shows a flag when the wage total and earned income differ by more than the State's threshold (no threshold set means no flag). The feed route was not exercised with a real service account. X-6.5: IRS and SSA income cannot be entered or loaded until a State administrator turns the setting on with a written reason; off by default. |
| X-1.1 | Not built | Built. A State is two files (`deployment.json`, `policy.json`), loaded by `loadStateConfig`. |
| X-1.2 | Not built | Likely built (`QCP_STATE`, deployment checks in `server.ts` and `deployment.ts`). Confirm the refusal message. |
| X-1.3 | Partial | Built for nine jurisdictions at tier 0. Missouri and Arizona wait on sources. |
| X-3.1 to X-3.3, X-3.5 | Not wired/Not built | Built. The extra check list runs on a sampled case, stores model id and version, features, rule list hash and the result. It is advisory (a flag only creates a suggestion that a person decides). |
| X-4.1 to X-4.3 | Not built | Built in `src/iee`: connectors (file, folder, https, SFTP), approved per-State mappings, reject report, raw-file digests kept, test-only mappings refused in production. |
| X-4.4 | Not built | Open. Loads run on request; no schedule. |
| X-5.3, X-5.5 | Not built/Unchecked | Built. Documents are linked to requirements and stored as hashed, versioned content. |
| X-5.1, X-5.2, X-5.4 | Not built | Open (no legibility or relevance screening). |
| X-7.1 to X-7.3 | Data loaded/Partial | Built. Official rates wired; cost-share tiers read from dated rules; the year the statute specifies is applied. |
| X-8.2 | Partial | Built. `snapqcs.ts` `validateExport` names the field for each invalid record. Schema is the one fetched (database 10.17). |
| X-10.1 | Not built | Partial. Policy chat exchanges record model, version, question, passages and answer. Other AI outputs: second-look predictions record model and inputs. Reviewer decision for the chat answer needs checking. |
| X-10.4 | Not built | Partial. `case_results.input_hash` hashes the inputs. The rule set hash is not stored with the result. |
| X-10.5 | Not built | Built for policy chat (`feature_switches`, config `policyChat.enabled`). The extra check list has its own emergency switch. |
| X-11.1, X-13.1, X-13.2 | Not built | Built 2026-10-14. Language access page; State-entered legal wording with sources; translation review; no silent English; saved check per letter. No second-language template set ships (the State writes its own). |
| X-16.1, X-16.3, X-16.4, X-16.8, X-16.9, X-16.10 | Not built | Built or partly built. Labelled-case upload and join, fairness by group, promotion gates, a rule-list manifest with SHA-256, "unavailable, never low risk", drift records. |
| X-17.2, X-17.3, X-17.6, X-17.7 | Partly built | Built; the spec's own "to verify" notes remain. |
| X-18.1, X-18.2, X-18.4 | Not built | Built 2026-10-14 (workflow, due flags, training before close). Alerts and X-18.3 remain. |
| X-19.1, X-19.2, X-19.4 | Not built | Built 2026-10-14 (Policy manual page; split profiles; edition comparison run at load; flags to the director's list; alert to directors on a new edition or memo). Tests and screens can now be linked to sections (none linked yet). X-19.3 checked by script. Checked by script, not tested. |
| X-19.5 to X-19.9 | Not built | Mostly built. Policy chat answers only from cited rule and source passages, has an off switch, and records each exchange. Case context and the rule verification level on each answer need a closer look. |
| X-20.1 to X-20.6 | Not built | Mostly built. `identity.ts`: household members, a person index number, near matches proposed for a supervisor to confirm (no automatic merge), keyed hashes for name, date of birth and Social Security last four. Unlink and reverse needs checking. |

## Still open (nothing found in the code)

- Security and operations: DE-6.5, DE-6.7, DE-6.8, S-9, S-13 (a real backup and restore), S-14. The mechanisms to record targets and evidence exist; the work does not.
- Post-QA: X-14.4 (dormant EBT account or frozen decision flag). Waits on EBT files from the State; the flag rules page can take the fields once mapped.
- Letters: X-13.3 (change-of-address check), X-13.5 (interpreter booking is recorded only; no vendor call).
- Reports: none open. (X-15.1 and X-15.2 built 2026-10-14; X-7.4 and X-7.5 built 2026-10-14: what-if scenarios and spreadsheet download.)
- Models: X-16.2 (accuracy tracked over time), X-16.5, X-16.6, X-16.7, X-10.3 (machine-checkable proof).
- Manual: X-19.3 check against a memo-changed rule; tests and screens linked to pages (X-19.1).
- Identity: X-20.7 (data dictionary), X-20.9 to X-20.11 (live adapter; the spec says it stays off until a State supplies a feed).
- X-17.5 (certificate with expiry and refresher).
- Medicaid: X-12.1, X-12.2.
- X-4.4 (scheduled loads).
- Notice period, 10 or 15 days: not confirmed yet (Graham, 2026-10-14). The 60-day decision clock is confirmed (Graham, 2026-10-14); the rule files still carry their own source status, not yet marked from this.

## Flagged for later (decided, not yet built)

- Interpreter request types, contexts and statuses are now editable in the Interpreters tab of Language access (built 2026-10-14). The program relies on two choices (status "requested", context "hearing"), which can be renamed but not switched off.
- The two test files added for language access and hearings were removed on 2026-10-14 at Graham's request (they went against the "no new tests unless asked" decision).

## Plan for X-19.1 to X-19.4 (manual)

The stored sources already hold the text (Handbook 310 in `config/sources`, 7 CFR 275). Pages are derived from them, not typed in.
- X-19.1: one page per Handbook section (headings such as 154.1) and per 275 section, each listing the rules whose citation names it, plus the screens and tests that cite those rules. Rules with no page are listed.
- X-19.2: compare two editions page by page (hash), list the changed pages, the rules linked to them, and the open cases that were evaluated with those rules; each such rule goes to a review list before use.
- X-19.3: dated rules and frozen case results already keep the earlier value; add a check that proves it for a memo-changed rule.
- X-19.4: a flag on a page, with the case reference, enters the rule-approval list for a director (HG-7).

## Outside the first release (the spec's own scope)

X-4.1 and the live parts of X-20.8 to X-20.11 are listed under "integration with state eligibility systems" as out of scope (DQ-10). The code built them anyway as the IEE work. Keep them; do not extend them without a State asking.

## Needs a person

DE-9.3 (official FNS-380 schema), DE-5.6 approval by Delaware, DE-6.5/6.7/6.8 targets (provisional values approved 2026-10-14), DE-7 Okta tenant, S-4 modes (Mode 3 default, all three kept open), S-16 to S-18 (7 CFR 277.18), O-1, O-3 to O-6, the GitHub repository.

## Not yet verified

Rows where the table says "need a closer look" or "confirm" above. Nothing there is claimed as done.
