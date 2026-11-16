---
name: Software ownership
description: User-authorized ownership scope across development and live client deployments.
---

The software-owner account must have full QC Platform application access and human workflow capabilities in development and in live client deployments. The user explicitly authorized approving their own work for the solo operation; do not treat this owner as merely an agency administrator or a preview-only fixture.

**Why:** The user repeatedly clarified that this is the software owner's master account, including client deployments and go-live, not a limited agency staff account.

**How to apply:** Provide explicit, audited, production-capable owner provisioning in each intended isolated client database. Do not assume development accounts or sessions carry into production. Keep sibling-product databases and identities separate. Preserve MFA, workflow state validity, and evidence checks; identify solo approvals as owner exceptions rather than independent regulatory reviews.

Solo exceptions must agree across authorization, interface and database integrity checks. Record the actual single actor and exception; never fabricate a second reviewer or label an owner exception as independent validation.

**Why:** Sole-operator authority is intentional, but it does not constitute two-person assurance. Backend-only permission changes can still leave the actual workflow blocked by database independence constraints.

**How to apply:** Exercise real approval transactions with an owner-only synthetic principal and verify ordinary staff still cannot self-approve.

The user reports that they can access the owner account, but the owner experience is clunky, disjointed and incomplete.

**Why:** Successful authentication and role access do not establish that the owner's end-to-end workflow is usable or complete.

**How to apply:** Treat owner UX as a distinct product concern. Assess the connected owner journey and its missing or fragmented steps; do not infer that account access alone resolves usability.
