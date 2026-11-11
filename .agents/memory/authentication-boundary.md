---
name: QC Platform authentication boundary
description: Preserve application-owned authorization and identity isolation when introducing Clerk.
---

Keep ownership and application permissions in QC Platform's agency role model,
independent of the identity provider. The user later explicitly authorized
adding or migrating QC Platform sign-in to Clerk; the earlier native-only choice
is not a standing prohibition on that work.

**Why:** The initial native-sign-in choice was followed by an explicit Clerk
migration choice. A connected integration alone does not prove the application
uses it, and changing sign-in must not lose the software owner's privileges.

**How to apply:** Verify current runtime authentication before changing it.
Preserve existing credentials and explicit ownership during any staged migration;
verify identity linking and MFA. Do not share sibling-product users or sessions,
or assume development identities exist in production. Apply the authorized solo
owner exception from software-ownership.md, not a blanket agency-admin bypass.

Treat Clerk as the first sign-in step while retaining the application's own
MFA and fresh-decision checks, including the owner's passkey requirement.

**Why:** A provider's generic MFA claim does not establish the application's
phishing-resistant assurance requirement. Preserving native factors also keeps
the existing recovery account usable during staged linking.

**How to apply:** Verify identity-provider changes with real browser linking,
logout, reload and the transition into native MFA, not API tests alone.
Provider cookies and public-page loads have a different lifecycle from API
requests; API-only tests can miss a broken reload or a stalled sign-in screen.
