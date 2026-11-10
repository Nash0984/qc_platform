---
name: Preview database isolation
description: Protect the imported QC Platform preview from injected database URLs.
---

For setup work, the preview must use an isolated PGlite folder with synthetic
records. The app selects an external database when `DATABASE_URL` or
`DATABASE_URL_DIRECT` is present, even if `QCP_DB_DIR` is set; unset both before
starting.

**Why:** An initial setup start logged seeding 972 rule records and separately
reported no users. The database target was not inspected, and no cleanup was
attempted because it was unknown.

**How to apply:** Keep preview and tests on isolated synthetic stores. Never
query or mutate an unknown connection without explicit user direction.
