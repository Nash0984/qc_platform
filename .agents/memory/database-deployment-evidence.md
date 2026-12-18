---
name: Database deployment evidence
description: Owner-directed research covering agency/operator requirements, database constraints, provider capabilities, security documentation, and applicable standards.
---

The owner states that government technical procurement materials and project research already document agency and operator requirements, real deployment constraints, verified provider capabilities and security documentation, applicable standards, and detailed database requirements across multiple jurisdictions and programs. The RFPs are to be read together as one requirements model, with each document contributing constraints and data points rather than being treated as a mutually exclusive product choice.

The owner clarified that this workspace has a local PGlite database and repository migrations update that local database; a migration does not select a customer or production database.

The owner clarified that the active application is not using Replit Database. Do not infer the active provider from Replit workspace paths or settings; keep the runtime `DATABASE_URL` separate from the local-database fallback and verify the provider before making database claims.

**Why:** the owner explicitly corrected that this complete, multi-jurisdiction evidence set exists and should guide the white-label architecture.

**How to apply:** use the already-established procurement and connected-source evidence across programs and jurisdictions; do not rerun broad searches to rediscover known social-safety-net facts. Apply local schema changes through repository migrations while keeping deployment database selection separate. If the applicable case or requirement is unclear, ask the owner rather than guessing or widening the search. Verify implementation against current code and tests without narrowing to one jurisdiction or choosing one RFP as the whole model.
