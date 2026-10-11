# Authentication design

- **Passwords**: min 14 chars (config), scrypt, lockout after 5 failures in 15 min.
- **MFA is required for every human user** before any case data is reachable. Sessions are staged `pending -> enroll -> full`; the server refuses all non-auth routes until `full`. Methods: TOTP (RFC 6238, replay-protected), WebAuthn passkeys/security keys (AAL2), 10 single-use recovery codes.
- **Step-up**: decision gates marked `stepUp` need MFA within 5 min (config); the UI prompts and retries.
- **Sessions**: opaque random token, stored hashed, HttpOnly + SameSite=Strict (+Secure in production), idle 15 min, absolute 8 h, revoked on role change or disable. CSRF header required on every state-changing call.
- **Federation**: OIDC authorization-code + PKCE with state and nonce (tested against a mock IdP); SAML wired through node-saml (untested). Just-in-time provisioning maps IdP groups to roles via config. Local MFA still applies unless the tenant marks the IdP as MFA-trusted.
- **Service principals**: API keys (hashed), scoped to `intake:write`, no cookies, cannot decide.
- **Secrets at rest**: TOTP secrets sealed with AES-GCM using `QCP_DATA_KEY` (required; a generated dev key is used only when QCP_ALLOW_DEV_KEY=1, which the dev and seed scripts set).
- **Audit**: every login, failure, MFA event, decision, denial and read of a case is chained and verifiable. System admin cannot read cases or audit; auditor cannot change anything.

Not done: account recovery by helpdesk workflow, device trust, risk-based auth, FedRAMP/StateRAMP controls, penetration test.
