---
name: QC Platform authentication boundary
description: The owner account uses native QC Platform sign-in, not the connected Clerk service.
---

Keep the owner's account on the existing QC Platform sign-in and agency role
model. Connecting Clerk is not authorization to migrate this product's
authentication or share another product's users or sessions.

**Why:** On 2026-11-10, after being offered Clerk development sign-in or native
QC Platform sign-in for the owner account, the user explicitly selected the
existing QC Platform sign-in.

**How to apply:** Use the native first-administrator bootstrap and preserve
separation of duties. Obtain an explicit new migration request before changing
authentication providers. Do not infer such a request from a connector chip.
