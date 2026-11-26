---
name: Preview database isolation
description: Local development migrations update the workspace database without selecting a customer or production database.
---

The local PGlite database in this workspace is a legitimate development
database; repository migrations update its schema. This does not identify or
authorize any customer or production database. Do not restore automatic demo
seeding or background data generation. Tests should create only the accounts,
rules, and records they explicitly need in their isolated database.

**Why:** The owner removed the seeders because they mutated data and generated
files unexpectedly. Runtime and test data must not appear through hidden
startup behavior.

**How to apply:** use repository migrations for local schema changes. Keep
test setup visible in each test's scope; never create global demo users, cases,
or rule rows as a side effect of starting the app. Use the existing procurement
requirements and explicit owner decisions to determine a deployment's database.

Run Chromium checks separately from the full embedded-database regression suite.
**Why:** Running both concurrently in this workspace exhausted browser resources;
the same reviewer journey passed when run serially. Keep database safety guards
enabled and remove ambient database variables only from isolated test subprocesses.
