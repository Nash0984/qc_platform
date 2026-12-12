---
description: 'How qc-platform connects to Postgres, keeps agencies apart, changes the schema, loads rules, and backs up and restores a hosted database.'
---

# Database

qc-platform targets Postgres 18. Development and tests use an embedded copy (PGlite 0.5.8, which reports PostgreSQL 18.3). Hosted environments use Neon. The hosted database runs Postgres 17.12, read from Neon on December 12, 2026, so the tests run on a newer major version than the host.

{% hint style="info" %}
Open question for Graham: the project name, region, plan, Postgres version and database name were read from Neon on December 12, 2026. The Neon plan limits, the Neon compliance status and the schema owner were not rechecked. The fetch of the Neon pages was blocked on October 23, 2026. Please confirm them before launch.
{% endhint %}

Read from Neon on December 12, 2026: the hosted project is named `qc-platform`, in AWS us-east-1, on the Neon Free plan. Its database is `neondb`, about 22 MB, with 41 migrations applied and the `vector` extension installed. The project was renamed from `qc-platform-sandbox` that day. Look up the project ID in the Neon console. This page does not copy it.

An older project, now named `qc-platform-old`, runs Postgres 18.7 with one migration applied and no `vector` extension. Nothing uses it. It was not deleted.

No one has checked that the rows in the hosted database are correct. The checks only counted tables and migrations. The login the Neon tool used on this database is `neondb_owner`, so confirm the owner name before you follow the reset steps below, which name `qcplatform_owner`.

## Connect to the database

| Setting               | What it holds                                                                                                                                                                                               |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | The agency's app login, at Neon's pooled address (the host ends in `-pooler`). The running server uses it.                                                                                                  |
| `DATABASE_URL_DIRECT` | The migration login, at Neon's direct address (no `-pooler`). `npm run db:migrate` uses it; outside production the server does too.                                                                         |
| `DATABASE_POOL_MAX`   | The number of connections this server keeps open. The default is 10.                                                                                                                                        |
| `QCP_DATA_KEY`        | 64 hex characters. It encrypts one-time-code seeds and other secrets at rest. Every server for one database must use the same key.                                                                          |
| `QCP_AUDIT_KEY`       | 64 hex characters, optional. It keys the audit log with HMAC-SHA-256. Every server for one database must use the same key. Once the log holds a keyed row, a server without the key cannot write or verify. |
| `QCP_DB_DIR`          | The folder for the embedded database. The default is `data/pgdata`. The server uses it only when `DATABASE_URL` is empty.                                                                                   |
| `DB_LOGIN_PASSWORD`   | The password for `npm run db:login` when it makes an agency login.                                                                                                                                          |

`.env.example` lists every setting the server reads. Nothing loads that file. Set the names in the shell or in your host's secret store.

Keep `QCP_DATA_KEY` in a secret store and export it before you run `scripts/first_admin.sh`. The script saves only the connection string to `qcp-secrets.env`, and git ignores that file. A connection string carries a password.

## How agencies stay apart

The administering agency is the "State agency" of [7 CFR 271.2](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-271/section-271.2). The regulation defines it as the agency that runs SNAP with its local offices, or an approved Indian tribal organization. In this page, `agency_id` names the agency that owns a row. `jurisdiction` names a geographic or legal unit such as US, DE, DC, NYC or VI. One agency can cover several jurisdictions.

- **One database per agency.** Each agency has its own Neon project. This is the "maximum extent possible" separation that CMS ARC-AMPE control AC-03 and IRS Publication 1075 section 3.3.1 ask for.
- **The database is the separation.** A login reaches one database, so it cannot read another agency's rows. Row-level security adds a second check inside a shared database: migration `015_shared_database_tenant_isolation.sql` gives every table with an `agency_id` column the policy `qcp_tenant_isolation`, which lets the app, reporting and audit logins see only rows of the agency their login maps to.
- **Every row names its agency.** Every table has an `agency_id` column except `schema_migrations`, `db_login_agency` and `workflow_marks` (stage positions, no personal data). Rows can later be exported or linked across agencies.
- **The login sets the agency.** The function `qcp_current_agency()` reads the agency from `session_user` through the table `db_login_agency`. Only the migration login can change that table. The app cannot fake its agency. `SET ROLE` changes only `current_user`, and `SET SESSION AUTHORIZATION` needs a superuser.
- **Start-up check.** The server checks that its login belongs to its configured agency (`server/db/agency.ts`). It stops if not. In production it also refuses to run as the migration login.

Each login joins one group role. The roles follow least privilege (NIST SP 800-53 AC-6).

| Group role       | What it can do                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------- |
| `qcp_app`        | Read and write the agency's tables. It cannot change or delete the audit log (AU-9) or the login map.   |
| `qcp_reporting`  | Read the agency's tables except sign-in secrets. It cannot write.                                       |
| `qcp_audit_read` | Read the agency's audit log. Nothing else.                                                              |
| `qcp_owner`      | Owns every table and function. No login has its rights by default.                                      |
| Migration login  | Holds `qcp_owner` `WITH INHERIT FALSE, SET TRUE`, so it changes tables only after `SET ROLE qcp_owner`. |

The migration runner (`server/db/client.ts`) makes these roles before the schema runs, because only a login with CREATEROLE may make a role. It refuses a role made earlier with LOGIN, SUPERUSER, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION, and a migration login that inherits `qcp_owner`. It runs the schema files as `qcp_owner`. A manual change to a table runs `SET ROLE qcp_owner` first. Roles are shared by every database on a Postgres server, so give each agency its own server (a Neon project, an RDS instance). `test/pg.contract.test.ts` installs the schema as an operator with CREATEROLE and CREATEDB but no superuser rights, as managed Postgres gives.

`test/agency_separation.test.ts` holds 21 tests. They prove each grant with real logins and also cover `db_login`, `create_admin` and `db_check`. `create_admin` makes an agency administrator (a role that holds `user:admin`, from the settings) only while no active account in the agency holds such a role. With `--security-manager` it makes a holder of the role that decides gate HG-14 (read from the settings) only while no active account in the agency holds it, so a privileged role request has someone to approve it. Either can run first, and the same runs recover an agency whose holders were all turned off. The count and the new account share one transaction under a per-agency advisory lock. Each prints a one-time password once, which the person changes at first sign-in, and writes a `user.create` audit row with `via: create_admin`.

{% hint style="warning" %}
The FedRAMP penetration test guidance (section 3.1.4) still asks for an agency-to-agency test on two live agencies before launch. No such test is in the repository.
{% endhint %}

### Known limits

- The schema adds `agency_id` to 18 tables that had none, with no backfill. It runs only on an empty database. That holds before launch. After launch, add a numbered migration that backfills from the parent row.
- Reporting logins read every table except the sign-in secrets and the login map. The excluded tables are `totp_secrets`, `webauthn_credentials`, `sessions`, `challenges`, `api_keys` and `db_login_agency`. They also cannot read `users.password_hash`.

### Add an agency login

{% stepper %}
{% step %}
Do not make the login in Neon's console. Those logins join `neon_superuser`, which holds more rights than the app needs. `npm run db:login` refuses a login with superuser rights.
{% endstep %}

{% step %}
Set `DB_LOGIN_PASSWORD` to a new password of at least 24 characters. Run the script with the migration login:

```bash
npm run db:login -- --login qcp_app_delaware --agency delaware --purpose app
```

The `--purpose` value is `app`, `reporting` or `audit_read`. The script makes the login with SQL, grants its group role and maps it, all in one transaction. The map write runs after `SET LOCAL ROLE qcp_owner`, because the migration login owns no table. The password never goes on the command line.

By default the script turns the password into a SCRAM-SHA-256 verifier on your computer, so the database and its logs never see the plain password. Neon refuses a verifier ("Neon only supports being given plaintext passwords"). On Neon add `--plaintext-password`. The script then sends the password as text and Neon hashes it. A host that logs statements can record that text. The deployment migration steps are in [Run migrations at deploy](#run-migrations-at-deploy).
{% endstep %}

{% step %}
Put that login's pooled address in the server's `DATABASE_URL`.
{% endstep %}
{% endstepper %}

## Federal tax information

The product accepts federal tax information (FTI). The income and eligibility verification match under 7 CFR 272.8 brings IRS unearned income into household records. IRS Publication 1075 section 3.3.1 requires a FedRAMP-authorized cloud for FTI. The old page said Neon lists no FedRAMP authorization ([Neon compliance](https://neon.com/docs/security/compliance)). That page was not rechecked.

The decision of October 16, 2026 was to keep FTI in its own labeled tables in a second database on a FedRAMP-authorized Postgres, for example AWS RDS in GovCloud, with Publication 1075 safeguards.

Not built: that second database. Until it exists, each agency confirms its safeguards on the Document checks screen before IRS income loads. The setting is `restricted_income_allowed`, and it defaults to false (`server/db/schema.sql`, line 2230).

## Change the schema

- Before launch there is one file, `server/db/schema.sql`. Edit it in place and rebuild every database after a change.
- After the first database holds data you must keep, freeze the baseline. Put each change in a new numbered file that runs once. Never edit an applied file. The list of files is `MIGRATIONS` in `server/db/client.ts`.
- The policy chat's meaning-based search needs the `vector` extension (pgvector). It is not a trusted extension, so the schema owner `qcp_owner` cannot create it. Before the schema files run, the server runs `CREATE EXTENSION IF NOT EXISTS vector` as the migration login. A superuser login creates it. Otherwise the host's administrator runs `CREATE EXTENSION vector;` once in the agency's database (Neon, Supabase and Amazon RDS all offer pgvector), and the server stops with that instruction until it is done. The extension must be in schema `public`, where the tables look for the type; Supabase's dashboard puts it in `extensions`, so there the administrator also runs `ALTER EXTENSION vector SET SCHEMA public;`, and the server says so. The embedded database loads it from `@electric-sql/pglite-pgvector`.
- Each database records every file it ran, with the file's SHA-256 checksum, in `schema_migrations`. At start the server compares them. If a file changed after it ran, the server stops with a message that says to rebuild.
- Production migrates at deploy, not at start: see "Run migrations at deploy" below.
- `npm run db:check` compares a hosted database with a fresh one built from the files. It compares columns, constraints, indexes, triggers, functions, views, sequences, policies, the row-level security flags and the grants to the three group roles. It also lists parts that exist only in the hosted database. It reads the catalog only, never rows.

## Run migrations at deploy

Production never migrates at start. The server only checks that every schema file ran and that no file changed since it ran. It stops with a message that says to run `npm run db:migrate` when a file has not run. The check reads `schema_migrations` and changes nothing, so the server's login needs no migration rights.

Production means `environment: production` in the state settings, or `NODE_ENV=production`. Development, the training copy, the tests and the embedded database still migrate at start.

{% stepper %}
{% step %}
Set `DATABASE_URL_DIRECT` to the migration login at the direct address. Set `DATABASE_URL` to the app login at the pooled address.
{% endstep %}

{% step %}
Run `npm run db:migrate`. It runs each schema file that has not run, under the migration lock. It prints that the schema is up to date, or stops with the error.
{% endstep %}

{% step %}
Start the server with `DATABASE_URL`. It checks the schema, then starts.
{% endstep %}
{% endstepper %}

## Data loaded at start

- The schema migrations do not populate demo users, cases, jurisdictions, or rule records. Migration `006_retire_unapproved_medicaid_example.sql` makes one narrowly scoped update to matching old sample rules; it inserts nothing and is a no-op on a fresh database.
- Application startup does not insert rule, jurisdiction, demo, or default-configuration rows.
- `settings/rules/` remains a source collection; it is not copied into an application database at startup. A database without configured rules will not provide rule-backed workflows.
- Existing application records are not removed by this change. Schema migrations still create and update structure; they are separate from application data setup.

## Back up and restore

The old page recorded these Neon limits. Check them against your plan.

- Free plan: 6 hours of history, 1 manual snapshot and no scheduled snapshots.
- Scale plan: 30 days of history and snapshot schedules.

Run the restore drill like this.

{% stepper %}
{% step %}
Restore a snapshot to a side branch only. Pass `finalize: false` through the API or MCP, or choose "restore to a new branch" in the console. A finalized restore moves the main branch's compute onto the restored copy.
{% endstep %}

{% step %}
Check the restored branch with `npm run db:check` and with row counts.
{% endstep %}

{% step %}
Delete the restored branch.
{% endstep %}
{% endstepper %}

## Rebuild a database (before launch only)

{% stepper %}
{% step %}
In Neon, take a snapshot of the branch (Backup and restore, then Create snapshot).
{% endstep %}

{% step %}
In Neon's SQL editor, remove the `public` schema with CASCADE. Create it again, owned by `qcplatform_owner`.
{% endstep %}

{% step %}
Run `npm run db:migrate` once with the database settings above. Then run `npm run agency:configure` with the migration login. It takes `qcp_owner` for its one transaction, as the migration runner does, so it works for a login that is not a superuser. Start the server after both steps; it checks the configured agency and workflow and does not copy `settings/rules/` into the database.
{% endstep %}

{% step %}
Map the app login with `npm run db:login`, then run `npm run agency:configure` with the migration login to write the deployment marker and the workflow-stage positions selected by the State configuration. This is an explicit provisioning command; the application only checks these values at startup and refuses missing or mismatched configuration. Then run `scripts/first_admin.sh "Full Name" email` with the same `QCP_DATA_KEY` the server uses. It prints the next step: run `scripts/first_admin.sh "Full Name" email --security-manager` for another person, the first security manager, who approves privileged roles (gate HG-14).
{% endstep %}

{% step %}
Run `npm run db:check`.
{% endstep %}
{% endstepper %}

## Items that need a paid Neon plan

These come from the old page and are not rechecked.

| Item                                                 | Plan                                                                  | Control or source                      |
| ---------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------- |
| pgAudit database log (installed, not loaded on free) | Scale, HIPAA mode                                                     | NIST AU-2, AU-12; Neon HIPAA docs      |
| 30-day history, snapshot schedules                   | Scale (schedules from Launch)                                         | NIST CP-9, CP-10                       |
| IP allow list, private networking                    | Scale                                                                 | 7 CFR 272.1(c)(2) "adequately protect" |
| Protected main branch                                | Launch (2), Scale (5). A free slot is already used by another project | NIST CM-3                              |

## History

- October 15, 2026: Neon first set up from the baseline.
- October 16, 2026: Neon was 14 tables and 16 columns behind, because the baseline changed 9 times after it ran. The team took the snapshot `before-baseline-rebuild-2026-10-16`, rebuilt the schema and loaded 971 rules. `db:check` matched. (The rule count is now 997.)
- October 16, 2026: A restore drill from that snapshot restored in about 7 seconds. Users, rules and audit counts matched (1, 971, 1). The restore was finalized onto main by mistake. The team kept the rebuilt copy as the branch `main-before-restore-drill-2026-10-16` and rebuilt main again with the agency columns.

## Options noted

- Postgres 18 temporal keys can reject overlapping date ranges for dated parameters. They were tested in the Neon project `jawn-prototype-pg18`. No table in `server/db/schema.sql` uses one yet.
- A JAWN review warned that Neon's pooled connections can carry one client's session setting to another client. This design avoids the risk. The agency comes from the login (`session_user`), not from a session setting.
