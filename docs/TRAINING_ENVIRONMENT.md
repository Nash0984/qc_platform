---
description: 'Shows how to start a training deployment that holds only fictional data, and the checks that keep it apart from real cases.'
---

# Training environment

A training deployment is isolated from other agency databases. The repository no longer creates training accounts, cases, rule rows, or default settings automatically. Configure the database and test identities explicitly before starting the application. The one exception is the sample case loader for a public sandbox, described in [Public sandbox with sample cases](#public-sandbox-with-sample-cases).

## Start a training deployment

{% stepper %}
{% step %}
Create an isolated database and apply the schema migrations with `npm run db:migrate`. Startup does not populate application data.
{% endstep %}
{% step %}
Create the intended administrator or test identities through the supported account-provisioning path. There are no shared demo credentials, unless you run the sample case loader.
{% endstep %}
{% step %}
Run `npm run training:start`. The server runs on the `training` settings folder and the `data/training-pgdata` database. It listens on `127.0.0.1` port 3000 unless you set `HOST` or `PORT`.
{% endstep %}
{% step %}
Open the server address and sign in using the account and local sign-in method explicitly configured for training. No shared account or password is created, unless you run the sample case loader.
{% endstep %}
{% endstepper %}

{% hint style="warning" %}
`QCP_ALLOW_DEV_KEY=1` permits a local development data key. Never use it for a deployment that holds real cases.
{% endhint %}

## What keeps it safe

```mermaid
flowchart TD
  A[Start the server] --> D[Server reads the deployment marker]
  D --> E{Marker matches the settings folder?}
  E -->|No| F[Server refuses to start]
  E -->|Yes| G[Server starts and every page shows the training notice]
```

- The settings file `settings/agencies/training/deployment.json` sets `environment` to `training`.
- On the first start, the server records the environment and the agency id in the database table `deployment_marker`. A later start with a different environment or agency id fails with a message that names both. The check is `assertDeployment` in `server/domain/ops.ts`.
- The same check fails the start if the users, cases or audit log hold rows for another agency.
- A production deployment refuses `auth.localSignIn` set to `demo`. `server/config.ts` holds this check.
- `auth.showSampleSignIns` prints the shared sample password on the sign-in page. It is off by default. `server/config.ts` refuses it in production and unless `auth.localSignIn` is `demo`. `auth.sampleSignInsSkipSecondFactor` is described under "Public sandbox with sample cases".
- Every page shows a banner that reads "Training environment" and "Fictional cases only". A test deployment reads "Test environment" and the same second line. The banner is in `portal/components/app/shell.tsx`.
- The list of open decisions shows an item "Live system". The note says the system is set up for training and not for live work (`server/domain/deployment.ts`).

## Scan for real data

`GET /api/ops/identifier-scan` looks for real data in a training or test database. It needs the same permission as reading system status. It returns:

| Result                      | What it counts                                                                    |
| --------------------------- | --------------------------------------------------------------------------------- |
| `casesNotMarkedSynthetic`   | Cases whose number does not start with `SYN-` or match the generated test pattern |
| `casesWithSsnPattern`       | Cases whose data holds text shaped like a Social Security number                  |
| `usersWithRealLookingEmail` | Users whose email does not end in `@example.invalid` or `@demo.example`           |
| `clean`                     | `true` only when all three counts are zero                                        |

The scan refuses to run on a production database. `test/ops.verify.test.ts` tests it.

## Set up training for your jurisdiction

{% stepper %}
{% step %}
Copy the folder `settings/agencies/training` to a new folder in `settings/agencies`.
{% endstep %}
{% step %}
In the new `deployment.json`, change the `brand` block and the `agencyId`. Keep `environment` set to `training`.
{% endstep %}
{% step %}
Pick a database folder that no other deployment uses. Pick your own data key and set it in `QCP_DATA_KEY`.
{% endstep %}
{% step %}
Run the server with `QCP_STATE` set to the new folder name and `QCP_DB_DIR` set to the isolated database folder. The `package.json` script `training:start` shows the form.
{% endstep %}
{% endstepper %}

{% hint style="info" %}
`test/ops.verify.test.ts` loads the `training` settings and checks the environment and the scan. No test starts the server with `npm run training:start`.
{% endhint %}

## Public sandbox with sample cases

`npm run sandbox:load` fills a training database with invented cases, so a visitor sees a working QC unit. It is for a public demonstration site. The passwords below are public on purpose. They guard invented data only.

### Sign in

| Sign-in                         | Role                            | Password                    |
| ------------------------------- | ------------------------------- | --------------------------- |
| `qc_supervisor@example.invalid` | QC supervisor (`qc_supervisor`) | `Open-Sandbox-Visitor-2026` |
| `qc_director@example.invalid`   | QC director (`qc_director`)     | `Open-Sandbox-Visitor-2026` |
| `qc_reviewer@example.invalid`   | QC reviewer (`qc_reviewer`)     | `Open-Sandbox-Visitor-2026` |
| `policy_staff@example.invalid`  | Policy staff (`policy_staff`)   | `Open-Sandbox-Visitor-2026` |

The password is the constant `DEMO_PASSWORD` in `server/domain/sample_sign_ins.ts`. It is the only place that holds it. After the password, the site asks each visitor to register a passkey, because the agency sign-in rules still apply. The optional skip below changes this for three of the four sign-ins.

The sign-in page lists these four sign-ins and the password when the agency setting `auth.showSampleSignIns` is `true`. The training agency turns it on. Each sign-in has a **Use** button that fills in the email and password. The visitor still presses **Sign in**. Other agencies leave it off.

Four reviewers work in the supervisor's unit. One is the public QC reviewer above. The other three have a random password that nobody keeps, so nobody can sign in as them. A service account named "Sample case extract" delivers the cases, as the eligibility system extract would. It cannot sign in.

### Skip the passkey for the sample sign-ins (off by default)

A public visitor has no passkey to register, so the site stops them at "Register a passkey or security key". One setting lifts that stop for the public sample sign-ins only. It is off by default.

- Setting: `auth.sampleSignInsSkipSecondFactor` in the agency settings. Default `false`.
- The training agency turns it on, in `auth` in `settings/agencies/training/deployment.json`, beside `showSampleSignIns`. The public sandbox runs that agency.
- It works only with `environment` `training`, `auth.localSignIn` `demo` and `auth.showSampleSignIns` `true`. `server/config.ts` refuses the setting in production, in a test deployment and without the other two. The sign-in code checks the environment again.
- It covers the QC supervisor, the QC reviewer and policy staff. The public QC director sign-in still asks for a passkey, so a visitor cannot use it. While the setting is on, the sign-in page leaves the QC director out of its list. The owner decided this on 2026-12-01. The flag `skipsSecondFactor` on each entry of `DEMO_SIGN_INS` in `server/domain/sample_sign_ins.ts` holds the choice.
- Fictional data only. Every other account keeps the passkey rule: real emails, accounts with extra roles, the break-glass account, service accounts, accounts from an identity provider or SCIM, and holders of a privileged role (`accountManagement.privilegedRoles`). An account that already has a passkey or app code uses it as usual.
- A skipped session has no second factor. It runs at assurance level 1 and has no second-factor time. The server refuses every human gate to such a session, because a gate needs level 2. The table below lists each gate from `settings/policy/base.json`.
- When the server refuses a gate for a skipped session, it says: "The public sample sign-in cannot make this decision, because it has no second sign-in step. An agency account with a passkey or security key can."
- A skipped session also cannot add a passkey or app code, and cannot confirm its identity again.

| Gate  | Role that holds it | What it decides                                                      | Skipped session                       |
| ----- | ------------------ | -------------------------------------------------------------------- | ------------------------------------- |
| HG-1  | QC reviewer        | Case findings and the Item 8 result                                  | Works. The server has no gate check.  |
| HG-2  | QC reviewer        | Accept or reject a model or risk suggestion                          | Refused                               |
| HG-3  | QC supervisor      | Clear or return a completed review, and reopen a case                | Refused                               |
| HG-4  | QC reviewer        | Data-quality exceptions on incoming cases                            | Refused                               |
| HG-5  | QC director        | Release a batch to FNS                                               | Refused. No skipped sign-in holds it. |
| HG-6  | QC director        | Answer an agency dispute; request arbitration                        | Refused. No skipped sign-in holds it. |
| HG-7  | QC director        | Accept or reject a change to a policy parameter                      | Refused. No skipped sign-in holds it. |
| HG-8  | QC director        | Approve a change to what a role may do                               | Refused. No skipped sign-in holds it. |
| HG-9  | Security manager   | Concur in a change to what a role may do                             | Refused. No skipped sign-in holds it. |
| HG-10 | QC director        | Switch the extra check list on or off, or change its rules           | Refused. No skipped sign-in holds it. |
| HG-11 | QC director        | Approve a mapping from the eligibility-system extract                | Refused. No skipped sign-in holds it. |
| HG-12 | QC director        | Approve a change to help contacts and help topics                    | Refused. No skipped sign-in holds it. |
| HG-13 | Security manager   | Reset another person's passkeys after a lost key                     | Refused. No skipped sign-in holds it. |
| HG-14 | Security manager   | Approve a privileged role request, or turn on an account that has it | Refused. No skipped sign-in holds it. |

What this means for a visitor with a skipped session:

- The gates are not the only limit, and most things are open. Only the human gates, adding a passkey or app code, confirming identity again, removing a person in an account review and linking a Clerk account ask for a second factor. Every other service checks only the role's permissions. A skipped session at level 1 passes all of them.
- The QC reviewer cannot accept or reject a suggestion or an intake exception (HG-2, HG-4). A case with one open cannot move past determination.
- The QC supervisor cannot clear, return or reopen a case (HG-3). A case cannot finish.
- Policy staff holds no gate role, so the gates do not change what policy staff can do.
- The table lists every gate. The roles that do not skip, QC director and security manager, keep the passkey rule.

#### What a skipped session can change that other visitors see

The list comes from the permissions of `qc_supervisor` and `qc_reviewer` in `settings/policy/base.json`. `settings/agencies/training/policy.json` narrows only policy staff, so these two roles keep every permission. A search of `server/` found no level or second-factor check in any service these permissions open. The one exception is the gates in the table above.

The sample reset puts back the sample accounts, roles, cases, clearances, review tasks and the two plans (see "What it puts back"). It does not put back anything in the table below. These changes stay until someone rebuilds the database, and every later visitor sees them.

| Skipped role  | Permission                                                                                             | What a visitor can change                                                                                  | Does the reset undo it?                |
| ------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| QC supervisor | `hearing:configure`                                                                                    | The notice day counts: appeal window, aid paid pending, advance notice, compliance and the continuance cap | No                                     |
| QC supervisor | `hearing:manage`, `hearing:decide`                                                                     | Hearing notices, requests, schedules, continuances, withdrawals and hearing decisions                      | No                                     |
| QC supervisor | `doc:retention:manage`                                                                                 | A document's retention category and keep-until date, holds, the retention sweep and disposal proposals     | No                                     |
| QC supervisor | `sample:manage`                                                                                        | The sampling frame and yearly plan, the sample list, quality assurance reports and errors, alert rules     | No                                     |
| QC supervisor | `wage:load`                                                                                            | Wage data rows and batches                                                                                 | No                                     |
| QC supervisor | `letter:approve`, `letter:send`                                                                        | Approve letter templates, and make and send letters (a letter with no saved PDF is removed)                | Only letters with no PDF               |
| QC supervisor | `language:manage`                                                                                      | Languages, taglines, legal wording, the plain-language word list and the public glossary                   | No                                     |
| QC supervisor | `training:manage`, `training:verify`                                                                   | Training modules, lessons, assignments and desk aids                                                       | No                                     |
| QC supervisor | `mailroom:work`, `mailroom:withdraw`, `mailroom:reassign`                                              | Mailroom items: route, withdraw and reassign                                                               | No                                     |
| QC supervisor | `dispute:respond`, `person:review`, `call:handle`, `second_look:work`, `doc:verify`, `doc:upload:unit` | Dispute records, person links, call records, extra check list work, document checks and uploads            | No                                     |
| QC supervisor | `case:assign`, `case:amend:unit`, `case:move_stage`, `case:second_party_review`, `hitl:queue:unit`     | Case assignment, case fields and stage moves on sample cases                                               | The case rows yes; the case history no |
| QC reviewer   | `letter:send`, `doc:upload:assigned`                                                                   | Letters and uploaded documents on assigned cases                                                           | Only letters with no PDF               |
| QC reviewer   | `mailroom:withdraw`, `call:handle`, `second_look:work`, `audit:work:assigned`                          | Mailroom withdrawals, call records, extra check list work and quality assurance audits                     | No                                     |
| QC reviewer   | `case:work:assigned`, `case:submit:assigned`                                                           | Fields, findings and submission of assigned cases                                                          | The case rows yes; the case history no |

The audit log records every one of these changes under the visitor's account, and the reset never removes audit entries.

The owner can close this. Narrow `qc_supervisor` and `qc_reviewer` in `settings/agencies/training/policy.json`, as was done for `policy_staff`. To stop the changes that survive a reset, these permissions would have to go: for the QC supervisor `hearing:configure`, `hearing:manage`, `hearing:decide`, `doc:retention:manage`, `sample:manage`, `wage:load`, `letter:approve`, `letter:send`, `language:manage`, `training:manage`, `training:verify`, `mailroom:work`, `mailroom:withdraw`, `mailroom:reassign`, `dispute:respond`, `person:review` and `call:handle`; for the QC reviewer `letter:send`, `doc:upload:assigned`, `mailroom:withdraw`, `call:handle` and `audit:work:assigned`. Removing them also removes those screens from the demonstration. This change does not edit that file.

- Each skipped sign-in writes `auth.sample_second_factor_skipped` to the audit log, after the `auth.password` entry, which shows `next` as `full`.
- A password that must change and a locked account act as before.

### What the sample data holds

- Nine finished months of reviews, 27 to 38 cases a month, with a different error rate each month. The error rate forecast (`/api/reports/error-rate-forecast`) returns a forecast from them.
- Errors on earned income (element 311), shelter costs (363) and household composition (150), each with a dollar amount. Some are over the error tolerance and some are under it. The tolerance comes from the rule records, not from the loader.
- Twelve open cases in the QC supervisor's unit: four unassigned, five assigned and three returned to a reviewer.
- Case numbers start with `SYN-` and every email ends in `@example.invalid`. `GET /api/ops/identifier-scan` reports clean after the load. The households are invented.
- Only the federal SNAP rule records in `settings/rules`, with their citations. No state files and no new rules.

Reviews older than the open months are written already finished. Running each one through every stage would take about a second a case. The open cases and the returned cases run through the real case service.

### Roles and what they cannot do

The sandbox uses five roles from `settings/policy/base.json`: `qc_supervisor`, `qc_director`, `qc_reviewer`, `policy_staff` and the delivery role `service_adapter`. None of them can manage user accounts, grant roles or read or verify the audit log. None can change settings. Only the director can read settings and propose a parameter change, and a proposal changes nothing until someone else approves it. A test (`test/sample_case_loader.test.ts`) lists the permissions of each role and fails if one appears that it does not expect.

- The QC supervisor can still manage letter languages, hearing options, document retention schedules and training modules for the agency.
- The QC director holds five configuration and access permissions: `config:read`, `param:propose`, `access:read`, `access:approve` and `breakglass:approve`. They let the director read settings, propose a parameter change, and approve access requests. The `qc_director` role is a privileged role in `settings/policy/base.json`.

- The QC reviewer works the cases assigned to them: reading, field work, findings, notes and documents, and the Extra check list review. The sign-in owns assigned cases, returned cases and some finished reviews, so a visitor sees real work. The reviewer cannot clear, return, reassign or reopen a case, and holds no user, settings, access, audit log or operations permission.
- Policy staff is read only in this agency. The role in `settings/policy/base.json` can also propose a parameter change and write letters, training and corrective action plans. The file `settings/agencies/training/policy.json` replaces that list with four reads: state analytics, corrective action plans, the Extra check list and the results of the allotment recompute. Policy staff here cannot propose, write, manage or create anything, and cannot read settings. Other agencies keep the full role. The role name and the sign-in id stay `policy_staff`.

Nobody here holds the software owner, system administrator or security roles.

### Corrective actions

The director has two open corrective action plans on element 311, the element with the most errors. One waits for approval and one is a draft. Nobody approves a plan they wrote, so the plans stay open.

### Extra check list

The loader asks the real monthly run to start. The run needs an approved list that is turned on, and that approval needs a back-test on labelled cases. Invented cases cannot supply that evidence, so the run is refused and the list stays empty. The loader writes no Extra check list rows by hand.

### Safety limits

- The loader refuses to run unless the settings folder is the training agency and the environment is `training`. It also refuses when `NODE_ENV` is `production`.
- It sends no mail or text. It starts no notification provider, drafts no upload file for the Federal office and records no send. Leave `SMTP_URL`, `SMS_GATEWAY_URL` and the other `NOTIFY_` settings unset on the host.
- It needs an empty database or one it already filled. A database with users or cases from an earlier run that stopped part way is refused. Remove the database folder and start again.
- A second run finds the planned cases and changes nothing.

### Start it on a small host

Use the start command `npm run sandbox:load && npm run training:start`. The first part builds the data. The second part starts the server on it. Two steps in one command keep the server code free of sandbox code, and the load runs again on each restart because the embedded database folder is empty then.

Settings for the host:

| Setting       | Value                                                                    |
| ------------- | ------------------------------------------------------------------------ |
| Build command | `npm ci && pnpm --dir portal install --frozen-lockfile && npm run build` |
| Start command | `npm run sandbox:load && npm run training:start`                         |
| `HOST`        | `0.0.0.0`                                                                |
| `BASE_URL`    | the public https address of the site                                     |
| `NODE_ENV`    | `development` (not `production`)                                         |

Letter PDFs are off for the training agency (`letters.pdfEnabled` is `false` in `settings/agencies/training/deployment.json`). The letters page then says "Letter PDFs are turned off for this agency. The letter text is still on the screen."

### Hosted Postgres setup

Use this order on a hosted Postgres server such as Neon. It needs two logins. The migration login makes the schema and the settings. The app login holds the table rights and loads the cases. The embedded database needs none of this.

| Setting               | Holds                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL_DIRECT` | The migration login, at the direct address. Example: `postgres://migration_user@db.example.test/qcp`.              |
| `DATABASE_URL`        | The agency's app login. Example: `postgres://qcp_app_training@db.example.test/qcp`. Use it only after step 3.      |
| `DB_LOGIN_PASSWORD`   | The new password for `npm run db:login`. It needs 24 characters or more. Never put a password on the command line. |

Before step 1, the host's administrator makes a migration login that can make roles and databases (`CREATEROLE`, `CREATEDB`), owns the database and is not a superuser. The administrator also runs `CREATE EXTENSION vector;` in the database once. Do not make the app login in the provider's console.

1. Make the schema and the roles as the migration login. The run also lets that login take the `qcp_owner` role, which it needs for steps 2 and 3:

   ```bash
   DATABASE_URL_DIRECT=postgres://migration_user@db.example.test/qcp npm run db:migrate
   ```

2. Write the agency settings as the migration login. The command takes `qcp_owner` for one transaction and gives it back:

   ```bash
   QCP_STATE=training DATABASE_URL_DIRECT=postgres://migration_user@db.example.test/qcp npm run agency:configure
   ```

3. Make the app login, still as the migration login. Pass the new password in `DB_LOGIN_PASSWORD`. The agency id for training is `training-state`:

   ```bash
   DATABASE_URL=postgres://migration_user@db.example.test/qcp npm run db:login -- --login qcp_app_training --agency training-state --purpose app
   ```

   Neon refuses a password hash and says "Neon only supports being given plaintext passwords". Add `--plaintext-password` there. The script then sends the password as text, and Neon hashes it. The default sends a hash, so the plain password never leaves your computer. Use the option only where the host needs it, because a host that logs statements can record the text. Reporting and audit logins use the same command with `--purpose reporting` or `--purpose audit_read`.

4. Load the cases. Set both URLs. The loader sets up the database as the migration login, then loads the cases as the app login:

   ```bash
   DATABASE_URL=postgres://qcp_app_training@db.example.test/qcp DATABASE_URL_DIRECT=postgres://migration_user@db.example.test/qcp npm run sandbox:load
   ```

   Start the server with `DATABASE_URL` only. It does not need the migration login.

`test/hosted_postgres_setup.test.ts` runs steps 1 to 4 on a throwaway Postgres server, as a login with no superuser rights. It starts the server from `QCP_PG_BIN`, or from `pg_config --bindir`, and skips when neither is found.

### Scheduled reset

A scheduled reset puts the sample data back, so one visitor's changes do not reach the next. **It is off by default. The training agency turns it on** with this block in `settings/agencies/training/deployment.json`:

```json
"sampleReset": {"enabled": true, "intervalHours": 24, "atHour": 3}
```

| Setting                     | Meaning                                                                                                                   | Default |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------- |
| `sampleReset.enabled`       | Turns the reset on. A production deployment refuses `true`.                                                               | `false` |
| `sampleReset.intervalHours` | Reset when the last reset is this many hours old. The block above uses 24.                                                | `24`    |
| `sampleReset.atHour`        | Also reset once this hour (0 to 23) has come since the last reset. The hour is in `accountManagement.workHours.timeZone`. | none    |

With the block above, the data resets every 24 hours, and also once 3 a.m. has come since the last reset. On a day when the clock skips the hour, the reset runs when the clock first passes it. On a day when the clock repeats the hour, it runs on the first pass only. Change `intervalHours` for any other schedule.

**What it keeps.** The reset does not touch:

- the software owner account, and any other user the loader did not make
- cases a visitor added
- the audit log, which stays in its hash chain and gains one entry per reset, `sample_data.reset`, with the setting values and counts
- the rule records, the agency settings and the migrations

**What it puts back.** When the loader finishes, it records only the rows it made, in the tables `sample_reset_rows` and `sample_reset_state`:

- its eight accounts and their roles
- the cases whose number starts with `SYN-`
- the clearances and review tasks of those cases (a locked case keeps its own, see below)
- the two corrective action plans and their events

Only two database functions write the recording. `sample_reset_record` records once, only when no user other than the sample accounts exists, and only for plain `@example.invalid` emails and roles that are not owner, administrator or security roles. `sample_reset_finish` stores the database clock and the result of a reset and adds one to the count, which stops at 1,000,000 and never fails. The caller cannot name a time. A person who can run SQL with the app login can still call it to move the last reset time to now, which delays the next due reset. The app login cannot insert, change or delete a row in either table. Both functions run as the owner role with a fixed search path. The recording never holds another user's password hash. Before a reset changes anything, it checks every recorded row against the recorded list of sample emails and roles. One bad row stops the whole reset with "The recording is not trusted", and nothing changes. A reset writes each recorded row back. This includes the public password, the second factor and the other settings of the four public sign-ins. It writes only the columns that were recorded, so a column added later keeps its value.

**What it removes.** A reset removes only these rows:

- sessions, passkeys, authenticator secrets and API keys of the sample accounts
- roles that visitors added to a sample account
- clearances and review tasks that visitors added to a sample case
- plan events that visitors added to a sample plan
- letters on a sample case that have no saved PDF

**What it leaves.**

- Case history (`case_events`) and the sample list (`sample_list`) are append-only. A visitor's stage moves and assignments stay in the history. The sample cases themselves are never deleted, because these tables point to them.
- A letter with a saved PDF stays. The table of PDFs is append-only.
- A case that a visitor cleared or sent to the Federal office is locked by the database. The reset leaves that case and every row that points to it, and counts it in `lockedCases`. The finished sample months are already locked, so visitors cannot change them.

If visitors clear open cases, the open work shrinks until you rebuild the database. The last result is in `sample_reset_state.last_result`.

**How it catches up on a sleeping host.** Render says a free web service that gets no inbound traffic for 15 minutes spins down (render.com/docs/free, read 2026-11-30). That page lists no scheduled jobs for free services. So the server checks whether a reset is due when it starts, and again every five minutes. The time of the last reset is in `sample_reset_state`. A service that wakes after the due time resets first, then serves visitors.

A visitor who arrives during a reset sees "The sample data is being reset. This takes under a minute. Try again in a minute." Pages, files and `/api/health` still load. This message comes from the server that runs the reset. If two servers share one database, the other server keeps serving, and its writes wait until the reset ends. A database lock lets only one server reset at a time.

**Turn it on.**

1. Add the `sampleReset` block above to the agency's settings. The training agency already has it.
2. Set `QCP_SCHEDULER=1` on the host. The timer runs only with it. It also starts the other background timers that the server runs with that setting. `npm run training:start` sets it, because a training deployment runs on one server. It also sets `NOTIFY_ALLOW_CONSOLE=1`, so the household notice timer saves its messages and sends none. Without it, the timer logs an error every minute that the `console` notification provider is not registered, because the shared settings name the `console` provider.
3. Run `npm run db:migrate` as the migration login. Migration 025 adds the two tables.
4. A database that the loader fills after this change records its state on its own.
5. A database loaded before this change has no recording. When the reset is on, the next start of `npm run sandbox:load` records it and prints "Recorded ... sample rows". It refuses when any user other than the loader's accounts exists, such as the owner account. Then it prints why, records nothing and lets the server start. If the owner account already exists, load a new database instead. `npm run sandbox:load -- --record-current` records by hand, and refuses when a state is already recorded.

**Remove the recording.** `sample_reset_rows` holds the password hashes of the sample accounts only. The app login cannot change or delete it. To purge it, connect as the migration login, run `SET ROLE qcp_owner`, then delete the rows of `sample_reset_rows` and `sample_reset_state`. Row security does not bind the owner role on these two tables, and a test runs this exact purge. No superuser is needed. The reset then does nothing until a new recording, which needs a new database because the recording refuses when the owner account exists.

**If it fails.** The server writes "sample data reset failed" to its log and tries again in five minutes. A failed reset undoes itself, so the data stays as it was. To run one by hand, use `npm run sandbox:reset` with the same settings as the loader. It resets now, whether or not one is due, and prints the counts. It refuses in production, outside a training or test deployment, and when `sampleReset.enabled` is off. A "Kept rows" line means the database refused to delete those rows, and they stay.

### Memory

Measured on 2026-11-30 with the data loaded (Node 26.13.1, resident memory of the server process):

| Setup                                        | Memory            |
| -------------------------------------------- | ----------------- |
| Server on the embedded database (PGlite)     | 548 MB            |
| Server on a Postgres server (`DATABASE_URL`) | 295 MB            |
| Chromium for letter PDFs, after one PDF      | about 300 MB more |

A host with a 512 MB limit fits the server only on a Postgres server, with letter PDFs off. The embedded database alone is over 512 MB. With a Postgres server the sample cases stay between restarts, so the second run changes nothing. Set `QCP_DATA_KEY` to 64 hex characters in that case, so a restart does not make a new data key.
