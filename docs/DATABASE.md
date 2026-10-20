# Database

The product runs on Postgres 18. Development and tests use an embedded copy (PGlite). Hosted environments use Neon, project `qc-platform` (id `patient-feather-39221917`, AWS us-east-1), database `qcplatform`, branch `main`.

## Connecting

| Setting               | Value                                                                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | The agency's **app login**, at Neon's pooled address (host ends in `-pooler`). The running server uses it.                                                                                                                                                          |
| `DATABASE_URL_DIRECT` | The **migration login**, at Neon's direct address (no `-pooler`). Used only to run migrations: they need the migration login, and the migration lock needs one fixed connection.                                                                                    |
| `DATABASE_TRANSPORT`  | `tcp` (default): node-postgres over port 5432, Neon's advice for a long-running server ([Neon, choosing a connection method](https://neon.com/docs/connect/choose-connection)). `websocket`: Neon's driver over port 443, for a network that allows only HTTPS out. |
| `DATABASE_POOL_MAX`   | Connections this server keeps open. Default 10.                                                                                                                                                                                                                     |
| `QCP_DATA_KEY`        | 64 hex characters. Encrypts TOTP seeds and other secrets at rest. Every server for one database must use the same key.                                                                                                                                              |

With no `DATABASE_URL`, the server uses the embedded database in `QCP_DB_DIR` (default `data/pgdata`).

Keep these values in a secret store or in `qcp-secrets.env` (made by `scripts/first_admin.sh`, never committed). Connection strings carry a password.

## Keeping agencies apart

The administering agency is the "State agency" of [7 CFR 271.2](https://www.ecfr.gov/current/title-7/subtitle-B/chapter-II/subchapter-C/part-271/section-271.2): a State's agency with its local offices, or an approved Indian tribal organization. `agency_id` names the agency that owns a row. `jurisdiction` names a geographic or legal unit (US, DE, DC, NYC, VI); one agency can cover several.

- Each agency has its own Neon project. This is the "maximum extent possible" separation that CMS ARC-AMPE AC-03 and IRS Pub 1075 §3.3.1 ask for.
- The database is the separation. A login reaches one database, so it cannot read another agency's rows. Decision D-28 (2026-10-18) dropped row-level security: with one agency per database it had nothing to separate.
- Inside each database, every table but `schema_migrations`, `db_login_agency` and `workflow_marks` (stage positions, no personal data) still carries `agency_id`, so rows can be exported or linked across agencies later.
- The agency comes from the login (`session_user`), through the table only the migration login can change, `db_login_agency`. The app cannot change it: `SET ROLE` changes `current_user` only, and switching the session login needs a superuser.
- Group roles, one per purpose (NIST SP 800-53 AC-6):

| Group            | Can do                                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| `qcp_app`        | Read and write the agency's tables. Cannot change or delete the audit log (AU-9) or the login map.       |
| `qcp_reporting`  | Read the agency's tables except sign-in secrets. No writes.                                              |
| `qcp_audit_read` | Read the agency's audit log. Nothing else.                                                               |
| migration        | Runs migrations and can change anything. The server refuses to run as the migration login in production. |

- At start the server checks its login belongs to its configured agency (`server/db/agency.ts`) and stops otherwise.
- `test/agency_separation.test.ts` proves each grant with real logins (7 tests). The FedRAMP penetration test guidance (§3.1.4) still requires a tenant-to-tenant test on two live agencies before launch.

Known limits, from the 2026-10-16 review:

- The baseline adds `agency_id` to 19 tables with no backfill, so it runs only on an empty database. That holds before launch. After launch, a numbered migration must backfill from the parent row.
- Reporting logins read every table except sign-in secrets (`totp_secrets`, `recovery_codes`, `webauthn_credentials`, `sessions`, `challenges`, `api_keys`, `users.password_hash`) and the login map.

### Add an agency login

1. Do not make the login in Neon's console: those logins join `neon_superuser`, which holds more rights than the app needs. `npm run db:login` refuses a login with superuser rights.
2. With the migration login and a new password in `DB_LOGIN_PASSWORD`: `npm run db:login -- --login qcp_app_delaware --agency delaware --purpose app`. It makes the login with SQL, grants its group role and maps it in one transaction. The password becomes a SCRAM-SHA-256 verifier on your computer, so the database and its logs never see the plain password.
3. Put that login's pooled address in the server's `DATABASE_URL`.

## Federal tax information

The product accepts federal tax information (FTI). It is required: the income and eligibility verification match under 7 CFR 272.8 brings IRS unearned income into household records. IRS Pub 1075 §3.3.1 requires a FedRAMP-authorized cloud for it, and Neon lists no FedRAMP authorization ([Neon compliance](https://neon.com/docs/security/compliance)). Decision 2026-10-16: FTI goes in its own labeled tables in a second database on a FedRAMP-authorized Postgres (for example AWS RDS in GovCloud), with Pub 1075 safeguards. That database is not built yet. Until it is, each agency confirms its safeguards under Document checks (setting `restricted_income_allowed`) before IRS income loads.

## Schema files

- Before launch there is one file, `server/db/schema.sql`, and it is edited in place. Every database is rebuilt from it after a change.
- After the first database holds data that must be kept, the baseline is frozen. Each change goes in a new numbered file that runs once. An applied file is never edited.
- Each database records every file it ran, with the file's SHA-256 checksum, in `schema_migrations`. At start the server compares them. If a file has changed since it ran, the server stops with a message that says to rebuild.
- `npm run db:check` compares a hosted database with a fresh one built from the files (columns, constraints, indexes, triggers, functions, views, sequences, row-level security policies, which tables have row-level security on and forced, and the grants to the three group roles). It also lists parts that exist only in the hosted database. It reads the catalog only.

## Data loaded at start

- The schema files hold structure only (no rows).
- Rule records are the one kind of data loaded at start. `seedRules` reads the 19 files in `settings/rules` (971 rules) and adds any rule the database lacks. A rule's key includes its start date, so a new federal value is a new record. A rule a State has edited is never overwritten; State changes go through the rule-change queue (human gate HG-7).
- Rules stay out of migrations. A migration runs once, so a rule added to the files later would never reach an existing database, and SQL copies of the files could drift from the reviewed originals.
- No other data is loaded at start. Demo data lives in `tools/demo` and never runs in the product.

## Backup and restore

- Free plan today: 6 hours of history, 1 manual snapshot, no scheduled snapshots. Scale: 30 days of history and snapshot schedules.
- Restore drill: restore a snapshot to a **side branch only**. Pass `finalize: false` (API or MCP) or choose "restore to a new branch" in the console. A finalized restore moves main's compute onto the restored copy.
- Check the restored branch with `npm run db:check` and row counts, then delete it.

## Rebuild a database (before launch only)

1. In Neon, take a snapshot of the branch (Backup and restore, then Create snapshot).
2. In Neon's SQL editor, remove the `public` schema with CASCADE, then create it again owned by `qcplatform_owner`.
3. Start the server once with the database settings above. It runs the schema files and loads the delivered rules.
4. Map the app login (`npm run db:login`), then run `scripts/first_admin.sh "Full Name" email` with the same `QCP_DATA_KEY` the server uses.
5. Run `npm run db:check`.

## Needs a paid Neon plan

| Item                                                 | Plan                                                             | Source                                 |
| ---------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------- |
| pgAudit database log (installed, not loaded on free) | Scale, HIPAA mode                                                | NIST AU-2, AU-12; Neon HIPAA docs      |
| 30-day history, snapshot schedules                   | Scale (schedules from Launch)                                    | NIST CP-9, CP-10                       |
| IP allow list, private networking                    | Scale                                                            | 7 CFR 272.1(c)(2) "adequately protect" |
| Protected main branch                                | Launch (2), Scale (5); free slot already used by another project | NIST CM-3                              |

## History

- 2026-10-15: Neon first set up from the baseline.
- 2026-10-16: Neon was 14 tables and 16 columns behind, because the baseline changed 9 times after it ran. Snapshot `before-baseline-rebuild-2026-10-16` taken, schema rebuilt, 971 rules loaded, `db:check` matched on all five parts.
- 2026-10-16: Restore drill from that snapshot: restored and queryable in about 7 seconds; users, rules and audit counts matched (1, 971, 1). The restore was finalized onto main by mistake; the rebuilt copy was kept as branch `main-before-restore-drill-2026-10-16`, and main was rebuilt again with the agency columns.

## Options noted

- Pulled in from earlier design and planning artifacts on 2026-10-16 (spec, Open work tracker, items A26). Postgres 18 temporal keys can reject overlapping date ranges for dated parameters. They were tested in Neon project `jawn-prototype-pg18`.
- The JAWN review warned that Neon's pooled connections can carry one client's session setting to another client. This design avoids that: the agency comes from the login (`session_user`), not a session setting.
