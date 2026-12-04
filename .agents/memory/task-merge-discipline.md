---
name: Task merge discipline
description: Preserve managed task merging without leaving an unfinished conventional merge.
---

Do not leave a conventional no-commit merge open while continuing task work.

**Why:** An unfinished merge blocked later Git operations even without file
conflicts. Clearing its metadata does not establish that branch ancestry was
integrated; working files and commit history can tell different stories.

**How to apply:** Under a no-agent-commit constraint, use the managed merge
process and a non-mutating merge preview. Before recovery, inspect current
markers and history again: another process may already have changed them.
