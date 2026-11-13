---
name: Integration attachment state
description: Verify usable platform status after attachment and preserve working bindings when duplicate-account limits apply.
---

Verify actual functionality with a minimally scoped read-only operation before declaring a provider unavailable. Catalog status, attachment success, saved credential health and usable access are distinct evidence.

**Why:** Lazyweb's registered MCP functions successfully returned health and category data even while its catalog row said `connect`. GitHub repository access also worked through the existing CLI; this did not establish whether the separate SDK route worked. Catalog-only reporting had wrongly portrayed working providers as unavailable.

**How to apply:** Test a registered, documented read-only MCP function or an existing authorized CLI when appropriate. Report each tested access route accurately: a separate untested SDK route is not proof the whole provider is broken. Follow the SDK's credential-access requirements, never fetch credentials merely to check presence, and do not ask the owner to reconnect a functioning service. Retain catalog discrepancies as diagnostic metadata rather than blockers to working access.

Preserve a working Linear API binding when another saved Linear connection cannot be attached alongside it.

**Why:** The platform rejected a second Linear API binding because one was already assigned. Removing the working account would lose functionality rather than enable both.

**How to apply:** Retain distinct MCP/API routes and accounts where supported. Seek an informed choice before replacing an existing working binding; do not treat a broad request to enable integrations as consent to discard another connection.
