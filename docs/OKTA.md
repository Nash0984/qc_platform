<!-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC -->
<!-- SPDX-License-Identifier: LicenseRef-Proprietary -->

# Signing in through Okta (DE-7.1)

Okta uses the same OIDC code as Keycloak (`server/auth/federation.ts`). Nothing is Okta-specific in the platform; the settings below are all configuration. Not yet checked against a live Okta tenant: that needs an Okta developer tenant (free at developer.okta.com/signup) or the State's own.

## 1. In Okta

1. Applications, Create App Integration, **OIDC - OpenID Connect**, **Web Application**.
2. Grant type: Authorization Code only. Sign-in redirect URI: `https://<host>/api/auth/oidc/okta/callback`. PKCE is sent by the platform.
3. Assignments: assign the State's groups for each role, named `qcp-<role id>` (for example `qcp-qc_reviewer`), or any names the State prefers, mapped in step 2 below.
4. Sign On tab, OpenID Connect ID Token, Groups claim: name `groups`, filter to the role groups (for example starts with `qcp-`, or `getFilteredGroups(...)` per Okta's guide). The platform requests the `groups` scope, which Okta needs for this claim.
5. For a staff id on eligibility staff: add a `staff_id` claim from the user profile attribute that holds it.
6. MFA: set the app's authentication policy to require a phishing-resistant factor (Okta FastPass or a FIDO2 key) if the State wants Okta's MFA to stand in for the platform's (`trustIdpMfa`).

## 2. In the State's `deployment.json`

```json
"auth": {
  "localSignIn": "break_glass_only",
  "oidc": { "providers": [{
    "id": "okta", "label": "Delaware sign-in",
    "issuer": "https://<state>.okta.com",
    "clientId": "<client id>", "clientSecretEnv": "OKTA_CLIENT_SECRET",
    "jitProvision": false, "trustIdpMfa": false
  }]},
  "idpRoleMapping": { "claim": "groups", "map": { "qcp-qc_reviewer": ["qc_reviewer"] } }
}
```

- `issuer` is the org authorization server (`https://<state>.okta.com`) unless the State uses a custom authorization server (`.../oauth2/<id>`). It must match the `iss` claim exactly and use https; a production deployment refuses anything else.
- The client secret goes in the environment (`OKTA_CLIENT_SECRET`), never in the file.
- `trustIdpMfa: true` only after confirming step 1.6; then the platform accepts Okta's `amr` claim containing `mfa`.

## 3. SCIM provisioning (DE-7.4)

Okta pushes people and groups to `https://<host>/scim/v2` (Okta SCIM 2.0 reference). Full detail: docs/PROVISIONING.md.

1. Provisioning tab, Configure API Integration, tick Enable API Integration. Base URL: `https://<host>/scim/v2`. Credentials: HTTP Header, with the bearer token; keep the same token in the platform host's secret store under the name in `auth.scim.tokenEnv`. Click Test API Credentials, then Save (Okta, "Configure your app integration").
2. Provisioning, To App, Edit: enable Create Users (leave "Set password when creating new users" off), Update User Attributes and Deactivate Users. When Okta assigns someone, it first looks the person up by userName; a match is linked and keeps its id (Okta SCIM 2.0 reference, "Determine if the user already exists").
3. Push Groups: push the role groups (for example the `qcp-` groups). Group names map to roles through `auth.idpRoleMapping.map`.
4. Map `employeeNumber` (enterprise extension) for eligibility staff; their roles wait until it arrives.
5. In the State's `deployment.json`: `"scim": { "provider": "okta", "tokenEnv": "SCIM_TOKEN" }`, and on the Okta provider set `"jitProvision": false` and `"accountResolution": "subject"` (docs/PROVISIONING.md).

Deactivating someone in Okta sends active=false (PATCH for Okta Integration Network apps, PUT for custom apps). The platform disables the account, ends every session and removes the sign-in link at once.

## 4. Check

1. Start the platform with `QCP_STATE=<state>` and `OKTA_CLIENT_SECRET` set.
2. Sign in from the sign-in screen as a user in a mapped group. Expect the platform's own second-factor step, then the home screen.
3. In the audit log: `auth.federated` success.
4. Deactivate the user in Okta. Expect `user.disable` from `scim` in the audit log and the session gone.
