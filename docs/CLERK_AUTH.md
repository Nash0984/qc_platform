<!-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC -->
<!-- SPDX-License-Identifier: LicenseRef-Proprietary -->

# Clerk sign-in and software-owner recovery

QC Platform uses Clerk as a first factor, not an authorization database.
`user_roles`, the reserved software owner, account status, agency binding,
phishing-resistant passkeys and decision step-up remain application-owned.
Clerk groups, public/private metadata and matching email addresses grant nothing.
Public signup creates only a Clerk identity; an unlinked identity cannot read QC data.
Legacy verified-email federation and SCIM user-name matching also cannot take
over the software-owner recovery account.

## Explicit linking

1. Sign in with existing QC Platform credentials and finish password change and
   application MFA if required.
2. In **My account**, choose **Sign in to Clerk**. Use the intended Clerk identity
   and return to **My account**.
3. Check the two account identifiers and select **Link this Clerk identity**.
   This requires CSRF, a full native session and fresh application MFA. A stale
   session prompts for the current second factor.
4. Sign out. Sign in through Clerk and finish the existing platform second
   factor. Verify the expected roles and owner screens.

The link is unique and idempotent. Another account cannot take an existing
identity, and a different identity cannot silently replace a link. Linking does
not erase the password, native MFA, roles, or existing records. A notice and audit
entry record the link. Trusted recovery must investigate the existing link; do
not edit it using email-based automatic matching.

Clerk-bound QC sessions require the same verified Clerk issuer, subject and
session on each API request. Lost, expired or changed Clerk cookies revoke that QC
session. Event streams cannot outlive the last verified Clerk token's expiration.
Normal logout revokes the QC session, then signs out through the Clerk browser SDK.
Native owner recovery remains available if Clerk is down.

## Independent production/client bootstrap

Do not copy development identities, sessions, credentials, link rows or databases
to production or another client. Each environment has its own Clerk store and
QC database. This task does not publish or mutate production.

For each intended client, a trusted operator must:

1. Configure its agency and database using the existing deployment procedure.
   Run `npm run db:migrate` with the migration login before starting production;
   production startup only checks migrations. Keep the production database and
   Clerk keys out of the workspace.
2. Enable `QCP_SOFTWARE_OWNER_LOCAL=1`. Set
   `QCP_SOFTWARE_OWNER_SOLO=1` only if solo approval is authorized for this client.
3. Resolve and verify the intended existing local account or create the first
   account with a separately supplied secure `QCP_OWNER_INITIAL_PASSWORD`.
   Never use a shared/default password.
4. Run against that environment:

   ```sh
   npm run owner:claim -- --email owner@example.org --name "Software Owner" \
     --confirm-software-ownership --agency CLIENT_AGENCY --environment production
   ```

   Omit `--name` for an existing account. This trusted-operator action is not an
   email-based public privilege grant. Existing owners block another claim;
   an intentional transfer requires `--transfer-from` and revokes both users'
   sessions while preserving credentials.

5. Complete native first-password change and passkey enrollment, then follow
   explicit linking above **in that environment's Clerk instance**.
6. Confirm owner-only screens, a fresh-MFA decision, logout and native recovery.
   Do not turn off native recovery until safe linking is verified.

The production Clerk proxy runs before parsing at `/api/__clerk`, uses a fixed
Clerk upstream and the configured canonical deployment origin, and buffers
responses without a content length for compatibility with the deployment edge.
Frontend publishable-key host resolution and the automatically supplied proxy
URL support managed custom domains. No production key or proxy variable should
be copied manually into development.

## Dependency licenses

Registry metadata was checked before installation: `@clerk/backend`,
`@clerk/shared`, `@clerk/react`, `@clerk/themes`, `http-proxy-middleware`,
and `@fastify/middie` are MIT; `wouter` is Unlicense.
These permit use within this proprietary application. Dependencies remain
subject to their distributed license notices; Clerk service terms are separate.

## Verification

`test/clerk_auth.test.ts` uses throwaway signing keys and isolated synthetic
databases for signature/issuer/party validation, explicit links, CSRF,
application MFA, owner decisions, provider-group updates, recovery and
cross-agency refusal. The existing authentication, session, SCIM and agency
regressions remain applicable.

`npm run test:clerk-ui` is an **opt-in development-only** integration journey.
It refuses live Clerk keys and external databases, creates one temporary
synthetic Clerk user and deletes that user when finished. SDK test tickets
exercise Clerk's browser session; the application MFA step still uses a
software passkey through the ordinary API. It verifies linking, complete
logout, the transition to platform MFA, page reload and an owner-only screen.
Do not run it against production. The broader owner browser test checks all
advertised screens and desktop/phone layouts.
