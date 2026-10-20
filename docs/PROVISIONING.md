<!-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC -->
<!-- SPDX-License-Identifier: LicenseRef-Proprietary -->

# Accounts from the State's identity provider

Staff accounts come from the State's identity provider (Okta, Entra ID, Keycloak and others). Code: `server/auth/provisioning.ts` (the account model), `server/auth/scim.ts` (SCIM 2.0), `server/auth/federation.ts` (OIDC and SAML sign-in). Requirements and their primary sources: project note "Account provisioning and sign-in: requirements from primary sources" (RFC 7643, RFC 7644, Okta SCIM 2.0 reference, NIST SP 800-63C-4, NIST SP 800-53 Rev. 5, OpenID Connect Core 1.0).

## One model for every role

- A person is identified by the provider's issuer plus subject, never by email (OpenID Connect Core sec. 5.7; SP 800-63C-4 sec. 3.4). One identity belongs to one account (database unique index).
- Roles come from provider groups through one map, `auth.idpRoleMapping.map`, whether the groups arrive in a sign-in claim, a SAML attribute or a SCIM group push.
- Rules that differ by role live in one function (`Provisioning.rolesFor`):
  - only human roles can come from a provider;
  - a staff-scoped role (eligibility worker or supervisor) needs the person's staff id and waits, with an audit entry, until it arrives;
  - role pairs in `roleExclusions` are refused whole, whatever the source (NIST 800-53 AC-5).
- A person with no role after mapping cannot sign in (DE-7.2).
- Accounts from the provider have no platform password. An administrator cannot hand-edit their roles; the identity team changes their groups.

## Two provisioning models, one per provider

The State picks one per provider and records it in its trust agreement with the provider (SP 800-63C-4 sec. 4.6.3).

|                      | Just-in-time (no SCIM)                                                                                                                                                                                | Pre-provisioning (SCIM)                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Account created      | At first sign-in, when the groups give a role (`jitProvision: true`)                                                                                                                                  | When the provider sends it (POST /Users)                                        |
| Roles                | From the group claim at each sign-in                                                                                                                                                                  | From SCIM group pushes, as they happen                                          |
| Account switched off | Provider ends sessions by Back-Channel Logout; without that signal, the hourly provider check ends access within one hour (docs/AUTH_DESIGN.md). The account stays until an administrator disables it | active=false: disabled, sessions ended, sign-in link removed at once            |
| Configuration        | `auth.oidc.providers[].jitProvision: true`                                                                                                                                                            | `auth.scim: { provider, tokenEnv }`; that provider's `jitProvision` must be off |

An existing account is never claimed by email at sign-in. Under SCIM, the provider may match an existing account by userName (Okta does this before it creates); its first write then hands the account to the provider, and from then on the provider's groups decide its roles.

## How an existing account meets its first sign-in

Each provider sets `accountResolution` (part of the trust agreement, SP 800-63C-4 sec. 3.8.2):

- `"subject"` (default): only an account already bound to the provider's issuer and subject. Under SCIM, `externalId` is the provider's subject and the account is bound when provisioned (SP 800-63C-4 sec. 4.6.3). If the two ever differ, nobody signs in: it fails closed.
- `"verified_email"`: the first sign-in with an email the provider marks verified links an account not yet linked to any provider, once (a SCIM account, or one an administrator made). The break-glass administrator is never linked. The person gets a notice (SP 800-63C-4 sec. 3.8). SAML has no verified flag, so a SAML sign-in never links this way.

## SCIM endpoints (`/scim/v2`)

| Path                                             | Methods                 | Notes                                                                                                                                                   |
| ------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| /Users                                           | GET, POST               | filter `userName eq`, `externalId eq`, `id eq`; paging startIndex and count (max 200)                                                                   |
| /Users/{id}                                      | GET, PUT, PATCH         | PUT replaces what it sends (Okta custom apps send every change this way); PATCH takes Okta's `{"op":"replace","value":{"active":false}}` and path forms |
| /Users/{id}                                      | DELETE                  | 501: records are kept for 7 CFR 275 retention and the audit trail. Okta never deletes; it sets active to false                                          |
| /Groups                                          | GET, POST               | filter `displayName eq`; `excludedAttributes=members`                                                                                                   |
| /Groups/{id}                                     | GET, PUT, PATCH, DELETE | rename, add members, `remove members[value eq "id"]`, replace members                                                                                   |
| /ServiceProviderConfig, /ResourceTypes, /Schemas | GET                     | what is supported                                                                                                                                       |

- The bearer token is in the environment variable `auth.scim.tokenEnv` names (at least 32 characters, from the host's secret store). One token per State deployment; the token decides the agency (RFC 7644 sec. 6.1). With no `auth.scim`, every route answers 404.
- Kept: userName (the work email), given and family names, display name, externalId, active, staff id, office, manager id. Ignored: the placeholder password Okta sends, locale, and anything else.
- The break-glass administrator and service accounts are never visible to SCIM.
- Every create, change, enable, disable, role change, withheld role, refused group change and group change is in the audit log by id (NIST 800-53 AC-2(4)).

## Notices to the person

The person sees a notice at their next sign-in when a sign-in identity is linked to their account, or removed while the account is kept (SP 800-63C-4 sec. 3.8).

## Account management

Inactivity, notices to the security manager, access reviews and unusual-use alerts: docs/ACCOUNT_MANAGEMENT.md. An account switched off for inactivity keeps its link to the State's sign-in, so it can be switched back on; a SCIM `active=true` from the provider switches it back on and restarts its 90 days.

## Not built yet

- A check against a live Okta tenant, including whether Okta's SCIM externalId equals its ID token subject.
