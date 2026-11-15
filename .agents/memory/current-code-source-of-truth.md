---
name: Current code is source of truth
description: Reconcile repository documentation and snapshots with the checked-out implementation and runtime.
---

Do not assume repository documentation, imported-project snapshots, readiness assessments, parity tables, or previous conversation summaries describe the current implementation. The user explicitly says the gaps in older reports are stale. Inspect the checked-out code, tests, configuration, and runtime behavior before repeating any gap or readiness claim; treat written docs as historical context to verify, and call out discrepancies.

For source-inventory work, never decide a file is in or out of scope from its name, path, comments, extension, counts, or a prior summary. Track each discovered file by exact revision and keep it unclassified until its complete usable content has been read and reviewed with an appropriate method. Mark partial, unreadable, and unreviewed content explicitly; do not claim full inspection from samples or successful parsing alone.

Do not presume QC Platform or its sibling products have narrower capabilities or weaker implementations than competitors. Assess each product separately and map demonstrated sibling capabilities without silently attributing them to QC Platform. Apply the same evidence standard to competitor marketing and internal claims: unavailable evidence means unverified, not missing or inferior.

**Why:** The user has repeatedly corrected assumptions that understate this product and the sibling portfolio, said older reported gaps are stale, and requires file scope decisions to follow complete content review. Unequal evidence standards misrepresent product capability and source coverage.

**How to apply:** Before describing or changing a capability, inspect its current implementation, tests, configuration, and runtime behavior. For inventories, log each file's revision, complete-content coverage, method, review status, and post-review classification. Do not label a capability missing or partial based only on README, parity, readiness, or review documents. For comparisons, distinguish implemented here, implemented in a named sibling, competitor-claimed, verified, and not yet verified. Claim a gap or superiority only with evidence; limited source access is not evidence of limited product capability.
