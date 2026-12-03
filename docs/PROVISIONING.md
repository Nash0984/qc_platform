---
description: "How accounts and roles reach the platform from the jurisdiction's identity provider, by sign-in or by System for Cross-domain Identity Management (SCIM)."
---

# Accounts from the State's identity provider

Staff accounts come from the jurisdiction's identity provider, such as Okta, Entra ID or Keycloak. The platform reads the provider's groups, turns them into roles, and creates or turns off accounts to match.

Code: `server/auth/provisioning.ts` holds the account rules. `server/auth/scim.ts` and `server/routes/scim.ts` hold the System for Cross-domain Identity Management (SCIM) 2.0 server. `server/auth/federation.ts` holds the OpenID Connect (OIDC) and Security Assertion Markup Language (SAML) sign-in. Settings: the `auth` block in `settings/policy/base.json`, overridden in `settings/agencies/<name>/deployment.json`. The schema is in `server/config.ts`.

{% hint style="info" %}
Open question for Graham: this title says "State's". The agency's word rule says "jurisdiction's". Changing it also changes the link text in `SUMMARY.md`, which this rewrite did not edit.
{% endhint %}

## How accounts work

- The platform identifies a person by the provider's issuer plus subject, never by email. One identity belongs to one account.
- Roles come from provider groups through one map: `auth.idpRoleMapping.map`. The groups can arrive in a sign-in claim, a SAML attribute or a SCIM group push. The claim name can be a path of keys joined by dots, such as `public_metadata.groups`, for a provider that sends groups inside an object claim.
- `Provisioning.rolesFor` turns groups into roles. It holds back a role in these cases, and writes each one to the audit log as `user.roles.withheld`:
  - The role is not in the jurisdiction's settings.
  - The role is not a human role. Only human roles can come from a provider.
  - The role needs a staff ID and the person has none yet. It waits until the ID arrives.
  - The role is the reserved software owner. Only an explicit trusted-operator claim or transfer can grant it.
- `AuthService.setRoles` refuses a role pair listed in `roleExclusions`, whatever the source. This check is in `server/auth/service.ts` and `Policy.rolesAreCompatible`, not in `rolesFor`.
- A person with no role after mapping cannot sign in. The error is `no_role`.
- Accounts from a provider have no platform password. An administrator cannot edit their roles. The error is `role_from_idp`. The identity team changes the groups instead.
- An administrator cannot give an eligibility staff role to anyone by hand. The error is `iee_role_from_idp`.

## Choose one model for each provider

Each provider uses one of two models. The schema refuses a configuration that uses both.

| Question                     | Just-in-time (no SCIM)                                                                                                           | SCIM                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| When is the account created? | At first sign-in, when the groups give at least one role and the provider sends an email                                         | When the provider sends `POST /Users`                             |
| Where do roles come from?    | The group claim, at each sign-in                                                                                                 | SCIM group pushes, as they happen                                 |
| How does access end?         | The provider logs the person out, or the hourly check refuses the session. The account stays until an administrator turns it off | `active` set to false turns the account off and ends all sessions |
| What do you set?             | `jitProvision: true` on the provider                                                                                             | `auth.scim` as `{provider, tokenEnv}`, and `jitProvision` off     |

For the hourly check, read [Authentication design](AUTH_DESIGN.md).

The check `validateInvariants` in `server/config.ts` refuses a SCIM provider that is not configured, or that has `jitProvision` on.

## What happens at sign-in

`Provisioning.resolveAtSignIn` finds or makes the account in this order.

```mermaid
flowchart TD
    A[Provider answers with issuer, subject, email, groups] --> B{Account bound to this issuer and subject?}
    B -- Yes --> G
    B -- No --> C{accountResolution is verified_email, email verified, and an unlinked active account has this email?}
    C -- Yes --> D[Link the account once and leave an identity_linked notice]
    D --> G
    C -- No --> E{SCIM does not serve this provider, jitProvision is on, email and groups present, and groups give a role?}
    E -- Yes --> F{Email already used by another account?}
    F -- Yes --> X1[Refuse: no_account]
    F -- No --> F2[Create the account and bind it]
    F2 --> G
    E -- No --> X1
    G{Account active?} -- No --> X2[Refuse: disabled]
    G -- Yes --> H[Take roles from the groups, unless SCIM serves the provider]
    H --> I{At least one role?}
    I -- No --> X3[Refuse: no_role]
    I -- Yes --> J[Sign in]
```

Each refusal writes an `auth.federated` entry with outcome `deny`.

### Link an existing account

Each provider has an `accountResolution` setting.

| Value               | What it does                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `subject` (default) | Only an account already bound to the provider's issuer and subject can sign in. Under SCIM, the `externalId` is the subject. The platform binds it when it creates or updates the account. If the two differ, nobody signs in. |
| `verified_email`    | The first sign-in with an email the provider marks verified links one active account that has no link yet. The break-glass account is never linked. The person gets a notice.                                                  |

SAML sign-ins never carry a verified email, so a SAML sign-in never links by email.

## SCIM server

The SCIM server lives under `/scim/v2`. It answers with the content type `application/scim+json`.

| Path                                                   | Methods                 | Notes                                                                                          |
| ------------------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------- |
| `/Users`                                               | GET, POST               | Filters: `userName eq`, `externalId eq` and `id eq`. The most you can ask for is 200 per page. |
| `/Users/{id}`                                          | GET, PUT, PATCH         | PUT replaces what it sends. PATCH takes `replace` operations such as `active` set to false.    |
| `/Users/{id}`                                          | DELETE                  | Answers 501. Set `active` to false instead. The platform keeps the record.                     |
| `/Groups`                                              | GET, POST               | Filters: `displayName eq`, `externalId eq` and `id eq`. `excludedAttributes=members` works.    |
| `/Groups/{id}`                                         | GET, PUT, PATCH, DELETE | Rename, add members, remove members, or replace members.                                       |
| `/ServiceProviderConfig`, `/ResourceTypes`, `/Schemas` | GET                     | Describe what the server supports.                                                             |

Rules for the SCIM server:

- The bearer token comes from the environment variable named in `auth.scim.tokenEnv`. The default name is `SCIM_TOKEN`. The token needs at least 32 characters. The platform compares hashes in constant time.
- The server allows 600 requests a minute.
- Without `auth.scim`, every route answers 404. A wrong or missing token gets 401.
- Filters accept `eq` only.
- The platform keeps these user fields: `userName` (the email), given and family name, `displayName`, `externalId`, `active`, and the enterprise fields `employeeNumber` (staff ID), `department` (office) and `manager.value`. It ignores the password and every other field.
- The software owner, break-glass account and service accounts are invisible to SCIM.
- Every create, change, turn-on, turn-off, role change, withheld role and group change goes to the audit log. A `user.update` entry lists the changed `fields`.

### Turn an account off and on

- `active` set to false disables the account, ends every session, and removes the sign-in link. If the account was linked, the person gets a notice about the removed link.
- `active` set to true turns the account on again, clears the lockout, and restarts the 90-day inactivity clock. With `accountResolution` set to `subject`, the platform binds the stored `externalId` again. With `verified_email`, the next sign-in links the account again.

## Notices to the person

The person sees these notices at the next sign-in:

| Kind                 | When                                                  |
| -------------------- | ----------------------------------------------------- |
| `identity_linked`    | A sign-in identity was linked to the account.         |
| `identity_removed`   | The link was removed, and the account stays.          |
| `account_disabled`   | The account was turned off.                           |
| `account_enabled`    | The account was turned on.                            |
| `inactivity_warning` | The account will turn off soon. See the next section. |

## Account management

For inactivity turn-off, notices to the security manager, access reviews and unusual-use alerts, read [Account management](ACCOUNT_MANAGEMENT.md). An account turned off for inactivity keeps its link, so it can be turned on again.

An account from the provider gets a privileged role straight from its groups, with no role request at gate HG-14. The provider's group membership is the agency's own approval step, and the platform cannot edit those roles (`role_from_idp`). The last-decider rule also does not apply there: when the provider removes HG-14's role from its last active holder, or turns that account off, the change applies. The provider is the record of who works for the agency. A turn-off by the provider writes `lastDecider: true` on its audit row, and the security role's notice names the recovery step ([Authentication](AUTH_DESIGN.md#the-first-security-manager)).

## Not built

- A check against a live Okta organization. It would show whether the SCIM `externalId` that Okta sends equals the `sub` claim in its ID token. If they differ, nobody signs in under `subject`.
