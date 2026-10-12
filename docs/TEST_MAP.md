# Test map: Delaware rows marked Built to the tests that exercise them

Drafted 2026-10-12 from test titles. A row is "covered" only when a named test checks its acceptance condition. "Gap" means no test checks it yet. Status in the specification changes only after the named tests have run and passed.

Every test builds its world through `bootWorld` in `test/support.ts` (the app's own start-up). Pure-function tests (calculation, findings codes, deadlines, rule-set logic, policy rules) call the function directly.

| Row | Requirement (short) | Tests | Result |
|---|---|---|---|
| DE-1.1 | Case types Active and Negative required | none found | Gap |
| DE-1.2 | Reviewer grade on each user | none found | Gap |
| DE-1.3 | Supervisor assigns; only assignee, supervisor, permitted roles see it | contacts-analytics: "supervisor unit..."; policy: "reviewer reads only the case assigned to them", "a supervisor reads cases of reviewers who report to them..."; api: "API keys: ... reviewer sees only own cases" | Covered |
| DE-1.4 | Assignment view counts by stage and grade | none found | Gap |
| DE-2.2 | Stages defined in configuration | none found | Gap |
| DE-2.4 | Regional Office outcome recorded | none found | Gap |
| DE-2.5 | Stage skipping blocked unless permitted with reason | none found | Gap |
| DE-2.6 | 115-day deadline from end of sample month | deadlines: "disposal deadline is 115 days...", "days late...", "days remaining is negative when overdue" | Covered |
| DE-3.1 to DE-3.5 | Alert rules, defaults, email, digest, acknowledge/snooze/escalate | none found | Gap |
| DE-4.1 to DE-4.6 | Letter templates, versions, batch, contact record, due date, returned mail | contacts-analytics "draft letter..." touches DE-4.1 only | Gap (DE-4.1 partial) |
| DE-5.2 to DE-5.5 | Contact preference and consent, content limits, delivery status, quiet hours | none found | Gap |
| DE-6.2 | Tamper-evident audit log | auth: "audit log is append-only and tampering is detected"; contacts-analytics: "audit log: a fork of the chain and TRUNCATE are refused by the database"; auth: "login requires MFA enrolment... audit chain verifies" | Covered (reads logged: not checked) |
| DE-6.3 | Every request checked on the server; refusals logged | policy: gate tests; api: "session stages...", "step-up..."; workflow: "service adapter... can never decide" | Covered |
| DE-6.4 | Local accounts need a second factor; federated use IdP | auth: "login requires MFA enrolment, then TOTP; replay is rejected"; api: "session stages...", "OIDC: ... local MFA still required" | Covered |
| DE-6.6 | Security events exportable | none found | Gap |
| DE-6.9 | Masking outside production | none found | Gap |
| DE-7.1 | Sign in through Okta (OIDC or SAML) | api: "OIDC: authorization code + PKCE against a mock IdP" (OIDC only; SAML not tested; no Delaware tenant) | Partly covered |
| DE-7.2 | Groups map to roles at each sign-in; no mapped group, no access | api: "OIDC: ... JIT provisioning by group" | Covered for first sign-in; later sign-ins not checked |
| DE-7.3 | Accounts created on first sign-in only for mapped groups | api: "OIDC: ... JIT provisioning by group" | Covered |
| DE-7.4 | Removed or disabled user loses access within TBD minutes | none found | Gap |
| DE-7.5 | Accept Okta MFA assertion when the state trusts it | api OIDC test checks the opposite case (local MFA still required) | Partly covered |
| DE-7.7 | Break-glass administrator | none found | Gap |
| DE-8.1 | Roles and permissions defined in configuration | policy: "config defines SOD-1 to SOD-4...", "scope per role", "validateInvariants accepts the shipped config" | Partly covered |
| DE-8.2 | Same person cannot prepare and approve | policy: "SOD-1...", "sod() for case:clear and case:amend..."; rulechanges: "SOD-4..."; workflow: "full review... SoD and step-up enforced" | Covered |
| DE-8.3 | Role changes logged; periodic access report | none found | Gap |
| DE-9.1 | Rules held as dated records | rules.core, rules.store, rules.hardening, calc: "FY2027 benefit tables are in force..." | Covered |
| DE-9.2 | Case evaluated with rules in force at sample month | calc: "a sample month before October 2026 reads the FY2026 tables" | Covered |
| DE-9.5 | Rule changes go through proposal, review, approval with evidence | rulechanges: all tests | Covered |
| DO-4.2 | Reviewer, supervisor, manager see their own measures | contacts-analytics: "supervisor unit..."; workflow: "statewide roles see nothing before transmission..." | Partly covered |
| DB-2 | Completed within 115 days; shown | deadlines tests | Covered (display not tested) |
| DB-6 | Errors by element, cause, office, month | contacts-analytics: "analytics: dollar error rate..."; error-rate-data | Partly covered |

Counts (43 rows, ranges counted individually): covered 12, partly covered 6, gap 25. The gap rows are the work for the rest of batch 1. The mapping is by test title, so each "Covered" is confirmed only when the named tests pass and their assertions match the row's acceptance check.
