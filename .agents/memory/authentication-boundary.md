---
name: QC Platform authentication boundary
description: Owner-approved agency federation without Replit-managed sign-in, while preserving QC authorization and owner recovery.
---

Use agency-controlled OIDC or SAML as the normal deployment sign-in architecture,
without Replit-managed identity coupling. Keep QC-owned permissions, sessions,
audit, and sensitive-action controls separate from the agency identity provider.

**Why:** The owner explicitly approved completing provider-neutral sign-in and
removing Replit-managed Clerk coupling. This supersedes the earlier Clerk
migration decision; no particular identity brand is a product requirement.

**How to apply:** Cover the software owner, break-glass account, every configured
human role, and service/API identities. Preserve explicit operator ownership and
local owner recovery. Provider groups must never claim ownership. Rely on
provider MFA only with configured trust and verified fresh assurance; generic
claims do not establish phishing resistance. Keep local factors where the
provider does not establish the required assurance. Do not share users, sessions
or credentials with sibling products or assume development identity exists in
an agency deployment. Test real redirects and server-created browser sessions,
not mocked authentication replies.
