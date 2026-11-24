---
name: Preview database isolation
description: Local development migrations update the workspace database without selecting a customer or production database.
---

The local PGlite database in this workspace is a legitimate development
database; repository migrations update its schema. This does not identify or
authorize any customer or production database. Keep preview data isolated and
retain existing seeded rules unless cleanup is separately approved.

**Why:** The owner clarified that migrations update the database already present
in the local workspace. A local schema update and selection of deployment
infrastructure are separate decisions.

**How to apply:** use repository migrations for local schema changes. Use the
existing procurement requirements and explicit owner decisions to determine a
deployment's actual database; never infer a production target from local
development setup or copy local data to production.

Run Chromium checks separately from the full embedded-database regression suite.
**Why:** Running both concurrently in this workspace exhausted browser resources;
the same reviewer journey passed when run serially. Keep database safety guards
enabled and remove ambient database variables only from isolated test subprocesses.
