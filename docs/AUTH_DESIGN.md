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

The break-glass administrator has a password and must also use a passkey or security key. The account is turned off until two different people approve a request. Neither can be the requester. The account turns off again after the time limit in the `breakGlass` setting. Code: `server/auth/break_glass.ts`.

## Passwords and lockout

- The password rules are in `auth.password`: a minimum length, a ban on common words, and the hashing cost.
- The platform stores a password as PBKDF2-HMAC-SHA-512 with a random 16-byte salt. The default is 210,000 iterations. This is a Federal Information Processing Standards (FIPS) approved method from NIST SP 800-132.
- An older scrypt hash still works. The platform replaces it at the next successful sign-in.
- `auth.lockout` sets how many wrong attempts lock an account (1 to 100) and for how many minutes (at least 1). The defaults are 5 attempts and a 15-minute lock.
- The count of wrong attempts has no time window. It resets only after a right password and, for people with an authenticator app, a right code.
- Wrong authenticator app codes and wrong recovery codes add to the same count.
- While an account is locked, the platform refuses every code check, even a right code.
- A passkey signature does not add to the count, because a signature cannot be guessed.

## Second sign-in step

Every human user must complete a second sign-in step before any case data is reachable. A session moves through three stages, and the server refuses all routes outside `/api/auth/` until the stage is `full`.

```mermaid
stateDiagram-v2
    [*] --> enroll: Password right, no second step yet
    [*] --> pending: Password right, second step exists
    enroll --> full: Set up and confirm a second step
    pending --> full: Enter a code or use a key
    full --> [*]: Sign out, idle limit, absolute limit, role change, or turn-off
```

The methods are:

- **Authenticator app.** A time-based one-time password (TOTP, RFC 6238). The platform refuses a code it has already accepted.
- **Passkey or security key.** WebAuthn, at authentication assurance level 2 (AAL2).
- **Recovery codes.** The count is in `auth.mfa.recoveryCodes` (10 by default). Each code works once. The platform stores only a hash of each code.

The platform seals each TOTP secret with AES-256-GCM. The key comes from `QCP_DATA_KEY`. The server refuses to start without it. The one exception is `QCP_ALLOW_DEV_KEY=1`, which the dev and seed scripts set so a generated key can be used.

### Accounts that need a passkey or security key

The break-glass administrator must use a passkey or security key. So must anyone who holds a role listed in `auth.mfa.phishingResistantRoles`. The base file lists no roles, so only the break-glass account is affected until a jurisdiction adds some.

For these accounts the platform refuses and logs authenticator app codes and recovery codes. An authenticator app set up earlier does not count. The source for the rule is NIST SP 800-63B-4 section 3.2.5. Test: `test/key_only.test.ts`.

### Step-up

Decisions at a human gate marked `stepUp` need a second-step check within `auth.mfa.stepUpMinutes` (5 by default). The web app asks for the code and retries.

## Sessions

- The session token is a random value. The database stores only its hash.
- The cookie is HttpOnly and SameSite=Strict. Over https it is also Secure and takes the `__Host-` name prefix.
- A session ends after `auth.session.idleMinutes` without use (15 by default, at most 60) or after `auth.session.absoluteHours` (8 by default, at most 24).
- A role change, a turn-off, or an inactivity turn-off ends every session of that person at once.
- Every request that changes data must carry the header `x-csrf-token` with the session's token. One route is exempt: the SAML return. Its signed answer, request ID and round-trip cookie prove it is genuine.
- The gate checks the route the router matched, not the raw address. An escaped address such as `/%61pi/cases` gets the same checks as `/api/cases`.

Code: `server/routes/gate.ts`. Tests: `test/session.verify.test.ts` and `test/routes.guard.test.ts`.

## Sign in through the jurisdiction's identity provider

The platform signs staff in through OpenID Connect (OIDC) or Security Assertion Markup Language (SAML) 2.0. Code: `server/auth/federation.ts`. Setup pages: [Keycloak](KEYCLOAK.md), [Okta](OKTA.md), [Auth0](AUTH0.md) and [Clerk](CLERK.md).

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

By default the platform still asks for its own second sign-in step. If a provider sets `trustIdpMfa: true` and its ID token carries `amr` with `mfa`, the platform skips its own step for OIDC sign-ins. SAML sign-ins never skip it.

{% hint style="info" %}
Open question for Graham: a person with a role in `auth.mfa.phishingResistantRoles` skips the passkey rule when they sign in through a provider with `trustIdpMfa: true` (`server/auth/federation.ts`, line 692). Should the platform still require a passkey for these roles?
{% endhint %}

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

## Not built

- Account recovery through a help desk.
- Device trust and risk-based sign-in.
- A penetration test report.
