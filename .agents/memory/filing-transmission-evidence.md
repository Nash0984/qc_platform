---
name: Filing transmission evidence
description: Verify submission effects and persisted acknowledgement separately, with loopback-only fixtures.
---

For filing or other external writes, check the outbound delivery, response, and committed state separately, including on a business rejection. A service-level test with a fake database cannot establish that a route persisted the result.

**Why:** The pinned VITA rejection path returned an explicit acknowledgement classification but the request audit caused the database transaction to roll back after the transmission had already left. The resulting status could mislead someone into sending again.

**How to apply:** Exercise the real endpoint with separate authenticated roles, an isolated local database, and a network namespace with only loopback enabled. On Replit, `unshare -Unc --keep-caps` lets the runner bring loopback up while keeping its non-root identity, which PostgreSQL requires. Check the next status read and durable attempts as well as HTTP responses, and never use fixture acceptance to claim schema or agency acceptance.
