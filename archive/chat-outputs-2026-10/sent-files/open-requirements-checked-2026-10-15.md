# Open requirements, checked against the code (2026-10-15)

Scope: the 91 rows in Parts 1 to 4 and 6 that the spec marks Partial, Not built or Unchecked. Each row was searched in /home/claude/qc-platform (commit 4a10407) by reading code and tests. "Checked" is the status the code supports. A row marked CHANGE needs its Status cell in the spec updated. Part 1-2 shows 10 rows here against 11 in the chart (7 Partial); one Partial row in Parts 1 and 2 did not parse and still needs a look.

## Status changes the check supports (21 rows)

| Row     | Spec says          | Code shows                                                                                                                    |
| ------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| DE-6.1  | Unchecked          | Partial: evidence records and HSTS exist, no scan, no FIPS module, no test                                                    |
| DE-9.4  | Partial            | Built, tested for the override display; all 3 Delaware rows equal federal, so only a synthetic MD case shows an override      |
| DE-10.2 | Not built          | Partial: start-up refuses a database marked for another environment; nothing separates keys                                   |
| DE-10.6 | Unchecked          | Partial: npm run scan:secrets exists and passes; not in verify.sh or the pre-commit hook                                      |
| X-4.4   | Not built          | Built, not tested: daily schedule with retries in src/iee/schedule.ts, off unless QCP_SCHEDULER=1                             |
| X-10.3  | Not built          | Built, tested: SMT-LIB proof in src/rules/smt.ts, test/smtProof.test.ts (skips without z3)                                    |
| X-17.7  | Partial            | Built, not tested: publish refuses unverified lessons                                                                         |
| X-19.6  | Partial            | Built, not tested: policy chat never writes case data                                                                         |
| X-20.1  | Not built          | Partial: case number kept; household and client identifiers missing                                                           |
| X-20.8  | Not built          | Partial: sample list upload and IEE connectors exist; no preview run                                                          |
| X-22.2  | Partial            | Built, tested: tolerance in variance(), test/calc.test.ts                                                                     |
| X-22.3  | Unchecked          | Built, tested: amount and cause on findings (test/findings.test.ts)                                                           |
| S-5     | Unchecked          | Partial: HTTPS required in production, AES-256-GCM for names and seeds only                                                   |
| S-7     | Not built          | Partial: environment enum, deployment marker check, identifier scan; no tests                                                 |
| S-11    | Not built          | Partial: documents have retention, legal hold and two-person disposal, tested; nothing for case records, audit log or letters |
| DQ-5    | Partial            | Built, tested: test/reviewerReports.test.ts                                                                                   |
| DQ-7    | Not built          | Partial: print and mail-house files exist; no envelopes, USPS presort or certified option                                     |
| DQ-8    | Not built          | Partial: es and ht languages listed, native-speaker review gate; no shipped translations or translated screens                |
| DQ-10   | Not built          | Decision, not a build; the IEE connector already exists, so "no integration" is not strictly true                             |
| X-1.3   | MO and AZ not held | Both are held (13 option rules each); no MO state regs file                                                                   |
| S-17    | Unchecked          | Stays Unchecked: needs a reading of 7 CFR 277.18(c), no code                                                                  |

## Parts 1 and 2 (Delaware)

| Row     | Checked       | What remains                                                                                                  |
| ------- | ------------- | ------------------------------------------------------------------------------------------------------------- |
| DE-6.1  | Partial       | A real TLS scan and storage-encryption check, database TLS setting, FIPS module, test                         |
| DE-6.7  | Partial       | Host takes the backups; the State agrees the real RPO and RTO; test of the ops records                        |
| DE-9.3  | Partial       | SNAP-QCS layout is marked unverified; official 380 schema; Negative-case (FNS-245) export; FNS-380-1 elements |
| DE-9.4  | Built, tested | A real Delaware value that differs from federal                                                               |
| DE-10.1 | Partial       | Cloud deployment, per-state database, test of the refusal                                                     |
| DE-10.2 | Partial       | Separate keys per environment, test that test credentials fail on production                                  |
| DE-10.3 | Partial       | Test for the identifier scan; run mask then scan on a masked copy                                             |
| DE-10.4 | Partial       | Records only; no pipeline that deploys or rolls back; test                                                    |
| DE-10.6 | Partial       | Add scan to verify.sh and the pre-commit hook; remove inline clientSecret in federation.ts; test              |
| DE-10.7 | Partial       | Training deployment config; check a trainee cannot reach production                                           |

## Part 3 (Extensions)

| Row     | Checked           | What remains                                                                                                                                              |
| ------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| X-1.3   | Partial           | MO regs file; federal ids on option rules; per-state tests                                                                                                |
| X-1.4   | Partial           | Test that another office's cases are hidden; scope every report; county supervisor role                                                                   |
| X-3.4   | Partial           | Yearly schedule and filed yearly report                                                                                                                   |
| X-3.5   | Not built         | Licence field per model source and a gate that refuses a model without it                                                                                 |
| X-4.3   | Partial           | Deny list, FTI exclusion, reject-report line, test                                                                                                        |
| X-4.4   | Built, not tested | Tests for runDue, runNow, create; scheduler on by default or documented                                                                                   |
| X-9.2   | Partial           | Explicit refusal with a reason; file on the household case record; tests                                                                                  |
| X-10.1  | Partial           | Model version and user decision on policy chat answers; replay function; tests                                                                            |
| X-10.3  | Built, tested     | Store the proof with the result; cover non-numeric rules                                                                                                  |
| X-10.4  | Partial           | Store the rule-set hash in case_results; test                                                                                                             |
| X-10.5  | Partial           | One switch for all AI features; tests that count provider calls                                                                                           |
| X-12.1  | Not built         | Medicaid rules, forms, stages, security                                                                                                                   |
| X-12.2  | Not built         | Medicaid review model and PERM element set                                                                                                                |
| X-12.3  | Not built         | Two-universe Medicaid sampler, replacement, CMS minimums                                                                                                  |
| X-12.4  | Not built         | Independent income and household recalculation, no-contact test case                                                                                      |
| X-12.5  | Not built         | Eligibility error vs deficiency, cause, procedural-denial flag                                                                                            |
| X-12.6  | Not built         | Claims intake and the three totals                                                                                                                        |
| X-12.7  | Not built         | Case-level report, corrective action plan, CMS adjustment figures                                                                                         |
| X-12.8  | Not built         | PERM and MEQC cycle calendar and the two-cycle trigger                                                                                                    |
| X-12.9  | Partial           | Program field on cases, findings and exchanges; program-scoped reads; SNAP-only reviewer test                                                             |
| X-12.10 | Not built         | MARS-E and 42 CFR 431.300-306 tag on Medicaid exchanges and case files                                                                                    |
| X-14.4  | Not built         | Dormant EBT or frozen decision field and worker flag                                                                                                      |
| X-16.10 | Partial           | Error rate stored at flag time, scheduled re-check, rise alert, test                                                                                      |
| X-17.2  | Partial           | Match a reviewer's repeated element to modules; test                                                                                                      |
| X-17.3  | Partial           | Office check on assignment target; cross-office refusal test                                                                                              |
| X-17.6  | Partial           | Rank by change; thin-period message; test                                                                                                                 |
| X-17.7  | Built, not tested | Test                                                                                                                                                      |
| X-18.3  | Partial           | 275.16 definition check; office-over-threshold test; test tying rate to X-15.1                                                                            |
| X-19.6  | Built, not tested | Test that case data is unchanged after ask                                                                                                                |
| X-19.9  | Partial           | State minimum tier, "not settled" wording on every answer, test                                                                                           |
| X-19.10 | Partial           | Rule-set hash and manual edition on the exchange; forced-failure test                                                                                     |
| X-19.12 | Not built         | Name the uncovered part; refuse on engine error; tests                                                                                                    |
| X-19.13 | Not built         | Desk aid and handout generator with edition stamp                                                                                                         |
| X-19.14 | Not built         | Retention and hold on exchanges; sweep that skips held rows                                                                                               |
| X-20.1  | Partial           | Household and client identifiers; source system and load date on the case; no-overwrite guard; test                                                       |
| X-20.5  | Partial           | Match score storage; merge; restore old pairing on unlink; unlink audit test                                                                              |
| X-20.7  | Not built         | Per-state identifier dictionary                                                                                                                           |
| X-20.8  | Partial           | Preview run that counts and rejects without writing                                                                                                       |
| X-20.9  | Not built         | Field list in the adapter request; test                                                                                                                   |
| X-20.10 | Partial           | Written risk assessment; test that no security-question path exists                                                                                       |
| X-20.11 | Not built         | Read-only adapter interface, fixture stub, verified date                                                                                                  |
| X-21.1  | Partial           | Deployment host list that gates every outbound call; blocked-host review test; mode 3 vendor access log                                                   |
| X-21.2  | Partial           | Logo, web address, email sender, legal footer fields; remove hard-coded "QC Platform" (web/src/App.tsx:118, src/auth/totp.ts:21); second-state label test |
| X-21.3  | Not built         | Versioned release package with change notes and rule editions                                                                                             |
| X-21.4  | Not built         | Read-only QA contractor role with configuration, editions, test results, change history                                                                   |
| X-21.5  | Partial           | Records for contractors, appeals, settlements, investment plans; plan history                                                                             |
| X-22.1  | Partial           | Store the rule-set hash in case_results; collect all inputs                                                                                               |
| X-22.2  | Built, tested     | None                                                                                                                                                      |
| X-22.3  | Built, tested     | Test for the full-error-amount gate                                                                                                                       |
| X-22.4  | Partial           | Expose the 53-row list in a route or page; rules in the rule store, not only learned rules                                                                |
| X-22.5  | Partial           | Collect Comparison II inputs on the case; show "required" in the gate and a page                                                                          |
| X-22.6  | Partial           | Item 71 in the SNAP-QCS export and in case_results                                                                                                        |

## Part 4 (Cross-cutting)

| Row  | Checked   | What remains                                                                                      |
| ---- | --------- | ------------------------------------------------------------------------------------------------- |
| S-3  | Partial   | requiredForAll setting is read nowhere; timeout test; state overrides                             |
| S-4  | Not built | Mode setting (1, 2, 3), separate FTI store and key, state-held keys, FTI access log               |
| S-5  | Partial   | TLS 1.2 floor and test; whole-database encryption; FIPS; state-held key                           |
| S-7  | Partial   | Tests for the refusal and scan; separate keys per environment                                     |
| S-8  | Partial   | One config file per state (two today); hosting-mode setting; second-state test                    |
| S-9  | Not built | NIST 800-53 moderate mapping and GovRAMP gap list                                                 |
| S-10 | Partial   | SSN display masking and role split; encrypt case data; test that logs hold no client data         |
| S-11 | Partial   | Retention for case records, audit log, letters; 7 CFR 275 periods; scheduled job                  |
| S-12 | Partial   | Automated axe scan; keyboard and screen-reader evidence                                           |
| S-13 | Partial   | Real backup and restore run; agreed targets                                                       |
| S-15 | Partial   | Tests for policy chat; human decision on chat answers; visible "AI result" label; live model path |
| S-16 | Not built | 7 CFR 277.18 ownership and licence clauses                                                        |
| S-17 | Unchecked | Read 7 CFR 277.18(c); record thresholds                                                           |
| S-18 | Not built | Ownership and commercial-software position and packaging                                          |
| S-19 | Not built | Evidence export for the biennial security review                                                  |
| S-20 | Partial   | UAT scripts, recorded results, phased pilot plan                                                  |
| S-21 | Partial   | Rule and source files are state-named; no test that code and screens carry no state strings       |

## Part 6 (Delaware Q&A)

| Row   | Checked       | What remains                                                             |
| ----- | ------------- | ------------------------------------------------------------------------ |
| DQ-1  | Partial       | Level II Reviewer and Program Compliance Manager roles                   |
| DQ-2  | Not built     | Configurable supervisor and manager workflow editor                      |
| DQ-3  | Partial       | Level I to Level II loop with per-return due date and notice             |
| DQ-5  | Built, tested | None                                                                     |
| DQ-6  | Not built     | Load test at 2x and recorded results                                     |
| DQ-7  | Partial       | Envelopes, USPS presort, certified-mail option                           |
| DQ-8  | Partial       | Latin American Spanish variant, shipped translations, translated screens |
| DQ-9  | Partial       | Word and flat-file types confirmed; unstructured-data intake             |
| DQ-10 | Decision      | Mark as out of first release                                             |
| DQ-11 | Partial       | Okta tenant test; Delaware DTI alignment                                 |
| DQ-12 | Not built     | Production-mirroring test environment, rollout plan, per-module pricing  |
| DQ-13 | Not built     | Hosting-mode config key read by code and docs                            |
