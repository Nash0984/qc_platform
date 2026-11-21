---
name: Filing transmission evidence
description: Verify submission effects and persisted acknowledgement separately, with loopback-only fixtures.
---

For filing or other external writes, check the outbound delivery, response, and committed state separately, including on a business rejection. A service-level test with a fake database cannot establish that a route persisted the result.

**Why:** The pinned VITA rejection path returned an explicit acknowledgement classification but the request audit caused the database transaction to roll back after the transmission had already left. The resulting status could mislead someone into sending again.

**How to apply:** Test the real authenticated routes and committed database state on a loopback-only network. Use already-installed tools so dependency commands do not try the registry. Verify the stored attempt after restart, and keep fixture, schema, and agency acceptance separate.

For Form 1040, inspect nested IMF archives, not only filenames containing “1040” or “MeF.” Verify the extracted package's release against the IRS release table and distinguish ATS from production. Keep authorized packages out of Git.
