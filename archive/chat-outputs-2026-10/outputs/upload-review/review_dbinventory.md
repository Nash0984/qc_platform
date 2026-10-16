# Review: postgresql-database-inventory-2026-10-02-source-evidence.xlsx

Read-only review. No secret values reproduced. Ledger: 128 of 128 sheets enumerated; all summary, catalog and verification sheets read in full; Records 001-068, E02-E07 and Cell States analysed programmatically or sampled (bulk text/source blocks).

## 1. Sheets (128)
- Summary/method (9): Latest Summary, Read Me, Databases, Schemas, Timestamp Coverage, Timestamp Maxima, Postgres Stats, Templates, Method & Limits.
- Live catalog (about 25): Live Databases/Schemas, Hierarchy Check, Table Catalog (1,168 tables), Column Catalog (19,119 columns), Relation Catalog, Sequence States (518), Constraints (~2,382), Indexes (~3,686), RLS Policies (1,179), Table Grants (10,706), Functions (~608), Triggers (~3,659), Types, Extensions, Views, Foreign Tables, Table Statistics, Roles (52), Role Memberships, Database Options, Connection Settings, Database Catalog, Large Objects (+Pages; none).
- Findings, Records 001-068 (row-level exports of the 68 populated tables, 1,028 rows), Cell States, Withheld Fields (3), Capture Methods, Encoding Log, Long Values.
- V01-V10: verification of runtime connections, role access, migration ledgers vs current source, seed attribution.
- E01-E09: full text of 345 SQL/seed/support files (9.28 MB), import graph, capture boundaries, integrity checks.

## 2. Counts
- 15 non-template databases (not 12), plus template0/template1 excluded. One cluster (id 7556793881268961167), PostgreSQL 16.10, 363 MiB total.
- 31 non-system schemas; 1,168 root tables; 19,119 columns; 1,028 rows in 68 populated tables (1,100 tables empty); 518 sequences; no views, foreign tables, large objects, or inheritance children.
- Databases: postgres; heliumdb_tmp_1769262944206 / _1769653470308 / _1769792475201 / _1769817152009 (all empty, 11-66 MB, residual storage); heliumdb (9 schemas, 567 tables, 659 rows); vita_efile (empty, owned by jawn_vita); jawn_vita (19 tables, 3 rows); jawn_qc (15, 119); jawn_policy_reference (10, 14); jawn_vita_efile_diy (35, 24); jawn_canvas (12, 2); jawn_architecture_review (14, 2); one credential-named empty database (OID 25328002, name withheld); jawn_iee (496 tables, 205 rows).
- The 12 "database folders" likely correspond to product folders/schemas; the physical count is 15. heliumdb carries older shared copies of the same product schemas (iee, qc, vita, canvas, architecture_review, policy_reference, mobile, portal) alongside the dedicated databases.

## 3. Largest tables by rows
heliumdb.jawn_iee.audit_logs 300; case_transition_rules 104 (heliumdb and jawn_iee); jawn_qc.qc_policy_control_thresholds 86 (both); corrective_action_plans 39; case_status_machine_map 29; __drizzle_migrations 27/20; users 18; case_machine_status_map 17; jawn_qc.migration_history 12. Everything is tiny; the data is mostly seed, ledger and fixture content.

## 4. Where things live (jawn_iee, 496 tables)
- Eligibility parameters/rules (about 62): rac_rules, rac_rule_drafts/reviews, rule_versions, program_rules, program_parameters, federal_benefit_params, federal_poverty_levels, snap_allotments, snap_deductions, standard_utility_allowances, income_limits, smi_thresholds, medicaid_magi_rules, medicaid_non_magi_rules, categorical_eligibility_rules, benefit_programs, state_policy_rules, case_transition_rules; plus jawn_qc.qc_policy_control_thresholds (FPL 130% etc.) and the jawn_policy_reference schema (publication_limit etc.).
- Tenancy: tenants (6 rows in heliumdb, 1 in jawn_iee), tenant_configs/branding/ai_configs, jurisdictions; tenant_id columns plus RLS on app.tenant_id functions.
- PII: users, households, household_members/profiles, client_cases, ee_clients, income_records, user_consents, taxpayer_* tables. Encrypted columns with blind indexes exist for SSN/DOB/bank routing.
- FTI/tax: federal_tax_returns, maryland_tax_returns, tax_documents, efile_acknowledgments, vita_return_summaries, taxslayer_returns, fti_access_logs(+archive); iee_tax_runtime_retirement marks six tax tables "pending_verified_transfer" to VITA.
- Audit: audit_logs (hash-chained: sequence_number, previous_hash, entry_hash), hipaa_audit_logs, fti_access_logs, data_governance_audit_log, qc_audit_log, signature_audit_logs, jawn_vita_efile_diy.audit_logs/audit_event, jawn_architecture_review.audit_event.

## 5. Data-quality and security findings
- RLS: 1,179 policies cover 649 of 1,168 tables. jawn_iee has 237-242 tables with no policy; unpoliced populated tables are mainly rules/maps/migration ledgers/tenants/jurisdictions. 52 policies use USING true (unrestricted): all of jawn_policy_reference, jawn_canvas, jawn_architecture_review, mobile, portal, and 6 in jawn_iee. The sheet lists policies, not the relrowsecurity flag, so enablement is unconfirmed.
- Tenant column: about 242 of 496 jawn_iee tables lack a tenant_id-like column; jawn_policy_reference (10/10) and jawn_architecture_review (14/14) have none.
- Secrets: plain-text-typed credential columns exist: jawn_iee.users.password (text) and mfa_secret (text), phone_system_configs.twilio_auth_token / sip_password / api_key (text), password_reset_token (text). Withheld Fields confirms 2 jawn_iee.users password values and 1 jawn_vita_efile_diy password_hash were present and withheld. I did not see values. Whether stored values are hashed/encrypted cannot be judged from the export.
- Privilege: only postgres (superuser, bypass RLS) and jawn_lifecycle_authority bypass RLS. No PUBLIC grants. Export ran as postgres, so it says nothing about app permissions.
- Runtime breakage (V02/V03): jawn_iee_runtime gets 42501 on households, household_members, benefit_programs, jurisdictions and rac_rules (SELECT on only 18 of 496 tables); jawn_vita_efile_diy runtime cannot read _migration_runner_history, so startup history check fails; jawn_qc, jawn_canvas, jawn_architecture_review and jawn_policy_reference runtime URL env vars are missing or rejected; jawn_mobile and jawn_portal have no dedicated DB.
- Migrations: jawn_qc history rejected by validator (unknown 0008_dedicated_qc_boundary; 0011 unrecorded); jawn_iee 0027-0034 have no ledger record; baseline and 0017 differ; jawn_policy_reference ledger has no checksums; two jawn_vita SHA256s match no source file; no Flyway history table for canvas/architecture_review/mobile; all seven migration URL env keys absent; 173 seed files have no run ledger.
- Audit: audit_logs rows are AUDIT_PURGE entries by session user postgres (purges of audit rows). All maintenance stats NULL; four heliumdb_tmp_* databases are empty residue.
- Data is test-like: tenants named "CAP isolation/primary integration tenant", jurisdictions "CAP integration jurisdiction"; owner says no live client ever existed. External-integration readiness rows say no production credentials or validation exist.

## 6. Production vs non-production
No sheet labels any database production. Nothing says which is authoritative ("No authority conclusion drawn"). Indicators only: heliumdb_tmp_* are temporary; heliumdb is the legacy shared DB (Replit-style name); dedicated jawn_* databases are the current per-product targets; V02 says the "Development entrypoint" is what connected, and production URL secrets are not consumed; tenant record "VITA IEE Non-Production Pilot" appears in a record sheet; the owner states a greenfield system with no live clients. Treat all 15 as non-production/unconfirmed.
