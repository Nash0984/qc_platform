---
name: Integration attachment state
description: Verify usable platform status after attachment and preserve working bindings when duplicate-account limits apply.
---

Treat an attachment callback's success as an attempted configuration change, not proof the route is usable. Recheck the integration catalog and distinguish `ready`, saved credential health, and reconnect capability.

**Why:** Existing GitHub and Lazyweb routes could remain `connect` despite authorization notes or attachment attempts, while reauthorization context reported healthy credentials and no supported reconnect action. Repeating attachment or requesting tokens would not resolve that discrepancy.

**How to apply:** Use the platform attachment flow once for each explicitly authorized handle, preserve exact errors, and report unresolved status honestly. Do not probe credentials merely to check connection presence or force a reconnect when the platform does not offer it.

Preserve a working Linear API binding when another saved Linear connection cannot be attached alongside it.

**Why:** The platform rejected a second Linear API binding because one was already assigned. Removing the working account would lose functionality rather than enable both.

**How to apply:** Retain distinct MCP/API routes and accounts where supported. Seek an informed choice before replacing an existing working binding; do not treat a broad request to enable integrations as consent to discard another connection.
