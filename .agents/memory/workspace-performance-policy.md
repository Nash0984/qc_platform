---
name: Workspace performance policy
description: Owner-approved distinction between download blockers and readiness warnings.
---

Workspace performance gates block download-budget violations; readiness timing
is advisory, using three-run medians against the documented comparison.

**Why:** The owner approved this distinction because deterministic extra downloads
and variable CI timing are different evidence. The controlled local comparison
does not establish a stable CI timing distribution or an agency-device guarantee.

**How to apply:** Consult `docs/WORKSPACE_PERFORMANCE.md` for the approved limits
and measurement conditions. Treat timing calibration as separate from transfer
regressions; a slow timing result alone does not justify increasing byte budgets.
