# Authentication design

- **Who uses a password**: `auth.localSignIn` per deployment. `break_glass_only` (default): only the break-glass administrator; staff sign in through the State identity provider (OIDC or SAML). `off`: nobody. `demo`: any local account, refused in a production deployment.
- **Passwords**: min 14 chars (config), PBKDF2-HMAC-SHA-512 (FIPS-approved, NIST SP 800-132) with a 16-byte salt and 210,000 iterations (config), lockout after 5 failures in 15 min. Earlier scrypt hashes still verify and are replaced at the next sign-in.
- **MFA is required for every human user** before any case data is reachable. Sessions are staged `pending -> enroll -> full`; the server refuses all non-auth routes until `full`. Methods: TOTP (RFC 6238, replay-protected), WebAuthn passkeys/security keys (AAL2), 10 single-use recovery codes.
- **Key-only accounts**: the break-glass administrator, and any role listed in `auth.mfa.phishingResistantRoles`, can only use a passkey or security key (WebAuthn, phishing resistant; SP 800-63B-4 sec. 3.2.5). App codes and recovery codes are refused and logged; an app set up earlier does not count. Checked in Chromium with a virtual security key.
- **Step-up**: decision gates marked `stepUp` need MFA within 5 min (config); the UI prompts and retries.
- **Sessions**: opaque random token, stored hashed, HttpOnly + SameSite=Strict (+Secure in production), idle 15 min, absolute 8 h, revoked on role change or disable. CSRF header required on every state-changing call.
- **Federation**: OIDC authorization-code + PKCE with state and nonce (tested against a stand-in provider and in a browser against Keycloak 26.8.0, docs/KEYCLOAK.md); SAML wired through node-saml (untested). Back-Channel Logout 1.0 ends sessions when the provider signs someone out. Okta setup: docs/OKTA.md. Accounts and roles follow one model for sign-in and SCIM (docs/PROVISIONING.md): identity by issuer plus subject, never email; roles from provider groups through one map. Local MFA still applies unless the tenant marks the IdP as MFA-trusted.
- **Service principals**: API keys (hashed), scoped to `intake:write`, no cookies, cannot decide.
- **Secrets at rest**: TOTP secrets sealed with AES-GCM using `QCP_DATA_KEY` (required; a generated dev key is used only when QCP_ALLOW_DEV_KEY=1, which the dev and seed scripts set).
- **Audit**: every login, failure, MFA event, decision, denial and read of a case is chained and verifiable. System admin cannot read cases or audit; auditor cannot change anything.

Not done: account recovery by helpdesk workflow, device trust, risk-based auth, FedRAMP/StateRAMP controls, penetration test.
