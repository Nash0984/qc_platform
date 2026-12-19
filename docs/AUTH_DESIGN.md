---
description: 'How staff sign in, how the second sign-in step, sessions and the hourly identity provider check work, and which settings control them.'
---

# Authentication design

This page describes how sign-in works today, from the code in `server/auth/` and `server/routes/gate.ts`. Each jurisdiction sets its values in the `auth` block of `settings/policy/base.json`. A jurisdiction overrides them in `settings/agencies/<name>/deployment.json`. The schema and its limits are in `server/config.ts`.

{% hint style="info" %}
The numbers in this page are the defaults in `settings/policy/base.json` on October 23, 2026. If the file and this page differ, the file is right.
{% endhint %}

## Sign in with a password

The setting `auth.localSignIn` decides who can use a password held by the platform.

| Value              | Who can sign in with a password                                         |
| ------------------ | ----------------------------------------------------------------------- |
| `break_glass_only` | Only the break-glass administrator. This is the default.                |
| `off`              | Nobody. Everyone signs in through the jurisdiction's identity provider. |
| `demo`             | Any local account. A production deployment refuses this value.          |

Staff accounts that come from an identity provider have no password here. The platform refuses to create one.

When an agency provider is configured, staff accounts are created through its
group mapping at first sign-in or through SCIM. The Accounts screen does not
offer staff passwords. The operator-claimed software owner retains the separate,
explicitly enabled `softwareOwnership.localSignIn` recovery path; ownership
cannot be claimed by provider groups or email matching. An operator can claim
an already federated account with `npm run owner:claim`, or explicitly transfer
ownership to it using that command's target confirmations.

The break-glass administrator has a password and must also use a passkey or security key. The account is turned off until two different people approve a request. Neither can be the requester. Each approver writes a reason of 10 to 500 characters, kept on the request and its `breakglass.approve` audit row, and confirms a second sign-in step within `auth.mfa.stepUpMinutes`, as gate HG-14 asks for a privileged role (NIST SP 800-53 AC-5, AU-3). The account turns off again after the time limit in the `breakGlass` setting. Any administrator can also turn it off at once from the account list, with no approvers; that ends the open request and is logged as `breakglass.close` (NIST 800-53 AC-2(3), AC-14). The account list cannot turn it on, change its roles or reset its sign-in. Code: `server/auth/break_glass.ts`.

## Passwords and lockout

- The password rules are in `auth.password`: a ban on common words, the hashing cost, and the starting minimum length, which is 8. The platform owner (the account that holds `software:own`) can change the minimum from 6 to 64 on the Configuration page, under "Minimum password length". The saved value is in `agency_security_settings`, read at every password check by `server/auth/password_minimum.ts`, and each change is audited as `config.password_minimum_length` with the old value, the new value and the account. A change applies only to new or changed passwords; sign-in never checks length, so nobody is locked out. The server never accepts a length below 6. NIST SP 800-63B-4 sec. 3.1.1.2 asks for 15 characters for password-only sign-in and 8 with a second factor, so 8 is the owner's choice (Graham O'Neill, 2026-12-19). Other rules stay: the common-word check, the email-name check, the repeated-character check and the 256-character maximum.
- The platform stores a password as PBKDF2-HMAC-SHA-512 with a random 16-byte salt. The default is 210,000 iterations. This is a Federal Information Processing Standards (FIPS) approved method from NIST SP 800-132.
- An older scrypt hash still works. The platform replaces it at the next successful sign-in.
- `auth.lockout` sets how many wrong attempts lock an account (1 to 100), for how many minutes (at least 1), and the window in minutes in which wrong attempts count (at least 1). The defaults are 3 attempts in 120 minutes and a 15-minute lock, the figures in IRS Publication 1075 AC-7. A wrong attempt older than the window no longer counts. A lock ends by itself. The break-glass account locks the same way, and its lock raises a `locked_out` alert.
- The count of wrong attempts has no time window. It resets only after a right password and, for people with an authenticator app, a right code.
- Wrong authenticator app codes add to the same count.
- While an account is locked, the platform refuses every code check, even a right code.
- A passkey signature does not add to the count, because a signature cannot be guessed.

Private practice accounts can recover a lost password through a one-time email link. The request response does not reveal whether an address matches an account. Links expire after 30 minutes and work once. One request per address is allowed every five minutes. A reset changes the password and clears the lockout. It ends existing sessions and sends a confirmation email. It keeps any passkey or security key and does not sign the person in. Code: `server/practice/registration.ts`. Test: `test/practice_password_reset.test.ts`.

## Second sign-in step

Every human user must complete a second sign-in step before any case data is reachable. A session moves through three stages, and the server refuses all routes outside `/api/auth/` until the stage is `full`.

```mermaid
stateDiagram-v2
    [*] --> enroll: Password right, no second step yet
    [*] --> pending: Password right, second step exists
    enroll --> full: Set up and confirm a second step
    pending --> full: Use a passkey or key
    full --> [*]: Sign out, idle limit, absolute limit, role change, or turn-off
```

The methods are:

- **Passkey or security key.** WebAuthn, at authentication assurance level 2 (AAL2). A synced passkey is fine at AAL2. This is the default for every staff role.
- **Agency sign-in.** An OIDC provider with `trustIdpMfa: true` whose ID token says `acr` is `phr` or `phrh` (see [The provider's second step](#the-providers-second-step)).
- **Authenticator app.** A time-based one-time password (TOTP, RFC 6238), only for the roles in `auth.mfa.appCodeRoles`. The platform refuses a code it has already accepted.

There are no recovery codes. A person who loses their key asks a security manager for a sign-in reset (see [Lost key](#lost-key)).

The platform seals each TOTP secret with AES-256-GCM. The key comes from `QCP_DATA_KEY`. The server refuses to start without it. Isolated local development may set `QCP_ALLOW_DEV_KEY=1` to use a generated key; production must not use that option.

### Accounts that need a passkey or security key

Every staff account must use a passkey or security key, or an agency sign-in that counts. NIST SP 800-63B-4 (July 2025) section 2.2.2 requires phishing-resistant authentication for federal agency staff, contractors and partners. This is not a determination that every state deployment is a federal system or has the same impact level. Each agency must establish its applicable assurance, IRS/CMS obligations, and system boundary. QC's default is phishing-resistant sign-in; the platform does not claim AAL3.

An agency may let some roles use authenticator app codes:

- `auth.mfa.appCodeRoles` lists the role ids. The default is empty.
- `auth.mfa.appCodeReason` says why. The settings check fails when roles are listed and the reason is empty, and when a listed role does not exist.
- A person may use app codes only when every role they hold is listed. One role not on the list means a key.
- The break-glass administrator never may use app codes.
- Each app-code set-up and sign-in writes the reason into its audit entry.

For everyone else the platform refuses and logs app codes. An authenticator app set up earlier does not count. Test: `test/key_only.test.ts`.

### Lost key

A person who loses their passkey or security key asks a security manager to reset their sign-in. NIST SP 800-63B-4 section 4.2 covers account recovery. The security manager first checks who the person is, for example in person or through the person's supervisor.

1. The security manager sends `POST /api/admin/users/<id>/reset-sign-in` with a reason. It needs the permission `user:reset_sign_in`, which only the `security_manager` role holds.
2. Gate HG-13 applies: a human, signed in at AAL2, with a fresh second factor (`auth.mfa.stepUpMinutes`) and a written reason.
3. Nobody can reset their own sign-in.
4. The platform removes the person's passkeys, security keys and authenticator app, and ends every session they hold.
5. The audit log gets `auth.mfa.reset` with the security manager, the person and the reason. The person gets an account notice (section 4.2.3 says recovery SHALL notify the person). The security role gets a `sign_in_reset` notice.
6. The person signs in with their password or agency sign-in. They must register a new passkey before any case data.

Code: `AuthService.resetSignIn` in `server/auth/service.ts`. Test: `test/key_only.test.ts`.

### Step-up

Decisions at a human gate marked `stepUp` need a second-step check within `auth.mfa.stepUpMinutes` (5 by default). The web app asks for the passkey or security key, or the app code for a role allowed one, and retries.

## Privileged roles need a second person (gate HG-14)

A role in `accountManagement.privilegedRoles` (system admin, security manager, security auditor and QC director by default) does not apply when an administrator gives it by hand, at account creation or as a role change. A role change replaces the account's roles with the set sent. The roles in that set that are not privileged apply at once; when every role sent is privileged, the account keeps its current roles while it waits. A row in `role_grant_requests` keeps the whole set and waits for a decision, with the audit action `role_grant.request` (NIST SP 800-53 AC-2, AC-2(7) and AC-5, SEC-101(b) and (c)).

- `GET /api/admin/role-grants` lists the waiting requests to anyone with `user:admin` and to the role of gate HG-14.
- `POST /api/admin/role-grants/:id/decide` takes `{decision: 'approve' | 'refuse', reason}`. The reason is 3 to 500 characters.
- The decider meets gate HG-14 in `settings/policy/base.json`: the required role (`security_manager`), a person signed in at AAL2, a second factor confirmed within `auth.mfa.stepUpMinutes`, and a written reason (`Policy.canDecide`). The decider holds no `user:admin`, so the people who send requests never decide them. The decider is not the person who asked and not the person the role is for.
- The step-up message asks for a passkey or security key, and also names an app code when the decider's role is in `auth.mfa.appCodeRoles`.
- A request id is checked after sign-in. A bad id gets 400, a missing one 404, a decided one 409. Each refusal writes a `role_grant.decide` deny row.
- Approval checks the account as it is now: the role checks of any role change, the break-glass rule, and that the account's roles match `roles_at_request`, the sorted list saved when the request was sent. The match, the break-glass rule, the identity provider rule and the sender check are read before the transaction and again under the account row lock. A mismatch gets 409 and asks the decider to refuse the request and ask for a new one. The administrator who sent the request must still be an active administrator.
- Approve replaces the account's roles with the set the request holds and ends the person's sessions. It is refused when that would leave fewer than two people to receive security notices (409 `last_watchers`) or no active holder of HG-14's role (409 `last_decider`). The decision, the role change and the `role_grant.decide` audit row commit together.
- A later role change that drops the waiting role closes the request. Turning the account off or back on, by hand or by the identity provider, closes it too.
- An account made with only privileged roles has no role until approval, so it is created turned off, and approval turns it on.
- One request waits per account (unique index `role_grant_requests_one_waiting`). A second one gets 409. A role change closes a waiting request it makes stale.
- A hand role change that removes HG-14's role from its last active holder gets 409 `last_decider` and a `user.change` deny row. The check runs under a per-agency advisory lock, so two removals at once cannot each leave the other as the last holder. Add a second holder first, through a role request that the current one approves.
- Turning an account off is never refused (NIST SP 800-53 AC-2(3) and AC-2(h)). A person who leaves, or an account past the inactivity limit, is turned off even when it is the last active holder of HG-14's role. The `user.disable` row then carries `lastDecider: true`, and the account watch's "turned off" notice to the security role says so and names the recovery step. The turn-off takes the account row lock and then the same per-agency lock as a role removal, so two turn-offs at once both see who is left and both write the marker.
- Only the break-glass service makes an account with the `breakGlass.email` address; any other path gets 403 and a deny row.
- Accounts from the agency's identity provider keep their provider groups. The break-glass account keeps its own two-person rule. It is created turned off in one INSERT.

### Turning a privileged account back on

`POST /api/admin/users/:id/enable` (`AuthService.enableAccount`, checked under the account row lock) refuses a turned-off account that holds a privileged role, with 403 `role_grant_required` and a `user.enable` deny row. The administrator sends the account's roles through `POST /api/admin/users/:id/roles` while it is off. That makes a request even when no role is added. Approval turns the account on in the same transaction, with a `user.enable` row that names gate HG-14. An account with no privileged role turns on in one step.

### The first security manager

Gate HG-14 needs someone to decide the first request. `npm run admin:create -- --email <address> --name "<full name>" --security-manager` creates the agency's first holder of HG-14's required role, read from the settings, while no active account in the agency holds that role. Without the flag the script creates an agency administrator (a role that holds `user:admin`, from the settings) while no active account holds such a role. Either can run first. A turned-off holder does not count, so the same runs recover an agency whose administrators or security managers were all turned off, for example by the inactivity sweep. The lock, the count and the new account share one transaction, so two runs at once make one account. Each run prints a one-time password once. The person must change it at first sign-in. On a hosted database, `bash scripts/first_admin.sh "Full Name" email` runs the same steps, prints the security manager step after the administrator, and takes `--security-manager` as a third word.

The same command is the recovery path after the last active security manager is turned off. So the deploy credential is the trust boundary: whoever can run `admin:create` on the server, with its `DATABASE_URL` and data key, can make a security manager. Limit that access to the people who run the server, and log it in the hosting platform. Each run also writes a `user.create` audit row with `via: create_admin`.

### Settings check

`validateInvariants` in `server/config.ts` refuses settings where gate HG-14 is missing or has no step-up, where a role that holds `user:admin` or decides HG-13 or HG-14 is not in `privilegedRoles`, or where HG-14's role holds `user:admin`.

Code: `AuthService.decideRoleGrant` in `server/auth/service.ts`. Tests: `test/delaware.access.test.ts`, `test/config.test.ts`, `test/agency_separation.test.ts`.

## Sessions

- The session token is a random value. The database stores only its hash.
- The cookie is HttpOnly and SameSite=Strict. Over https it is also Secure and takes the `__Host-` name prefix.
- A session ends after `auth.session.idleMinutes` without use (15 by default, at most 60) or after `auth.session.absoluteHours` (8 by default, at most 24).
- A full session used from another network address or browser than it last saw writes one `session.context_changed` audit entry (old and new address and browser) and records the new values. Nobody is signed out. The entry reaches the security event export without its detail.
- A role change, a turn-off, or an inactivity turn-off ends every session of that person at once.
- Every request that changes data must carry the header `x-csrf-token` with the session's token. One route is exempt: the SAML return. Its signed answer, request ID and round-trip cookie prove it is genuine.
- A request that changes data and that the browser marks `Sec-Fetch-Site: cross-site` is refused (403, `cross_site`), even with a good CSRF token. This is Fetch Metadata resource isolation from the OWASP CSRF Prevention Cheat Sheet. A request with no such header, or marked `same-origin`, `same-site` or `none`, goes on to the CSRF check. The SAML return is exempt, because the provider posts it from its own site.
- Every reply carries security headers from `@fastify/helmet`: a Content-Security-Policy (`default-src 'self'`, `frame-ancestors 'none'`, `base-uri 'none'`, `form-action 'self'`; styles still allow `'unsafe-inline'`, see `STYLE_SRC` in `gate.ts`), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy` `same-origin`, `Origin-Agent-Cluster` and `X-Content-Type-Options: nosniff`. `Strict-Transport-Security` is sent only over https. API replies carry `Cache-Control: no-store`.
- The gate checks the route the router matched, not the raw address. An escaped address such as `/%61pi/cases` gets the same checks as `/api/cases`.

Code: `server/routes/gate.ts`. Tests: `test/session.verify.test.ts` and `test/routes.guard.test.ts` (headers and Fetch Metadata).

## Sign in through the jurisdiction's identity provider

The platform signs staff in through agency-controlled OpenID Connect (OIDC) or Security Assertion Markup Language (SAML) 2.0. QC keeps its own application sessions, permissions, audit, and human decision gates. There is no required identity vendor or Replit-managed identity service. Code: `server/auth/federation.ts`. Setup examples: [Keycloak](KEYCLOAK.md), [Okta](OKTA.md), and [Auth0](AUTH0.md).

### OIDC

- The platform uses the authorization code flow with Proof Key for Code Exchange (PKCE, method S256), a state value and a nonce.
- Each round trip lasts at most 10 minutes. The platform deletes its record as it uses it.
- The round trip must finish in the browser that started it. A 10-minute HttpOnly cookie ties the two together (RFC 9700 section 4.7.1).
- The page to return to must be a path inside the app. The platform drops anything else.
- Every call to a provider must go to a host on the `outboundHosts` list. A production deployment also requires https.

### SAML

- The platform accepts only signed assertions that answer a request this platform sent in the last 10 minutes. It keeps request IDs in the database.
- It refuses answers that no request asked for. It uses each signed assertion once.
- Code: `server/auth/federation.ts`. Test: `test/saml.verify.test.ts`.

{% hint style="warning" %}
No SAML sign-in has been checked against a live provider. Only the test runs it.
{% endhint %}

### Back-channel logout

An OIDC provider can post a signed logout token to `/api/auth/oidc/<id>/backchannel-logout`. The platform checks the signature, issuer, audience, age and event. It accepts each token ID once. Then it ends every session of that person. Test: `test/oidc_backchannel_logout.test.ts`.

### Who the person is

The platform identifies a person by the provider's issuer plus subject, never by email. Roles come from the provider's groups through one map. See [Accounts from the identity provider](PROVISIONING.md).

### The provider's second step

By default the platform still asks for its own passkey or security key. A provider's sign-in counts as the second step only in these cases:

- The provider is OIDC and sets `trustIdpMfa: true` under the agency's trust agreement. The platform sends `acr_values=phr` and requests `auth_time`, verifies the ID-token signature against the configured issuer's keys, and validates issuer, audience, nonce, and expiry. Only a recent signed `auth_time` allows skipping QC's factor. Missing or stale freshness falls back to QC's factor. A sensitive-action reauthentication additionally requests and validates `max_age` equal to `auth.mfa.stepUpMinutes` in seconds.
- The ID token says `acr` is `phr` (phishing resistant) or `phrh` (phishing resistant and hardware protected). These values come from OpenID Connect EAP ACR Values 1.0 (June 15, 2025), section 2.
- An ID token that says only `amr` with `mfa` counts only for a person whose every role is in `auth.mfa.appCodeRoles`.

SAML sign-ins do not currently replace QC's factor: no SAML authentication-context trust mapping is configured in this implementation. A signed SAML assertion establishes identity, not an unproven authentication strength. The person uses a local passkey or security key. Tests: `test/api.test.ts` and `test/saml.verify.test.ts`.

Trusted OIDC sessions can confirm a sensitive action through the agency provider
instead of maintaining an additional QC authenticator. The step-up round trip
is bound to the existing session, provider, account and browser; missing, weak,
or stale evidence cannot refresh `mfa_at`. A successful return rotates the QC
session token without extending its absolute lifetime. The action is not
automatically submitted: the person returns to the page and submits it again.
Provider rechecks alone never refresh sensitive-action freshness.

## Hourly check with the identity provider

A provider that sends no turn-off signal would leave a turned-off person signed in until the absolute limit. So every session that came from a provider goes back to that provider at least once every `auth.session.idpRecheckMinutes`. The schema refuses more than 60. The reason is NIST SP 800-53 control AC-2(13).

```mermaid
sequenceDiagram
    participant P as Person
    participant W as Web app
    participant S as Platform server
    participant I as Identity provider
    W->>W: Show notice 10 minutes before the check is due
    P->>W: Select "Check now" or change page
    W->>S: Start sign-in for the same provider
    S->>I: Authorization request
    I-->>S: Answer for the same person, or a refusal
    alt Same person confirmed
        S-->>W: New session token, same second step, same end time
    else Refused, turned off, no role, or other person
        S-->>W: Session ends and an auth.recheck failure is logged
    end
```

- The session row stores its provider and the time the provider last confirmed the person.
- When the hour is up, the server refuses every request from that session except sign-out. It answers 401 with `reauth_required`.
- Open event streams are checked every 25 seconds and end when the check falls due.
- The web app shows the notice 10 minutes before the check is due, or one quarter of the period if that is shorter. Code: `portal/components/app/recheck_sign_in.tsx`.
- A successful check keeps the second step, the assurance level, the end time and the CSRF token. It replaces the session token.
- The session ends if the provider refuses, the account is turned off or has no role, a different person signed in at the provider, or the provider is no longer in the configuration.

Test: `test/idp_recheck.test.ts`, which runs against a stand-in provider.

## Service accounts

A service account signs in with an API key that starts with `qcp_`. The database stores only a hash of the key. A key uses no cookie and no CSRF token. It cannot reach `/api/auth/` routes.

The service role (`service_adapter` in `settings/policy/base.json`) can only hold `intake:` permissions. A service account can never make a decision, because the gate for a decision requires a human.

## Audit log

The platform writes every sign-in, failure, second-step event, decision, refusal and case read to a hash-chained audit log. The auditor role can verify the chain. The administrator role cannot read the log or any case. Test: `test/auth.test.ts`.

## Internal implementation boundaries

`server/auth/service.ts` coordinates focused account-creation, role-management,
role-approval, password, authenticator, principal and session modules. The shared
resource contract contains database, configuration and audit dependencies;
it does not add another identity system or permission layer.

`server/auth/federation.ts` coordinates the separate OIDC and SAML protocol
modules. Verified assertions converge in `federated_session.ts`, where account
binding, required assurance and QC session rules remain shared.

Administrative screens live under `portal/pages/administration/`: account
management, audit, access explanation and the current person's account each
own a separate page. Account recovery uses the existing sign-in-reset control.

## Not built

- Device trust and risk-based sign-in.
- A penetration test report.
