---
name: Preview database isolation
description: Protect the imported QC Platform preview from injected database URLs.
---

For setup work, the preview must use an isolated PGlite folder with synthetic
records. The app selects an external database when `DATABASE_URL` or
`DATABASE_URL_DIRECT` is present, even if `QCP_DB_DIR` is set; unset both before
starting.

The owner decided on November 10, 2026 to keep the 972 existing seeded rule
records unchanged. Any cleanup must be handled as a separate, reviewed task
with explicit owner approval.

**Why:** The records matched the earlier startup count and were all marked as
seeded. Removing them could affect a database in use.

**How to apply:** Keep preview and tests on isolated synthetic stores. Never
query or mutate an unknown connection without explicit user direction. Preserve
the existing seeded rules unless a separate cleanup is explicitly approved.

Run Chromium checks separately from the full embedded-database regression suite.
**Why:** Running both concurrently in this workspace exhausted browser resources;
the same reviewer journey passed when run serially. Keep database safety guards
enabled and remove ambient database variables only from isolated test subprocesses.
