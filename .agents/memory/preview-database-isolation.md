---
name: Preview database target
description: Follow the owner's intended database target instead of assuming local PGlite.
---

Do not assume the local PGlite folder selected by the preview launcher is the
intended database. The owner says this is an unwanted workaround and that the
database setup must follow prior owner direction, not an agent's guess. The
project also contains hosted-database instructions, so inspect the actual
workflow and official Replit guidance before describing which database the app
should use.

**Why:** The owner has said a previous connection to a real database caused
problems, but has also explicitly rejected the local PGlite preview workaround.
Neither fact authorizes an agent to choose or connect to a database.

**How to apply:** Reuse prior owner decisions and verify the running app's
database identity without exposing credentials. If the intended target remains
unclear, ask one focused question before changing configuration or connecting.
Do not migrate, delete, or copy data, or connect to production, without explicit
authorization. Keep development and production isolated.

Run Chromium checks separately from the full embedded-database regression suite.
**Why:** Running both concurrently in this workspace exhausted browser resources;
the same reviewer journey passed when run serially. Keep database safety guards
enabled and remove ambient database variables only from isolated test subprocesses.
