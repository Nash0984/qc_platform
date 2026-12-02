---
name: Preview database isolation
description: Local development migrations update the workspace database without selecting a customer or production database.
---

The local PGlite database in this workspace is a legitimate development
database; repository migrations update its schema. This does not identify or
authorize any customer or production database. Do not restore automatic demo
seeding or background data generation. Tests must use only fabricated case data,
and the explicit fixture set must cover the full product workflows in isolated
databases.

**Why:** The owner removed the seeders because they mutated data and generated
files unexpectedly, while requiring enough fabricated data to exercise the
whole product. Runtime and test data must not appear through hidden startup
behavior.

Explicit installation of a reviewed policy package is different from background
sample-data generation. The owner approved both deployment-time installation and
owner-triggered in-app installation.

**Why:** Removing seeders must not leave a fresh agency unable to install the
policy data its rules engine needs.

**How to apply:** keep both deliberate installation paths available, without
restoring startup writes, sample cases, silent replacements, or recurring loaders.

**How to apply:** use repository migrations for local schema changes. Keep
test data explicit and isolated; never create global demo users, cases, or rule
rows as a side effect of starting the app. Maintain the full fixture coverage
needed to exercise the product without using real case records. Use the existing
procurement requirements and explicit owner decisions to determine a deployment's database.

Run Chromium checks separately from the full embedded-database regression suite.
**Why:** Running both concurrently in this workspace exhausted browser resources;
the same reviewer journey passed when run serially. Keep database safety guards
enabled and remove ambient database variables only from isolated test subprocesses.
