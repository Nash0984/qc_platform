---
description: >-
  How to connect Okta for staff sign-in over OpenID Connect and for account
  feeds over SCIM, with the platform settings to change.
---

# Signing in through Okta

Okta works with the platform through standard protocols. The platform has no Okta-specific code. Sign-in uses OpenID Connect (OIDC) in `server/auth/federation.ts`. Account feeds use the System for Cross-domain Identity Management (SCIM) server in `server/auth/scim.ts`.

{% hint style="warning" %}
This page waits for the owner's decision. The old title carried a ticket ID (DE-7.1), which this rewrite removed. The title may need to change with the same edit to `SUMMARY.md`.
{% endhint %}

{% hint style="warning" %}
Not built: a check against a live Okta organization. The steps below follow the Okta documents listed at the end, read on October 23, 2026.
{% endhint %}

## Plan for two Okta apps

Okta does not support SCIM provisioning on a custom OIDC app integration (Okta Support, "Configure SCIM for a Custom Okta OIDC App Integration", July 3, 2026). You create two app integrations in Okta:

| App                  | Type                       | Job                                      | Platform setting      |
| -------------------- | -------------------------- | ---------------------------------------- | --------------------- |
| QC Platform sign-in  | OIDC, Web Application      | Signs staff in and sends their groups    | `auth.oidc.providers` |
| QC Platform accounts | SAML 2.0 or SWA, with SCIM | Pushes people and groups to the platform | `auth.scim`           |

If you only need sign-in and create accounts at first sign-in, build the first app and skip the second. Read [Accounts from the identity provider](provisioning.md) to choose.

## Before you start

You need:

* An Okta administrator account and an Okta organization.
* The platform's public web address, for example `https://qc.example.gov`.
* One Okta group for each platform role. The development setup names them `qcp-<role id>`, for example `qcp-qc_reviewer`. You can use other names, and map them in `idpRoleMapping`.
* The role IDs. They are the keys of `roles` in `settings/policy/base.json`.

## Set up sign-in

{% stepper %}
{% step %}
**Create the OIDC app in Okta.**

1. In the Admin Console, open Applications, then Applications, and select Create App Integration.
2. Choose OIDC - OpenID Connect, then Web Application, and select Next.
3. Set the grant type to Authorization Code only.
4. Set the Sign-in redirect URI to `https://<host>/api/auth/oidc/okta/callback`. The platform sends the Proof Key for Code Exchange (PKCE) challenge itself.
5. Assign the role groups to the app.
6. Copy the Client ID and Client Secret.
{% endstep %}

{% step %}
**Send groups in the ID token.**

1. Open the app, then the Sign On tab, then the OpenID Connect ID Token section.
2. Set the Groups claim name to `groups`.
3. Set a filter so only the role groups go out, for example "Starts with" `qcp-`.

The platform asks for the `groups` scope when `scopes` is not set. Okta needs that scope for this claim.
{% endstep %}

{% step %}
**Send the staff ID (optional).**

Eligibility staff roles need a staff ID. Add a claim named `staff_id` from the user profile attribute that holds it. The setting `auth.idpStaffRefClaim` names the claim. Its default is `staff_id`. Until the ID arrives, the platform withholds roles that need a staff ID.
{% endstep %}

{% step %}
**Allow the platform to call Okta.**

Add the Okta host to `outboundHosts` in `deployment.json`. The platform refuses to start if the provider's host is missing.
{% endstep %}

{% step %}
**Add the provider and the role map.**

Add this to `deployment.json`. Replace each placeholder.

```json
{
  "outboundHosts": ["YOUR-ORG.okta.com"],
  "auth": {
    "localSignIn": "break_glass_only",
    "oidc": {
      "providers": [
        {
          "id": "okta",
          "label": "Sign in with SSO",
          "issuer": "https://YOUR-ORG.okta.com",
          "clientId": "YOUR_CLIENT_ID",
          "clientSecretEnv": "OKTA_CLIENT_SECRET",
          "jitProvision": true,
          "trustIdpMfa": false
        }
      ]
    },
    "idpRoleMapping": {
      "claim": "groups",
      "map": {
        "qcp-qc_reviewer": ["qc_reviewer"],
        "qcp-qc_supervisor": ["qc_supervisor"]
      }
    }
  }
}
```

* `issuer` is the org authorization server, `https://YOUR-ORG.okta.com`. If you use a custom authorization server, the issuer is `https://YOUR-ORG.okta.com/oauth2/<id>`. It must match the `iss` claim exactly. A production deployment requires https.
* The client secret goes in the environment variable `OKTA_CLIENT_SECRET`. Never put it in the file.
* Set `jitProvision` to `false` if SCIM creates the accounts. See the next section.
{% endstep %}

{% step %}
**Check the sign-in.**

1. Start the platform with `QCP_STATE=<name>` and `OKTA_CLIENT_SECRET` set.
2. On the sign-in screen, choose the Okta button and sign in as a person in a mapped group.
3. Finish the platform's own second sign-in step.
4. Open the audit log and confirm an `auth.federated` entry with a success outcome.
{% endstep %}
{% endstepper %}

## Okta's multi-factor authentication

By default the platform still asks for its own second sign-in step. Set `trustIdpMfa: true` only when two things hold. First, the Okta app's authentication policy requires multi-factor authentication for every staff sign-in. Second, the policy uses only phishing-resistant methods. The platform then sends `acr_values=phr` and skips its own passkey only when the ID token says `acr` is `phr` or `phrh`. See [Authentication design](auth_design.md#the-providers-second-step).

## Set up account feeds with SCIM

Use this when you want Okta to create, change and turn off platform accounts. Read [Accounts from the identity provider](provisioning.md) first.

{% stepper %}
{% step %}
**Create the second Okta app.**

Create a SAML 2.0 or SWA app integration for the platform. Assign to it the same people and groups as the OIDC app.
{% endstep %}

{% step %}
**Turn on SCIM in that app.**

1. On the General tab, set Provisioning to SCIM.
2. Open the Provisioning tab, then Integration. Set the Base URL to `https://<host>/scim/v2`.
3. Set the authentication mode to HTTP Header, and paste the bearer token. The token needs at least 32 characters.
4. Select Test API Credentials, then Save.
{% endstep %}

{% step %}
**Choose what Okta pushes.**

1. Turn on Push New Users and Push Profile Updates. Leave "Set password" off. The platform ignores passwords.
2. Turn on Push Groups, and push the role groups.
3. Map `employeeNumber` from the enterprise extension if you use eligibility staff roles.

Group membership changes need three things. The person is in the group. The person is assigned to the SCIM app. The group is pushed (Okta developer guide, "Okta and SCIM Version 2.0", September 18, 2026).
{% endstep %}

{% step %}
**Set the platform side.**

1. Put the same token in the platform host's secret store, under the name in `auth.scim.tokenEnv`. The default name is `SCIM_TOKEN`.
2. In `deployment.json`, add `"scim": { "provider": "okta", "tokenEnv": "SCIM_TOKEN" }` inside the `auth` block.
3. On the Okta provider, set `"jitProvision": false`.
{% endstep %}

{% step %}
**Check the feed.**

1. Assign a test person in Okta.
2. In the audit log, confirm a `user.provision` entry.
3. Deactivate the person in Okta. Confirm a `user.disable` entry and that the session is gone.
{% endstep %}
{% endstepper %}

Okta looks for an existing person with `GET /Users?filter=userName eq "..."` before it creates one. A match is linked and keeps its ID. Okta never sends `DELETE` for a user. It sends `active` set to false, as a PATCH for Okta Integration Network apps and as a PUT for custom apps. The platform handles both.

{% hint style="info" %}
Open question for Graham: under SCIM the default `accountResolution` is `subject`. It works only if the `externalId` that the SCIM app sends equals the `sub` claim that the OIDC app sends. The two are separate Okta apps, and no one has checked this against a live Okta organization. If they differ, nobody signs in. The fallback is `accountResolution: "verified_email"`, which links by a verified email.
{% endhint %}

## There is no live Okta check

A person turned off in Okta loses platform access when SCIM sends `active` set to false. Without SCIM, the hourly provider check ends the session within `auth.session.idpRecheckMinutes`. Read [Authentication design](auth_design.md).

## Sources

* Okta Support, "Configure SCIM for a Custom Okta OIDC App Integration", July 3, 2026.
* Okta Help, "Add SCIM provisioning to app integrations", read October 23, 2026.
* Okta Help, "Create OpenID Connect app integrations", read October 23, 2026.
* Okta Developer, "Okta and SCIM Version 2.0", September 18, 2026.
