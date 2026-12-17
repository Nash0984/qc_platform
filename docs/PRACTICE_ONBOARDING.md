# Visitor registration and practice

Visitors use the existing QC Platform service, password sign-in and required
passkey enrollment. Email confirmation proves control of an address; it does not
authenticate a session or grant agency access.

## Deployment settings

- `auth.practiceRegistration` defaults to `false`. It is explicitly enabled only
  in the hosted-demonstration profile and requires its existing local training
  sign-in mode. Agency profiles remain closed.
- Configure either `RESEND_API_KEY` (HTTPS port 443, recommended on hosts such
  as Railway Hobby that block outbound SMTP) or `SMTP_URL`, an authorized
  `brand.emailSender` address, and the mail host (`api.resend.com:443` or the
  SMTP host) in `outboundHosts`. Delivery requires trusted TLS; there is no
  console-email fallback, certificate bypass or signup bypass.
- `BASE_URL` is operator-owned. Production requires HTTPS. Email links use its
  origin, not the incoming request's Host header.
- Without delivery configuration, signup explains that email is unavailable and
  creates no account. Adding credentials, authorizing the sender, and publishing
  to Render are separate operator actions; this change does not perform them.
- Run the normal database migration command before deploying the new application.
  The additive migration creates only new practice/challenge tables.

The mail transport must be tested against the approved provider before public
activation. The automated browser tests use an explicit, isolated mailbox, not
an external mail account or a replacement authentication response.

## Content and boundaries

The owner approved the three reviewed scenarios on December 4, 2026:
initial-month budgeting, a wage-evidence discrepancy, and missing residency
evidence. The explicit versioned content lives in
`server/practice/case_content.ts`, with source-fixture provenance. Nothing loads
cases at startup. **Start practice** copies these examples once for that visitor.
Restarting the tour does not reset their work.

Every practice query includes agency and visitor ownership. Practice tables have
agency-level database policies; a permanent visitor identity marker also limits
all permissions and blocks agency API routes. Even an incorrectly assigned
software-owner role cannot remove that boundary. Agency users cannot open the
visitor workspace.

The calculation uses the existing budget evaluator and Z3 agreement checks with
installed policy records and citations, not a stored expected answer. Missing
rules or evidence produce an error, never a guessed result. Wage evidence is
not converted into monthly income without a confirmed budgeting basis.
Practice handoffs do not issue benefits, approve agency work, send notices,
create federal filings or train agency models.

Only an email address, password hash, passkey registration and the visitor's
practice work are collected. The UI tells visitors not to enter real household
information. Tokens are hashed, expire after 30 minutes and are consumed once
inside the account-creation transaction. Signup sends the same response and
email path whether an account exists; existing accounts are never overwritten.
Passwords follow the deployment's existing policy. Mail failures and successful
actions are audited without recording email addresses, codes or review text.

## Verification

```sh
npm run typecheck
npm run build
bash scripts/browser_tests.sh test/practice_registration_ui.browser.ts
env -u DATABASE_URL -u DATABASE_URL_DIRECT \
  -u TEST_DATABASE_URL -u TEST_DATABASE_URL_DIRECT \
  node --import tsx --test test/practice_registration.test.ts
```

The browser test signs up two visitors, confirms ownership through the isolated
mailbox, signs in with passwords, enrolls real WebAuthn test credentials, saves
and reopens work, completes the tour, and checks phone/tablet/desktop widths.
It verifies denial of cross-visitor and agency access. The API tests additionally
cover expiry, replay, cooldown, existing-account preservation, CSRF, stale
updates, incomplete reviews and a mistaken software-owner grant.
