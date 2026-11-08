---
description: >-
  How to connect Clerk for staff sign-in over OpenID Connect, with the platform
  settings to change and what Clerk does not give you.
---

# Signing in through Clerk

Clerk works with the platform through the standard OpenID Connect (OIDC) protocol. The platform has no Clerk-specific code and no Clerk package. Sign-in runs in `server/auth/federation.ts`, the same code that serves [Okta](okta.md) and [Auth0](auth0.md).

Clerk acts as the identity provider. Staff sign in at Clerk, and Clerk sends the platform an ID token.

{% hint style="warning" %}
Not built: a check against a live Clerk application and a running platform. A test with a stand-in provider covers the role claim path (`test/api.test.ts`). The Clerk steps below follow the Clerk documents listed at the end, read on October 25, 2026. The development application's discovery document was read live on the same day.
{% endhint %}

## When to use Clerk

Clerk is a hosted service. Use it for development, demos, training and agencies that have no identity provider of their own.

* Clerk's own page says it has no FedRAMP authorization (Clerk, "Can Clerk handle enterprise requirements?", read October 25, 2026). Do not use it for a deployment that handles federal tax information or that must use FedRAMP-authorized services.
* Clerk keeps its data in the United States only, on the same page.
* The platform must be able to reach Clerk. A deployment that runs fully alone, with no outside calls, cannot use it.

## What differs from Okta

| Question                          | Okta                               | Clerk                                                                                                     |
| --------------------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Does the ID token carry `groups`? | Yes, when you set the groups claim | No. Clerk lists no `groups` claim and no `groups` scope.                                                  |
| Where do roles come from?         | A groups claim                     | A list inside the person's public metadata, read as the path `public_metadata.groups`                     |
| Account feed (SCIM)               | Okta pushes people and groups      | None. Accounts are created at first sign-in (`jitProvision: true`).                                       |
| Default scopes                    | `openid email profile groups` work | The default asks for `groups`, which Clerk does not list. Set `scopes` yourself, as in the example below. |

A person with no role cannot sign in. Read [Accounts from the identity provider](provisioning.md).

## Before you start

You need:

* A Clerk account and an application. A development application is enough to try this.
* The platform's public web address, for example `https://qc.example.gov`.
* The role IDs. They are the keys of `roles` in `settings/policy/base.json`.

## Set up sign-in

{% stepper %}
{% step %}
**Create the OAuth application in Clerk.**

1. In the Clerk Dashboard, open OAuth applications, then Add application, then Create OAuth application.
2. Give it a name, for example `QC Platform sign-in`.
3. Choose the scopes `openid`, `email`, `profile` and `public_metadata`. Do not choose `private_metadata`.
4. Select Add. Copy the Client Secret now. Clerk does not store it and cannot show it again.
5. Open the application's settings. Copy the Client ID.
6. Under Redirect URIs, add `https://<host>/api/auth/oidc/clerk/callback`. The platform sends the Proof Key for Code Exchange (PKCE) challenge itself.
{% endstep %}

{% step %}
**Put each person's role groups in their public metadata.**

1. In the Clerk Dashboard, open Users, then the person, then Metadata.
2. In Public, enter a list of group names under `groups`, for example `{ "groups": ["qcp-qc_reviewer"] }`.
3. Use the names you map in the next step.

Only public metadata is read. A person can change their own `unsafe_metadata` from a web page, so the platform never reads it. Clerk's `public_metadata` scope also returns `unsafe_metadata`, so keep roles out of it.
{% endstep %}

{% step %}
**Allow the platform to call Clerk.**

Add the host of the Clerk instance to `outboundHosts` in `deployment.json`. For a development application it looks like `YOUR-INSTANCE.clerk.accounts.dev`. A production application uses its own domain. The platform refuses to start if the provider's host is missing.
{% endstep %}

{% step %}
**Add the provider and the role map.**

Add this to `deployment.json`. Replace each placeholder.

```json
{
  "outboundHosts": ["YOUR-INSTANCE.clerk.accounts.dev"],
  "auth": {
    "localSignIn": "break_glass_only",
    "oidc": {
      "providers": [
        {
          "id": "clerk",
          "label": "Sign in with Clerk",
          "issuer": "https://YOUR-INSTANCE.clerk.accounts.dev",
          "clientId": "YOUR_CLIENT_ID",
          "clientSecretEnv": "CLERK_CLIENT_SECRET",
          "scopes": "openid email profile public_metadata",
          "jitProvision": true,
          "trustIdpMfa": false
        }
      ]
    },
    "idpRoleMapping": {
      "claim": "public_metadata.groups",
      "map": {
        "qcp-qc_reviewer": ["qc_reviewer"],
        "qcp-qc_supervisor": ["qc_supervisor"]
      }
    }
  }
}
```

* `issuer` is the Clerk Frontend API URL. It must match the `iss` claim exactly. A production deployment requires https.
* The client secret goes in the environment variable `CLERK_CLIENT_SECRET`. Never put it in the file.
* `claim` is a path of keys joined by dots. A claim whose name exists as a key is read as written, so a claim called `https://example.gov/groups` still works.
* Keep `trustIdpMfa` at `false` until you have checked how Clerk reports multi-factor sign-in. Clerk's ID token claims list no `amr` value.
{% endstep %}

{% step %}
**Check the sign-in.**

1. Start the platform with `QCP_STATE=<name>` and `CLERK_CLIENT_SECRET` set.
2. On the sign-in screen, choose the Clerk button and sign in as a person who has `groups` in public metadata.
3. Finish the platform's own second sign-in step.
4. Open the audit log and confirm an `auth.federated` entry with a success outcome.
5. Sign in as a person with no `groups`. Confirm the platform refuses with `no_role`.
{% endstep %}
{% endstepper %}

## When a person leaves

The platform checks with Clerk at least every `auth.session.idpRecheckMinutes`. The check is a new authorization request. If Clerk refuses, the session ends. Read [Authentication design](auth_design.md).

Clerk is not set up here to send a sign-out message to the platform, and no one has checked whether it can. Until someone does, an administrator turns the account off in the platform, and the hourly check covers the rest.

## Sources

* Clerk Docs, "Use Clerk as an OAuth identity provider (Sign in with your app)", read October 25, 2026.
* Clerk Docs, "How Clerk implements OAuth" (scopes), read October 25, 2026.
* Clerk Docs, "User metadata" (public, private and unsafe metadata), read October 25, 2026.
* Clerk Docs, "Use OAuth for scoped access" (create an OAuth application), read October 25, 2026.
* Clerk, "Can Clerk handle enterprise requirements?" (FedRAMP, data location), read October 25, 2026.
* The discovery document of a Clerk development application (`/.well-known/openid-configuration`), read October 25, 2026. It lists the scopes `openid`, `email`, `profile`, `public_metadata`, `private_metadata` and `offline_access`, the S256 PKCE method and RS256 signing, and no `groups` claim.
