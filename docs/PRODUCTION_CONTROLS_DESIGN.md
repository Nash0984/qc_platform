---
description: "How qc_platform meets its Phase 4 production controls: role grants, logging, SIEM delivery, outbound checks, rate limits, agency sign-in, encryption, code scanning and component lists, in the order they get built."
---

# Designing the qc_platform production controls (Phase 4)

Written November 7, 2026 with `engineering:system-design`, from main at 5e1eb87. Scope is Phase 4 in `analysis/qc_platform/MODERNIZATION_BRIEF.md`, with the November 6, 2026 additions. This is a design for review. No new file, table, setting or permission name below is approved yet; each one marked "name needed" goes to the owner, one at a time, before its unit starts.

## 1. Defining the requirements

### Listing what each control must do

| #   | Control                                         | Today (code)                                                                                                                                                                                                    | Required                                                                           |
| --- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| C1  | Role grants at user creation (SEC-101(c), High) | Built in de2b796: a privileged role given by hand waits in `role_grant_requests`; since branch `role-grant-separation` the security manager decides at gate HG-14, with a role-set check and the re-enable rule | A grant of a case-power or approval role needs a second approver and fresh step-up |
| C2  | Server logging                                  | `server/app.ts:168` `logger: false`; job failures go to a logger that does nothing                                                                                                                              | Structured logs to stdout, with redaction, for every job failure and 500 error     |
| C3  | Security events to the agency SIEM (S5)         | `server/audit/siem.ts`: in-memory buffer, 10,000 cap drops the oldest, no timeout, no final flush                                                                                                               | No event lost across an outage or restart; failures visible                        |
| C4  | Outbound calls                                  | `server/outbound.ts:79` checks only the first URL; redirects are followed                                                                                                                                       | Every hop checked against `outboundHosts`, or redirects refused                    |
| C5  | Rate limits (SEC-006)                           | `server/app.ts:215` `global: false`, 6 routes limited                                                                                                                                                           | A global limit per signed-in person, with an IP fallback for sign-in routes        |
| C6  | Agency SSO first, passkeys as fallback (S6)     | OIDC and SAML exist; `acr` "phr"/"phrh" rule at `server/config.ts:220`                                                                                                                                          | SSO is the default sign-in per agency; local passwords off in production           |
| C7  | Envelope encryption with the agency KMS (S8)    | `server/auth/crypto.ts`: one `QCP_DATA_KEY` seals every secret                                                                                                                                                  | A data key per record, wrapped by the agency's KMS key; rotation without downtime  |
| C8  | Encrypted database connections                  | `server/db/client.ts:175` has no `ssl`                                                                                                                                                                          | TLS with certificate checks to Postgres                                            |
| C9  | Code scanning and SBOM (S10)                    | Codacy only; SBOMs lack supplier and hashes                                                                                                                                                                     | SAST in `verify.yml`; CycloneDX SBOM with supplier and hashes for each release     |
| C10 | Smaller items                                   | Webhook replay (SEC-007), API keys with no expiry (SEC-010), CSP `unsafe-inline` (SEC-009), N-2 to N-5                                                                                                          | Each fixed with a test                                                             |

### Setting the quality targets

- **Compliance:** NIST SP 800-53 Rev. 5 Moderate (`settings/compliance/nist-800-53-moderate.json`); NIST SP 800-63B-4 for sign-in; IRS Pub 1075 where federal tax data is present; FedRAMP Moderate host run by the agency.
- **Fail closed:** the production start-up checks refuse to start when any control is missing or misconfigured (the brief's Phase 4 exit).
- **Load (assumption, not measured):** one agency per deployment. SNAP QC samples at most 2,400 cases a year per State (7 CFR 275.11). Assume 50 to 300 staff and under 200,000 audit events a day. No telemetry exists to confirm this.
- **Availability (assumption):** business hours. No federal deadline breaks on a short outage, but no audit event may be lost.

### Working within the constraints

- One owner, no other engineers; agentic delivery in small PRs, each green on `npm run verify` (`CLAUDE.md`, "Git").
- Fastify 5.12.7, PGlite 0.5.14 in tests, `pg` 8.23.1 on Postgres per agency, Node 26.13.0.
- Every per-agency behavior is a setting in `server/config.ts` with a default that meets the rules (CLAUDE.md).
- Use maintained libraries before custom code (CLAUDE.md): pino (bundled with Fastify), `@fastify/rate-limit`, the cloud KMS SDKs, CodeQL or Semgrep, `npm sbom` and `pnpm sbom`.

## 2. Laying out the components

```
 staff browser
      │ HTTPS
      ▼
 ┌───────────────────────── qc_platform server (one agency) ─────────────────────────┐
 │ gate.ts: CSP ─ rate limit (C5) ─ sign-in: agency SSO first (C6) ─ CSRF ─ roles    │
 │      │                                                                            │
 │      ▼                                                                            │
 │ route modules ──► services ──► audit.append() ──► audit_log (hash chain)          │
 │      │                │                               │                           │
 │      │                │ secrets ──► envelope (C7) ◄───┼── agency KMS (wrap/unwrap)│
 │      │                │                               ▼                           │
 │      │                └─► outbound.ts (C4) ──► allowed hosts only, every hop      │
 │      ▼                                        SIEM outbox reader (C3) ──► SIEM    │
 │ pino logger (C2) ──► stdout ──► agency log shipper                                │
 │ background jobs ──► failures logged and counted                                   │
 └────────────────────────────────────┬──────────────────────────────────────────────┘
                                      │ TLS, verify-full (C8)
                                      ▼
                              Postgres (agency)
 CI: verify.yml ──► checks, tests, coverage, SAST and SBOM (C9)
```

Data flow for a security event: a service calls `audit.append()` inside its transaction, and the row lands in `audit_log`. A reader process sends rows from a stored cursor to the SIEM. It moves the cursor only after the SIEM accepts. So the SIEM sees every event at least once, even across a restart.

## 3. Designing each control

### C1: Requiring a second approver for role grants

- Route the grant through the existing `access:propose/approve/concur` workflow. A new account with a case-power or approval role starts with no roles and one pending proposal.
- Rule: the approver is not the creator, and both pass a fresh step-up (`canDecide`). The `roleExclusions` check runs against the creator's own roles too.
- Test: an admin creates an admin account for themselves and the grant stays pending. A second admin approves, and the grant applies with 2 audit rows.

### C2: Turning on server logging

- Pass Fastify a pino `loggerInstance` built from config: level, and redaction paths for `req.headers.cookie`, `authorization`, `x-csrf-token` and any `password` field.
- The error handler at `server/routes/gate.ts:83,135` logs through `req.log` with the error code, route and request id, never the full Postgres error object (CWE-532).
- `server/background.ts` `safe()` logs and counts each failure, and the count shows on the ops health page.
- Setting, name needed: log level, default `info`.

### C3: Sending every security event to the SIEM

- Keep `audit_log` as the queue and read it from a cursor. A second in-memory copy is what loses events today.
- Store the cursor (last sent audit id) in one small table. Name needed.
- Each batch: at most 500 rows (setting), `AbortSignal.timeout` 10 s (setting), one flush at a time (a lease, the pattern already used in `server/domain/account_watch.ts`), and the audit id as the event id so the SIEM can drop repeats.
- On failure: back off and retry (1 s, 2 s, 4 s, up to 5 min), log each failure, and raise an ops alert after 15 minutes behind (setting).
- On stop: one final flush with a time limit.
- Trade-off: at-least-once delivery means the SIEM can see a repeat after a crash between "SIEM accepted" and "cursor saved". The event id makes repeats safe. Exactly-once would need a SIEM-side transaction, which no common SIEM offers.

### C4: Checking every outbound redirect

- Set `redirect: 'manual'` in `guardFetch`. Follow at most 3 redirects, each one checked with `checkOutbound`. On a cross-host redirect, drop `x-api-key` and the IEE headers.
- Test: an allowed host redirects to a host off the list, and the call is refused.

### C5: Limiting request rates

- Turn `@fastify/rate-limit` on globally. Key on the signed-in person's id, or the IP before sign-in. Sign-in, MFA and password reset get tighter limits.
- Settings, names needed: requests per minute per person, and per IP before sign-in. Defaults come from NIST SP 800-63B-4 sec. 3.2.2 (limit failed attempts).
- With more than one server, the limit store moves to Postgres or the agency's Redis. One server needs no store.

### C6: Signing in through the agency SSO first

- A production setting chooses the sign-in methods. The default is agency SSO with `acr` "phr" or "phrh" required. Passkeys stay as the fallback, and local passwords are off.
- The start-up check refuses production when no SSO provider is set and local passwords are on.

### C7: Encrypting secrets with the agency KMS

- Each sealed value gets its own AES-256-GCM data key (DEK). The agency KMS key (KEK) wraps the DEK, and the stored value is {wrapped DEK, key version, nonce, ciphertext}.
- An adapter interface `wrap/unwrap` with one module per KMS (AWS KMS, Azure Key Vault, Google Cloud KMS) wraps each provider's own SDK. `QCP_DATA_KEY` stays as the development adapter only.
- Unwrapped DEKs are cached in memory for at most 5 minutes (setting), so a page load does not call the KMS once per field.
- Rotation: a new KEK version wraps new DEKs, and a background job re-wraps old DEKs. No data is re-encrypted. This follows the pattern in the brief: IRS Direct File envelope encryption and Pub 1075.

### C8: Encrypting database connections

- A `pg` pool setting, `ssl` with `rejectUnauthorized: true` and the agency CA. The production start-up check refuses a non-TLS URL.

### C9: Scanning code and listing components

- CodeQL (GitHub, free on public repos, paid on private ones) or Semgrep (rules license to confirm). The choice between them is an open question in the brief, and the owner decides it.
- SBOM: `npm sbom --sbom-format cyclonedx` and `pnpm sbom`, then a step that adds supplier and hashes (CISA 2026 Minimum Elements), attached to each release.

## 4. Handling load and failures

- **One server per agency** is enough at the assumed load. The work that breaks with a second server is already leased (`account_watch`) or would be (SIEM reader, rate-limit store).
- **Failure modes:**
  - SIEM down: events wait in `audit_log` and an alert fires after 15 minutes.
  - KMS down: sign-in still works; reading a sealed secret fails closed with a plain message.
  - Postgres down: the server answers 503.
- **Monitoring:**
  - The ops page shows job failure counts, SIEM delay and the last KMS error.
  - The agency's log shipper reads stdout. qc_platform runs no monitoring stack of its own.

## 5. Weighing the trade-offs

| Decision         | Chosen                      | Rejected                                  | Why                                                                  |
| ---------------- | --------------------------- | ----------------------------------------- | -------------------------------------------------------------------- |
| SIEM queue       | `audit_log` plus a cursor   | Larger in-memory buffer; a message broker | No second copy to lose; no new service for an agency to run          |
| Delivery         | At least once with event id | Exactly once                              | No SIEM supports it; the id makes repeats harmless                   |
| KMS              | Adapter per cloud KMS       | One vendor; HashiCorp Vault only          | Agencies run on different FedRAMP clouds                             |
| DEK cache        | 5 minutes in memory         | No cache; long cache                      | KMS cost and delay against exposure of plain keys                    |
| Rate-limit store | In memory with one server   | Redis from day one                        | One server is the assumed size; switch when a second server is added |
| Logging          | pino to stdout              | Logging library with its own shipping     | 12-factor; the agency already ships logs                             |

## 6. Building the units in order

Each unit is one PR, green on `npm run verify` before it merges (`CLAUDE.md`, "Git").

1. C1 role grants (High).
2. C2 logging (every later unit needs its failures visible).
3. C3 SIEM cursor.
4. C4 redirects and C10 small items.
5. C5 rate limits.
6. C8 database TLS.
7. C7 envelope encryption.
8. C6 SSO first.
9. C9 SAST and SBOM, after the owner's CodeQL or Semgrep choice.

## 7. Getting names approved

The owner approves each name, one at a time, before its unit starts.

- C2: the log level setting.
- C3: the cursor table, and the settings for batch size, timeout and alert delay.
- C5: the 2 rate-limit settings.
- C7: the KMS settings block, the adapter module names and the DEK cache setting.
- C8: the database TLS setting.
- C6: the sign-in methods setting.
- C9: the SBOM step name.

## 8. Revisiting the design as the system grows

- More than one server per agency: rate-limit store, SIEM reader lease, DEK cache per server.
- Real telemetry from a first agency: replace the load assumptions in section 1 and set alert levels from measured values.
- A multi-agency hosted offering, if the owner chooses one: per-agency KMS keys, separate databases, and the SIEM reader per agency.
