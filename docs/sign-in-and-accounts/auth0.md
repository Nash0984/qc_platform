---
description: >-
  How to connect Auth0 to the platform as an OpenID Connect sign-in provider,
  and which settings to change.
---

# Auth0 as an OIDC provider

Auth0 works with the platform through OpenID Connect (OIDC). The platform has no Auth0-specific code. Auth0 uses the same sign-in route as every other OIDC provider: `/api/auth/oidc/<id>/start`. The code is in `server/auth/federation.ts`.

{% hint style="warning" %}
Not built: a check against a live Auth0 account. The steps below follow the Auth0 documents listed at the end, read on October 23, 2026.
{% endhint %}

## Before you start

You need:

* An Auth0 account with an application you can create, and Auth0 roles that match the platform roles.
* The platform's public web address, for example `https://qc.example.gov`.
* The deployment folder for your jurisdiction: `settings/agencies/<name>/`.

This page covers sign-in only. It does not cover account feeds. For roles and accounts, read [Accounts from the identity provider](provisioning.md).

## Connect Auth0

{% stepper %}
{% step %}
**Create the application in Auth0.**

1. In the Auth0 Dashboard, open Applications, then Applications, and select Create Application.
2. Enter a name, choose Regular Web Applications, and select Create.
3. On the Settings tab, set Allowed Callback URLs to `https://<host>/api/auth/oidc/auth0/callback`.
4. Confirm that the grant types include Authorization Code. Leave the implicit grant off. The platform sends the Proof Key for Code Exchange (PKCE) challenge itself.
5. Copy the Domain, Client ID and Client Secret.
{% endstep %}

{% step %}
**Add an Action that puts roles in the ID token.**

Auth0 drops custom claims that are not namespaced. Create a Post Login Action with this code, and add it to the Login flow:

```js
exports.onExecutePostLogin = async (event, api) => {
  const namespace = 'https://qc.example.gov';
  if (event.authorization) {
    api.idToken.setCustomClaim(`${namespace}/roles`, event.authorization.roles);
  }
};
```

Use a web address you control as the namespace. Auth0 does not allow its own domains. Auth0 roles must be assigned to each person.

If you use eligibility staff roles, add a second claim in the same Action with the person's staff ID, for example `${namespace}/staff_id`. Staff roles wait until the ID arrives.
{% endstep %}

{% step %}
**Allow the platform to call Auth0.**

In `deployment.json`, add the Auth0 domain to `outboundHosts`. The platform refuses to start if the provider's host is missing from the list.
{% endstep %}

{% step %}
**Add the provider and the role map.**

Add this to `deployment.json`. Replace each placeholder.

```json
{
  "outboundHosts": ["YOUR-DOMAIN.us.auth0.com"],
  "auth": {
    "localSignIn": "break_glass_only",
    "oidc": {
      "providers": [
        {
          "id": "auth0",
          "label": "Sign in with SSO",
          "issuer": "https://YOUR-DOMAIN.us.auth0.com/",
          "clientId": "YOUR_CLIENT_ID",
          "clientSecretEnv": "AUTH0_CLIENT_SECRET",
          "scopes": "openid email profile",
          "trustIdpMfa": false,
          "jitProvision": true
        }
      ]
    },
    "idpRoleMapping": {
      "claim": "https://qc.example.gov/roles",
      "map": {
        "QC Supervisor": ["qc_supervisor"],
        "QC Reviewer": ["qc_reviewer"]
      }
    },
    "idpStaffRefClaim": "https://qc.example.gov/staff_id"
  }
}
```

Each key in `map` is an Auth0 role name. Each value lists platform role IDs. The role IDs are the keys of `roles` in `settings/policy/base.json`.
{% endstep %}

{% step %}
**Set the secret and start the server.**

Set the environment variable `AUTH0_CLIENT_SECRET` on the host. Never put the secret in the file. Start the platform with `QCP_STATE=<name>`.
{% endstep %}

{% step %}
**Check the sign-in.**

1. Open `https://<host>/api/auth/oidc/auth0/start`.
2. Sign in as a person who holds a mapped Auth0 role.
3. Finish the platform's own second sign-in step.
4. Open the audit log and confirm an `auth.federated` entry with a success outcome.
{% endstep %}
{% endstepper %}

## Settings that need care

* `issuer` must end with `/`. It must match the `iss` claim in the ID token exactly. A production deployment requires https.
* Leave `groups` out of `scopes`. Auth0 does not define that scope. The platform asks for `openid email profile groups` only when `scopes` is missing.
* `clientSecretEnv` names the environment variable. The secret itself stays out of the file.
* `trustIdpMfa: true` sends `acr_values=phr` and skips the platform's passkey only when the ID token says `acr` is `phr` or `phrh`. An `amr` with `mfa` alone counts only for roles in `auth.mfa.appCodeRoles`. Leave it `false` until you confirm that Auth0 enforces multi-factor authentication for every staff sign-in. Auth0 puts `amr` in the token only after a person passes an MFA challenge in the hosted login. It leaves `amr` out when an app uses silent authentication or refresh tokens.

## How an account is created or found

The default `accountResolution` is `subject`. Under it, an account can sign in only if it is already bound to Auth0's issuer and subject. Email does not match accounts.

| Choice                                                          | What happens                                                                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `jitProvision: true` with a role map                            | The platform creates the account at first sign-in when a mapped role arrives. Roles follow the claim at each sign-in. |
| `jitProvision: false` and `accountResolution: "verified_email"` | An existing account that is not yet linked is linked once, by an email that Auth0 marks verified.                     |
| `jitProvision: false` and the default `accountResolution`       | Only accounts already bound to Auth0 can sign in. Use this only after an administrator binds them.                    |

A person with no mapped role cannot sign in.

## Sources

* Auth0, "Register Regular Web Applications", auth0.com/docs, read October 23, 2026.
* Auth0, "Create Custom Claims" and "Post Login" trigger, auth0.com/docs, read October 23, 2026.
* Auth0, "Configure Step-up Authentication for Web Apps" (the `amr` claim), auth0.com/docs, read October 23, 2026.
