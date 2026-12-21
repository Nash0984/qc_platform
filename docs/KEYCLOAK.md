---
description: "How to run the development Keycloak identity provider and sign in to the platform through it. Not for production."
---

# Signing in through Keycloak (development)

Keycloak is the free identity provider the project uses in development. Staff sign in through it over OpenID Connect (OIDC), the same way they sign in through Okta. The platform has no Keycloak-specific code. Sign-in is in `server/auth/federation.ts`.

{% hint style="danger" %}
Do not use this setup in production. The development deployment reaches Keycloak over plain http. The local Keycloak administrator password must be supplied by the developer and no client secret is provided by the repository. A production deployment refuses a provider without https (`validateInvariants` in `server/config.ts`).
{% endhint %}

## Run it

{% stepper %}
{% step %}
**Start Keycloak.**

Set `KC_BOOTSTRAP_ADMIN_PASSWORD` in your local environment, then run `npm run keycloak:start`. Docker Compose starts Keycloak 26.8.0 on port 8080. It does not import a realm or create demonstration accounts.

{% endstep %}

{% step %}
**Start the platform.**

Run `npm run dev:keycloak`. It starts the platform on port 3000 with the `dev-keycloak` deployment in `settings/agencies/dev-keycloak/`.
{% endstep %}

{% step %}
**Sign in.**

1. Create the `qc-demo` realm and the `qc-platform` OIDC client in Keycloak, with the exact callback and logout URLs shown in the `dev-keycloak` deployment settings. Set the client secret in `KEYCLOAK_CLIENT_SECRET`.
2. Add the human-role groups configured by the deployment and manually provision an authorized test identity in the needed group.
3. Open `http://localhost:3000`, choose Keycloak, and sign in with the identity you configured.
4. Finish the platform's own second sign-in step.
{% endstep %}
{% endstepper %}

The repository pins Keycloak 26.8.0. The latest Keycloak documentation covers 26.8.1 (read October 23, 2026).

## What the realm holds

- The deployment expects realm `qc-demo` and client `qc-platform`. Configure a confidential client with the authorization code flow and PKCE S256, plus the exact callback and back-channel logout URLs.
- The deployment maps human-role groups named `qcp-<role id>`. The service role signs in with an API key, so it has no group.
- Configure a `groups` mapper for role claims and a `staff_id` mapper when eligibility staff IDs are used.
- `settings/agencies/dev-keycloak/deployment.json` maps each group back to its role.
- No users, shared passwords, realm exports, or client secrets are supplied by the repository.

## What happens at sign-in

- The dev deployment sets `jitProvision: true`. The first sign-in creates the account from the groups and binds it to Keycloak's issuer and subject. Roles follow the groups at each sign-in.
- A person with no mapped group cannot sign in.
- The platform never claims an existing account by email under the default `accountResolution`. Read [Accounts from the identity provider](PROVISIONING.md).
- The platform still asks for its own second sign-in step, because `trustIdpMfa` is `false`.
- Password sign-in on the platform is only for the break-glass administrator (`localSignIn: break_glass_only`).

## Ending access

Keycloak does not push people to the platform. Its SCIM API became a preview feature in Keycloak 26.7.0 (July 9, 2026). It is off unless you turn on the `scim-api` feature. It makes Keycloak a SCIM server, so it receives users and does not send them (Keycloak release notes, read October 23, 2026). Because of this, the platform has no SCIM feed from Keycloak.

Access ends in two ways:

| Action in Keycloak                  | What the platform does                                                                                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| An administrator signs the user out | Keycloak posts a signed logout token to `/api/auth/oidc/keycloak/backchannel-logout`. The platform checks it and ends every session of that person.                            |
| An administrator disables the user  | Keycloak sends no signal. The hourly provider check ends the session at the next check, within `auth.session.idpRecheckMinutes`. Read [Authentication design](AUTH_DESIGN.md). |

To end access at once, disable the person in Keycloak and also sign them out.

The logout token is checked for signature, issuer, audience, age (5 minutes at most), the logout event, and a `jti` that was not used before. Test: `test/oidc_backchannel_logout.test.ts`.

{% hint style="info" %}
Open question for Graham: the old version of this page gave timings from a browser check on October 15, 2026 against Keycloak 26.8.0. Sessions ended within 2 seconds after a sign-out, and within 64 seconds after a disable with a one-minute check. I found no test or record of that check in the repository, so I removed the figures. Do you want them back, with a test that shows them?
{% endhint %}

## Production Keycloak

A production Keycloak needs https. The old version of this page also named FIPS strict mode on a host with FIPS enabled. It named a BouncyCastle FIPS module on a current FIPS 140-3 certificate. It pointed to a project note on sign-in providers.

{% hint style="info" %}
Open question for Graham: the repository says only that the platform claims no FIPS 140 validated module. The host must run Node against a validated OpenSSL in FIPS mode (`docs/NIST_800_53_MAP.md`, control SC-13). It says nothing about Keycloak FIPS strict mode or BouncyCastle. Should that requirement stay on this page, and where is its source?
{% endhint %}

## Sources

- Keycloak, "Importing and exporting realms" (the `--import-realm` option), read October 23, 2026.
- Keycloak, release notes for 26.7.0 (SCIM API preview), July 9, 2026.
