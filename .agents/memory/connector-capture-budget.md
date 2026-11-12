---
name: Connector capture memory budget
description: Stream large connector results to workspace artifacts rather than retaining raw pages in the execution notebook.
---

Keep only compact summaries and the current bounded source chunk in the execution notebook. Persist large connector response pages immediately to ignored workspace artifacts, retaining their provenance and hashes.

**Why:** Retaining large Drive listings and raw MCP responses exceeded the notebook's 32 MiB persistent-memory budget. The resulting reset discarded variables and cancelled pending jobs even though earlier external reads had succeeded.

**How to apply:** Process pagination one page at a time, save each page before advancing, return counts/identities rather than full response bodies, and release large temporary values. Never dump or persist credential values. Reuse saved source captures after a reset instead of repeating completed external discovery.
