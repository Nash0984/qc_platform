<!-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC -->
<!-- SPDX-License-Identifier: LicenseRef-Proprietary -->

# Signing in through Keycloak (development)

Staff sign in through the State's identity provider over OpenID Connect (OIDC). Keycloak is the free provider used in development, and the option for a State that has no provider of its own. Okta and the others use the same code (`server/auth/federation.ts`).

## Run it

1. `npm run keycloak:realm` writes `dev/keycloak/qc-demo-realm.json` from the demonstration staff and the human roles in `settings/policy/base.json`.
2. Start Keycloak 26.8.0 on port 8080 with that realm: `npm run keycloak:start` (Docker), or unzip the release from github.com/keycloak/keycloak/releases, copy the realm file to `data/import/`, and run `bin/kc.sh start-dev --import-realm`.
3. `npm run dev:keycloak` starts the platform on port 3000 with the `dev-keycloak` State.
4. Open http://localhost:3000, choose "Sign in with Demonstration State sign-in (Keycloak)", and sign in as any demonstration user (for example reviewer1@demo.example) with the demonstration password.

## What the realm holds

- Realm `qc-demo`, client `qc-platform`: confidential, authorization code with PKCE (S256), one exact redirect URI, back-channel logout URL set.
- One group per human role, named `qcp-<role id>` (15 groups; the service role signs in with a key, so it has none). The `groups` claim carries them; `settings/agencies/dev-keycloak/deployment.json` maps each back to its role.
- The demonstration staff as users, each in the group for their role. Eligibility staff carry `staff_id`, sent as the `staff_id` claim.
- Brute-force lockout on, password length 14.

## What happens at sign-in

- First sign-in creates the account from the groups (`jitProvision`), bound to Keycloak's issuer and subject. Roles follow the groups at each sign-in. No mapped group: refused (DE-7.2, DE-7.3). An existing account is never claimed by email (docs/PROVISIONING.md).
- The platform still asks for its own second factor, because the provider is not trusted to assert MFA (`trustIdpMfa: false`).
- Password sign-in on the platform is for the break-glass administrator only (`localSignIn: break_glass_only`).

## Ending access (DE-7.4)

Keycloak's SCIM feature only receives users; it cannot send them to the platform. So for Keycloak, access ends through OpenID Connect Back-Channel Logout 1.0 (`POST /api/auth/oidc/keycloak/backchannel-logout`). Keycloak signs a logout token; the platform checks it and ends every session of that person.

Checked in a browser on 2026-10-15 against Keycloak 26.8.0:

| Action in Keycloak                                                                    | Platform sessions                                                                                  |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Administrator signs the user out (Users, Sessions, Sign out; or the admin API logout) | Ended within 2 seconds                                                                             |
| Administrator disables the user                                                       | Refused at the next hourly provider check, so within one hour (64 seconds with a one-minute check) |

Disabling sends no signal, so the hourly provider check (docs/AUTH_DESIGN.md) is what ends access: at the check Keycloak shows its sign-in page and the platform keeps refusing the session. To end access at once, a Keycloak administrator disables the person and also signs them out. Okta sends SCIM deactivation, which ends sessions on its own (`server/routes/scim.ts`).

## Not for production

The dev State reaches Keycloak over plain http, uses a known client secret and a known admin password. A production deployment refuses a provider without https (`validateInvariants`). A production Keycloak needs https, FIPS strict mode on a FIPS-enabled host, and a BouncyCastle FIPS module on a current FIPS 140-3 certificate; see the project note on sign-in providers.
