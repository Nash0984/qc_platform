# Auth0 as an OIDC provider

Auth0 plugs into the existing `/api/auth/oidc/:id/*` route. Local password, TOTP, passkeys and step-up stay as they are.

## 1. In Auth0 (not done yet: needs your tenant)

1. Create a **Regular Web Application**. Allowed Callback URL: `https://<host>/api/auth/oidc/auth0/callback`. Allowed Logout URL: `https://<host>/`.
2. Enable the authorization code grant; leave implicit off. PKCE is sent by the server.
3. Add a post-login **Action** that copies roles into a namespaced claim, since Auth0 drops un-namespaced custom claims:
   `api.idToken.setCustomClaim('https://qcplatform.example/roles', event.authorization?.roles ?? []);`
4. Turn on MFA for the tenant if you want Auth0 to assert it (see `trustIdpMfa` below). Auth0 then returns `amr: ["mfa"]`.

## 2. In the agency config (`auth.oidc.providers` and `auth.idpRoleMapping`)

```json
"oidc": { "providers": [{
  "id": "auth0", "label": "Sign in with SSO",
  "issuer": "https://YOUR-TENANT.us.auth0.com/",
  "clientId": "YOUR_CLIENT_ID", "clientSecretEnv": "AUTH0_CLIENT_SECRET",
  "scopes": "openid email profile",
  "trustIdpMfa": false, "jitProvision": false
}]},
"idpRoleMapping": { "claim": "https://qcplatform.example/roles",
  "map": { "QC Supervisor": ["supervisor"], "QC Reviewer": ["reviewer"] } }
```

- The issuer must end with `/` and match the `iss` claim exactly.
- Keep `scopes` without `groups`: Auth0 does not define that scope.
- Secret goes in the `AUTH0_CLIENT_SECRET` environment variable, never in the file.
- `jitProvision: false` means only existing accounts (matched by verified email) can sign in. Turn it on only with a role map.
- `trustIdpMfa: true` skips the local TOTP step when Auth0 asserts MFA. Leave false until you have confirmed the tenant enforces it.

## 3. Check

Start the server with the secret set, open `/api/auth/oidc/auth0/start`, complete login, and confirm an `auth.federated` entry in the audit log.
