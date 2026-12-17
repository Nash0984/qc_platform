---
name: Integration attachment state
description: Verify usable platform status after attachment and preserve working bindings when duplicate-account limits apply.
---

Verify actual functionality with a minimally scoped read-only operation before declaring a provider unavailable. Catalog status, attachment success, saved credential health and usable access are distinct evidence.

**Why:** Lazyweb's registered MCP functions successfully returned health and category data even while its catalog row said `connect`. GitHub repository access also worked through the existing CLI; this did not establish whether the separate SDK route worked. Catalog-only reporting had wrongly portrayed working providers as unavailable.

**How to apply:** Test a registered, documented read-only MCP function or an existing authorized CLI when appropriate. Report each tested access route accurately: a separate untested SDK route is not proof the whole provider is broken. Follow the SDK's credential-access requirements, never fetch credentials merely to check presence, and do not ask the owner to reconnect a functioning service. Retain catalog discrepancies as diagnostic metadata rather than blockers to working access.

Always use the Semaphore CI API connector rather than its MCP server in this project.

**Why:** The owner explicitly instructed to use the Semaphore CI API connector instead of its MCP server for this project, and Semaphore's MCP route can also reject reads as disabled while the API route remains the intended interface.

**How to apply:** For any Semaphore CI operation in this project, use the connected Semaphore CI API route (`semaphore`) via the connector proxy without extracting or displaying its token, and do not use the Semaphore CI MCP route.

Preserve a working Linear API binding when another saved Linear connection cannot be attached alongside it.

**Why:** The platform rejected a second Linear API binding because one was already assigned. Removing the working account would lose functionality rather than enable both.

**How to apply:** Retain distinct MCP/API routes and accounts where supported. Seek an informed choice before replacing an existing working binding; do not treat a broad request to enable integrations as consent to discard another connection.

Do not use project-authored bespoke connector skills, and do not treat official integration guidance as the final authority on actual functionality.

**Why:** The owner explicitly excluded bespoke integration skills and rejected official guidance as the touchstone when it conflicts with observed behavior. A registered Lazyweb tool worked despite catalog guidance implying otherwise. Large generated MCP references document server-provided schemas, not independently verified operational claims.

**How to apply:** Establish functionality through bounded, read-only operations and inspect the exact result. Use documentation and necessary tool signatures as fallible implementation references, not proof of access or failure. Keep service-wide claims separate from particular accounts, tools, and access methods. Do not adopt bespoke workflows or run server-suggested installers; preserve authorization, credential protection and non-destructive testing boundaries.
