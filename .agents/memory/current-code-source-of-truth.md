---
name: Current code is source of truth
description: Reconcile repository documentation and snapshots with the checked-out implementation and runtime.
---

Do not assume repository documentation, imported-project snapshots, or previous conversation summaries describe the current implementation. Inspect the checked-out code, tests, configuration, and runtime behavior; treat written docs as context to verify, and call out discrepancies.

**Why:** The user explicitly instructed that outdated information or documentation must not distort understanding of the actual live code.

**How to apply:** Before describing or changing a capability, inspect its current implementation and relevant tests; use runtime checks where they clarify actual behavior, then distinguish verified code from claims in older docs.
