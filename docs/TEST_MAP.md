---
description: 'Lists each Delaware requirement row marked Built, the automated tests that check it, and the rows with no test or only part of one.'
---

# Test map: Delaware rows marked Built to the tests that exercise them

This page links each requirement row to the automated tests that check it. A row counts as covered only when a named test checks its acceptance condition. A gap means no test checks it yet.

{% hint style="info" %}
We checked that every test file and test title on this page exists in `test/`. We did not run the tests for this page. We kept the coverage labels from the review of October 13, 2026, except where the notes below say a row changed. Row ids come from `settings/spec/row-ids.json`.
{% endhint %}

## How the tests are built

- Most tests start the application through `bootWorld` in `test/support.ts`, the same start-up the server uses.
- Tests of pure functions call the function directly. These cover calculation, finding codes, deadlines, rule-set logic and policy rules.
- Run one file with `node --import tsx --test test/<file>.test.ts`. Run all files with `npm test`.

## Coverage labels

| Label          | Meaning                                                                   |
| -------------- | ------------------------------------------------------------------------- |
| Covered        | A named test checks the acceptance condition.                             |
| Partly covered | A named test checks some of the condition. The note says what is missing. |
| Gap            | No test checks it.                                                        |
| Not built      | The feature does not exist, so no test can check it.                      |

## Case workflow

| Row    | Requirement                                                                              | Tests                                                                                                                                                                                                                        | Coverage                                                 |
| ------ | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| DE-1.1 | Case types Active and Negative are required                                              | `delaware.assignment`: "a sampled case must say whether it is Active or Negative; neither is guessed"                                                                                                                        | Covered                                                  |
| DE-1.2 | Reviewer grade on each user                                                              | `delaware.workflow`: "grades: set by the supervisor for their own unit only..."                                                                                                                                              | Covered                                                  |
| DE-1.3 | A supervisor assigns. Only the assignee, the supervisor and permitted roles see the case | `contacts_analytics`: "supervisor unit..."; `policy`: "reviewer reads only the case assigned to them" and "a supervisor reads cases of reviewers who report to them..."; `api`: "API keys: ... reviewer sees only own cases" | Covered                                                  |
| DE-1.4 | The assignment view counts open cases by stage and grade                                 | `delaware.workflow`: the grades test (open cases by stage, agrees with case rows, filter by grade)                                                                                                                           | Covered                                                  |
| DE-2.2 | Stages are defined in configuration                                                      | `delaware.workflow`: "stages come from configuration..."                                                                                                                                                                     | Covered                                                  |
| DE-2.4 | Regional Office outcome is recorded                                                      | `delaware.workflow`: "Regional Office outcomes: only for released cases..."                                                                                                                                                  | Covered                                                  |
| DE-2.5 | Skipping a stage is blocked unless permitted with a reason                               | `delaware.assignment`: "skipping a stage: reviewers cannot; a supervisor needs a reason; the move is recorded as a skip"                                                                                                     | Covered                                                  |
| DE-2.6 | 115-day deadline from the end of the sample month                                        | `deadlines`: "disposal deadline is 115 days after the end of the sample month", "days late is zero on time, counts calendar days after the deadline", "days remaining is negative when overdue"                              | Covered                                                  |
| DB-2   | A review is completed within 115 days, and the deadline is shown                         | `deadlines` (same tests)                                                                                                                                                                                                     | Covered. The screen that shows the deadline has no test. |

## Alerts, letters and notices

| Row                  | Requirement                                                                                     | Tests                                                                                                                                                             | Coverage                                                                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| DE-3.1 to DE-3.5     | Alert rules, defaults, email, daily summary, acknowledge, snooze and escalate                   | `delaware.alerts` (5 tests)                                                                                                                                       | Covered                                                                                                                                  |
| DE-4.1 to DE-4.5     | Letter templates, versions, batches, contact record and due date                                | `delaware.letters` (4 tests: approved templates and versions, merged content and batch files, saved batch PDFs, returned mail recorded on the case)               | Covered                                                                                                                                  |
| DE-4.6               | Returned mail raises an alert                                                                   | `delaware.letters`: "letters: DE-4.6 marking a letter returned raises an alert to the reviewer when a returned-mail rule is on, and none when it is off"          | Covered. The earlier map listed this as a gap.                                                                                           |
| X-11.1               | A letter template renders in a second language                                                  | `letter_language.verify`: "X-11.1: a template renders in a second language..."                                                                                    | Covered                                                                                                                                  |
| X-13.1, X-13.2       | Plain-language summary and reading grade. Spanish fair hearing text                             | `letters.verify`: "X-13.1: a letter opens with its plain-language summary..." and "X-13.2: a Spanish letter carries the Spanish fair hearing text and tagline..." | Covered                                                                                                                                  |
| 7 CFR 273.13, 273.15 | Notice anchor, advance notice, appeal window, aid paid pending, continuances, decision approval | `hearings` (7 tests)                                                                                                                                              | Covered. The alert rules for hearing dates (`hearing_decision_due`, `hearing_compliance_due` in `server/domain/alerts.ts`) have no test. |
| DE-5.2 to DE-5.5     | Contact preference and consent, content limits, delivery status, quiet hours                    | `delaware.notify` (5 tests)                                                                                                                                       | Covered                                                                                                                                  |

## Security and access

| Row    | Requirement                                                                 | Tests                                                                                                                                                                                                                                                                                              | Coverage                                                                        |
| ------ | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| DE-6.2 | The audit log shows tampering                                               | `audit.chain`: "DE-6.2: a row altered outside the app is found, and so is a deleted or reordered link"; `auth`: "audit log is append-only and tampering is detected"; `contacts_analytics`: "audit log: a fork of the chain and TRUNCATE are refused by the database"                              | Covered. The earlier map noted that no test checks that reads are logged.       |
| DE-6.3 | The server checks every request and logs refusals                           | `policy`: the gate tests (for example "the wrong role is denied at every gate with the required role named"); `api`: "session stages..." and "step-up..."; `workflow`: "service adapter can deliver cases but can never decide..."                                                                 | Covered                                                                         |
| DE-6.4 | Local accounts need a second step. Federated accounts use the provider      | `auth`: "login requires MFA enrolment, then TOTP; replay is rejected; audit chain verifies"; `api`: "OIDC: ... local MFA still required"                                                                                                                                                           | Covered                                                                         |
| DE-6.6 | Security events can be exported                                             | `delaware.access`: "security events go to the collector without case content; a collector outage loses nothing"                                                                                                                                                                                    | Covered                                                                         |
| DE-6.9 | Masking outside production                                                  | None. The masking code was removed at the owner's request (commit `e231f43`).                                                                                                                                                                                                                      | Not built. The requirement is still in the specification.                       |
| DE-7.1 | Sign in through Okta (OIDC or SAML)                                         | `api`: "OIDC: authorization code + PKCE against a mock IdP..."; `saml.verify`: "S-1.1: a signed SAML answer creates the account on first sign-in..." and "S-1.2: a SAML answer signed by another key... is refused"                                                                                | Covered. The earlier map said SAML had no test. No Delaware provider is set up. |
| DE-7.2 | Groups map to roles at each sign-in. No mapped group means no access        | `api`: "OIDC: ... JIT provisioning by group"; `saml.verify`: S-1.1                                                                                                                                                                                                                                 | Partly covered. The tests cover first sign-in. Later sign-ins have no test.     |
| DE-7.3 | Accounts are created at first sign-in only for mapped groups                | `api`: "OIDC: ... JIT provisioning by group"                                                                                                                                                                                                                                                       | Covered                                                                         |
| DE-7.4 | A removed or disabled person loses access                                   | `delaware.access`: "disabling an account ends its sessions at once and is logged; you cannot disable yourself"; `idp_recheck`: "a person switched off in the platform is refused at once and at the provider return"                                                                               | Covered                                                                         |
| DE-7.5 | Accept the provider's second-step assertion when the jurisdiction trusts it | `idp_recheck` runs with `trustIdpMfa` on, but no test checks the rule by name. `api` checks the opposite case (the local second step still applies).                                                                                                                                               | Partly covered                                                                  |
| DE-7.7 | Break-glass administrator                                                   | `delaware.access`: "break-glass: not configured means refused; needs two other people to enable; time-limited; closing turns it off; all logged". The test also sets an expiry in the past, runs the sweep and closes a request.                                                                   | Covered. The earlier map said the sweep and close were not checked.             |
| DE-8.1 | Roles and permissions are defined in configuration                          | `policy`: "config defines SOD-1 to SOD-7 with the expected actions", "scope per role", "validateInvariants accepts the shipped config"; `access.states`: "every role has the case read scope the role model gives it, and no other"; `access.settings`: "the administrator never gets case powers" | Partly covered                                                                  |
| DE-8.2 | The same person cannot prepare and approve                                  | `policy`: "SOD-1: a supervisor cannot clear (HG-3) a case they reviewed", "sod() for case:clear and case:amend blocks the case reviewer..."; `rulechanges`: "SOD-4: the proposer cannot decide their own change..."; `workflow`: "full review: ... SoD and step-up enforced"                       | Covered                                                                         |
| DE-8.3 | Role changes are logged. A periodic access report exists                    | `delaware.access`: "access report lists exactly the users and roles in the system; a role change shows in it and in the audit trail"                                                                                                                                                               | Covered                                                                         |

## Rules

| Row    | Requirement                                                         | Tests                                                                                                                                                  | Coverage |
| ------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| DE-9.1 | Rules are held as dated records                                     | `rules.core`, `rules.store`, `rules.hardening`; `calc`: "FY2027 benefit tables are in force for an October 2026 sample month and name their source..." | Covered  |
| DE-9.2 | A case is evaluated with the rules in force at its sample month     | `calc`: "a sample month before October 2026 reads the FY2026 tables..."                                                                                | Covered  |
| DE-9.5 | Rule changes go through proposal, review and approval with evidence | `rulechanges` (all tests)                                                                                                                              | Covered  |

## Reports

| Row    | Requirement                                                | Tests                                                                                                                               | Coverage       |
| ------ | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| DO-4.2 | Reviewers, supervisors and managers see their own measures | `contacts_analytics`: "supervisor unit..."; `workflow`: "statewide roles see nothing before transmission and only results after..." | Partly covered |
| DB-6   | Errors by element, cause, office and month                 | `contacts_analytics`: "analytics: dollar error rate is error dollars over issued dollars..."; `error_rate_data`                     | Partly covered |

## Open items

- DE-6.9 (masking) is not built, and its requirement is still open.
- DE-7.2, DE-7.5, DE-8.1, DO-4.2 and DB-6 are partly covered.
- The hearing alert rules have no test.

{% hint style="warning" %}
Open question for Graham: the specification (Claude Docs, revision 138) holds the full text of each row. Check the "Partly covered" rows against the acceptance condition there.
{% endhint %}

## Update this page

{% stepper %}
{% step %}
Find the test that checks the row. Search `test/` for the row id, because many tests name it in their title or header.
{% endstep %}
{% step %}
Run that file on its own with `node --import tsx --test test/<file>.test.ts`. Fix the test or the code if it fails.
{% endstep %}
{% step %}
Add the file and the exact test title to the row. Set the coverage label.
{% endstep %}
{% endstepper %}
