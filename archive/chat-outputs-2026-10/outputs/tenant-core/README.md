# Tenant core: a secure multi-tenant foundation (PostgreSQL)

Seven SQL migrations and an attack-style test suite. It is the database layer for a benefits and tax platform where
each tenant (agency, jurisdiction, partner) is isolated by the database itself, not by application discipline.
It is not the application, and it contains no benefit rules.

Status: 23 of 23 tests pass on PostgreSQL 18.6 (the version of the Neon project) and on 16.2, both run locally. A mutation
check broke the migrations seven ways and the tests caught all seven. Not yet run on Neon itself, not run through a real
connection pooler, and not benchmarked.

## Run it
    pip install pgserver "psycopg[binary]"
    python tests/run_tests.py          # starts a throwaway PostgreSQL, applies migrations/, attacks it, writes test-report.md
    TENANT_CORE_SOCKET=/path/to/socket-dir python tests/run_tests.py   # same, against an existing server of any version

## How it works
| Layer | What it does |
| --- | --- |
| Separate database roles | `core_owner` owns objects, `core_ctx` alone can read secrets, `core_runtime` is the application, `core_issuer` is the authentication service, `core_auditor` verifies audit chains, `core_ops` provisions. None can bypass row-level security. |
| Signed request context | The application cannot choose its tenant or identity. The authentication service mints a short-lived signed assertion (`core.issue_assertion`); the application presents it to `core.begin_request`, which verifies it, loads the person's tenant and roles from the database, and installs a context signed with a secret the application cannot read. Editing the context or setting an old-style session variable yields no rows. The context lasts one transaction, so it is safe with connection pooling in transaction mode. |
| Forced row-level security | Every tenant table is enabled and forced (the owner is constrained too) with a policy that compares `tenant_id` to the verified context. No context, no rows. |
| Composite foreign keys | Every reference between tenant tables includes `tenant_id`, so a row can never point at another tenant's row. |
| Write only through audited functions | The application has read-only table access (none at all on sensitive tables). Each write function takes tenant and actor from the verified context, writes the audit event before returning, and returns a status code on policy denials so the denial itself is recorded. |
| Per-tenant tamper-evident audit | One keyed hash chain per tenant covering every field, append-only (privileges plus triggers), with a verifier, a head function for external anchoring, and a rule that details contain only allow-listed keys (no free-form personal data). |
| Purpose and consent | Reads of sensitive data name a purpose; some purposes (for example benefits referral from tax data) need a recorded, unrevoked consent. |
| Two-person controls | Key destruction needs a tenant admin plus a different tenant admin's own signed assertion, and is blocked by legal holds; a hold can be released only by a second person; nobody can grant themselves a role; the person who created a case cannot decide it. |
| Idempotent submissions | A repeated submission with the same key and payload returns the same case; the same key with a different payload is rejected; keys are scoped to the tenant. |

## Matrix coverage (tenant-compliance-matrix.xlsx)
Implemented in this foundation and tested: IA-06 (verified context), DI-01, DI-02, DI-03 (transaction-local context),
AZ-01, AZ-02, AZ-04 (operators provision but cannot read tenant data), AU-01 for sensitive reads and mutations made through
the functions, AU-02, AU-03, AU-04, AU-07, AS-04, DT-01, PV-03 (holds), TM-01 (tenant and delegated partner model).
Partly implemented: IA-04, IA-05 (assertion expiry; no identity-provider federation), AZ-03 (controlled acting-for;
no break-glass), CK-03 (key records and destruction; no key service), CK-05 (ciphertext-only columns),
TX-01 (consent gate; no consent text management), TX-06 (delegation), TM-02, TM-03, TM-05.
Not implemented: everything application-level (portal, rules, notices, document handling, AI), identity federation and
multi-factor authentication, the key service and field encryption, network and hosting controls, accessibility,
retention jobs, tenant offboarding, anchoring audit heads outside the database, FTI-specific enclave (DI-04, NP-06, TX-05).

## Known limits and residual risks
1. The authentication service and the key service are trusted components. A compromised authentication service can mint
   assertions; a compromised database owner or superuser defeats every control here (they can read the secrets).
2. Assertions can be replayed until they expire (at most 15 minutes). Keep lifetimes short.
3. Secrets are generated and stored inside the database. For stronger separation, hold the signing keys in an external key
   service and pass them in per session.
4. Direct reads of `core.cases` rows by staff are not audited per row. The table must hold no sensitive fields; anything
   sensitive goes through `core.write_pii` and `core.read_pii`.
5. Audit writes for one tenant serialize on that tenant's head row. Measure throughput before relying on it.
6. The keyed hash is implemented in PL/pgSQL so it runs anywhere; it is slower than the pgcrypto extension.
7. The tests show the controls work in this design on one server. They do not prove regulatory compliance.

## Putting it on Neon (not done yet)
- Create the six group roles and four login roles through the Neon console or API; the migrations assume a role that can
  create roles and change object owners, so confirm what Neon's administrative role allows before the first run.
- Run migrations over the direct (non-pooled) endpoint. At runtime the pooled endpoint is acceptable because the context is
  transaction-local, but call `begin_request` inside the same transaction as the work.
- Do not connect the application as the project owner role (it can bypass row-level security).
- Re-run the full suite against a Neon branch, including a concurrency test through the pooled endpoint (the suite already
  passes on PostgreSQL 18.6 locally).
