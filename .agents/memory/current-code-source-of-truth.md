---
name: Current code is source of truth
description: Reconcile repository documentation and snapshots with the checked-out implementation and runtime.
---

Do not assume repository documentation, imported-project snapshots, readiness assessments, parity tables, or previous conversation summaries describe the current implementation. The user explicitly says the gaps in older reports are stale. Inspect the checked-out code, tests, configuration, and runtime behavior before repeating any gap or readiness claim; treat written docs as historical context to verify, and call out discrepancies.

**Why:** The user has repeatedly said outdated documentation must not distort understanding of live code and clarified that reported project gaps are stale. Repeating a document's limitation without current implementation evidence misrepresents the product.

**How to apply:** Before describing or changing a capability, inspect its current implementation, tests, configuration, and runtime behavior. Do not label a capability missing or partial based only on README, parity, readiness, or review documents; verify it and distinguish current evidence from historical claims.
