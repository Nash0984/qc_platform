---
name: Superhuman connection identity
description: How to interpret linked-account metadata across separate Superhuman MCP connections.
---

Each Superhuman integration handle can report its own linked account as primary. That flag is scoped to the handle's connection and does not establish which account is the global default across separate connections. When verifying multiple handles, compare their linked-account metadata independently and avoid changing defaults unless explicitly requested.

**Why:** Separate handles may surface the same linked address while each reports `isPrimary: true`; treating that as a global setting could prompt an unnecessary account change.

**How to apply:** For connection setup or health checks, call only the linked-account listing function per handle, mask addresses in reports, and do not infer a global default from a per-handle flag.

## Company assistance versus application delivery

Keep Superhuman as an explicitly scoped owner/staff email and calendar assistant, separate from tenant-approved runtime communication transports. Attaching an Agent connection is not authorization to use the company mailbox for cross-product client/case delivery.

**Why:** The owner asked whether Superhuman could fill contact-center backend gaps. A company inbox can help staff but does not establish programmable telephony, application delivery events, agency approval, or cross-tenant data isolation.

**How to apply:** Reuse each product's approved communication boundary and verify runtime transport access independently. Consult the evidence-backed [communications assessment](../../research/superhuman-communications-assessment-2026-11-13.html) for the capability comparison and provider limitations; recheck time-sensitive provider evidence before implementation.

## Readiness terminology

A working, verified callable connection establishes functional readiness of the attached integration. Distinguish that delivered capability from a finished assessment, a separately proposed backend implementation, and production approval. Apply the project's review-before-shipping checklist to the appropriate release scope, not as a reason to call a working integration nonfunctional.

**Why:** The owner explicitly states that a working connection does mean functional readiness and that recognizing this delivered capability is important. Missing production evidence or a different unbuilt backend must not erase that fact.

**How to apply:** Say which scope is functionally ready, which workflows were actually tested, and which separate backend or production gates remain unmet. Preserve owner-requested task status without presenting it as a verdict on unrelated completed capabilities.

## Cumulative assessment delivery

Maintain one authoritative cumulative assessment rather than replacing earlier findings with the latest topic. Preserve relevant non-Superhuman findings too, distinguish updated observations from historical snapshots, and present the final report only once after reconciliation.

**Why:** Duplicate presentation cards for the same report caused confusion, and the owner explicitly requested verification that the final document retained all accumulated findings, not just its latest extension.

**How to apply:** Compare available earlier versions and supporting outputs before final delivery; retain, correct, or explicitly supersede each substantive finding. State what was never tested or configured, and keep implementation recommendations separate from completed work.
