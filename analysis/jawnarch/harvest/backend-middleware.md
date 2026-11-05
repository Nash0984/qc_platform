<!--
SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
SPDX-License-Identifier: LicenseRef-Proprietary
-->

# JAWN back end: servers, middleware chains and layers

Read 2026-11-05 from git only (git ls-tree, git show, git grep at each revision). No code was run. Paths are relative to each repository. Revisions: jawnarch main `b75fbe6cf`, jawnmono1 `aafd2a9a1`, qc_platform `f2b7260` (2026-11-04), ogqc1 `a34c03c`.

Companion files in this folder: `backend-route-files.csv` (2,285 route-file rows, one per file and version) and `backend-integrations.csv` (1,704 outside-system rows).

## 1. Servers and versions

Every JAWN server is Express 4. qc_platform is the only Fastify server. The IEE line (jawnmono1 `server/`, then `api/`, then jawnarch `api/`, `artifacts/api-server`, `artifacts/jawn-benefits-api`, `artifacts/jawn-iee`) is one code base renamed 5 times.

| Server, version                                 | Rev, date                                                                            | Framework                                                                                                                                                                                                                                        | Entry point                                                                                                                                          | App file                                              |
| ----------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| jawnmono1 `server/` first                       | dbcd2d243, 2026-01-21                                                                | Express ^4.21.2, drizzle-orm ^0.39.1, @neondatabase/serverless ^0.10.4, passport ^0.7, openid-client ^6.4.3 (`package.json:16-50`)                                                                                                               | `server/index.ts:61` listen                                                                                                                          | `server/index.ts` (64 lines)                          |
| jawnmono1 `server/`                             | d94b337c2, 2026-01-31                                                                | same                                                                                                                                                                                                                                             | `server/index.ts:158`                                                                                                                                | `server/index.ts` (167)                               |
| jawnmono1 `server/`                             | 7fb7bb22f^, 2026-05-28                                                               | Express 4                                                                                                                                                                                                                                        | `server/index.ts`                                                                                                                                    | `server/app.ts` (589)                                 |
| jawnmono1 `api/` main                           | aafd2a9a1, code to 2026-06-13                                                        | Express 4                                                                                                                                                                                                                                        | `api/index.ts`                                                                                                                                       | `api/app.ts` (700)                                    |
| jawnarch `server/`                              | 42c4db268, 2026-01-24                                                                | Express 4                                                                                                                                                                                                                                        | `server/index.ts:106`                                                                                                                                | `server/index.ts` (109)                               |
| jawnarch `api/`                                 | 54c90a102, 2026-08-16                                                                | Express 4                                                                                                                                                                                                                                        | `api/index.ts` (191)                                                                                                                                 | `api/app.ts` (826)                                    |
| jawnarch `artifacts/api-server`                 | ccb921a4e, 2026-09-03                                                                | Express 4                                                                                                                                                                                                                                        | `src/api/index.ts` (194)                                                                                                                             | `src/api/app.ts` (839)                                |
| jawnarch `artifacts/jawn-benefits-api`          | f48a8cb2d, 2026-09-15                                                                | Express 4                                                                                                                                                                                                                                        | `src/api/index.ts` (201)                                                                                                                             | `src/api/app.ts` (867)                                |
| jawnarch `artifacts/jawn-iee` main              | b75fbe6cf                                                                            | Express ^4.22.3, drizzle-orm ^0.45.2, pg ^8.20.0, helmet ^8.1.0, express-rate-limit ^8.1.0, express-session ^1.18.1, connect-pg-simple ^10, pino ^10.3.1, ioredis ^5.9.2, node-cron ^4.2.1, zod ^3.25, typescript ^6.0.3 (`package.json:58-136`) | `source/api/developmentEntrypoint.ts:40` imports `source/api/index.ts`; listen at `index.ts:136`; start script `dist/index.mjs` (`package.json:7-9`) | `source/api/app.ts` (941)                             |
| jawnarch `artifacts/jawn-quality-control` main  | b75fbe6cf                                                                            | Express ^4.22.3, drizzle-orm ^0.45.2, pg ^8.13.1, helmet ^8.1, express-rate-limit ^8.1, pino ^9.6, z3-solver ^4.16, zod ^3.23.8 (`package.json:39-56`)                                                                                           | `server.ts:387` listen; `scripts/dev.ts`; `server/api.ts:130` exports a mountable router                                                             | `server.ts` (492)                                     |
| jawnarch `artifacts/jawn-vita-efile-diy` main   | b75fbe6cf                                                                            | Express ^4.22.3, drizzle-orm ^0.45.2, express-session ^1.18.1, @simplewebauthn/server ^13.3.2, pdf-lib ^1.17.1, @google-cloud/storage ^8.3 (`package.json:21-30`)                                                                                | `server/index.ts:57` listen; dev `server/developmentEntrypoint.ts`                                                                                   | `server/app.ts` (284)                                 |
| jawnarch `artifacts/jawn-policy-reference` main | b75fbe6cf                                                                            | FastAPI 0.141.1 + psycopg2                                                                                                                                                                                                                       | `service/main.py:30`                                                                                                                                 | 12 handlers                                           |
| jawnarch `qc-sidecar` / `jawn-qc`               | 73ebbae59 2026-07-16; db8762d8d 2026-08-16; `artifacts/jawn-qc` 3486bc393 2026-09-01 | Express 4                                                                                                                                                                                                                                        | `qc-sidecar/server.ts`                                                                                                                               | same chain as QC main, below                          |
| ogqc1 `server/api.ts`                           | a34c03c, 2026-04-28                                                                  | Express + cors, one router; header says it returns "200-OK mock responses for every other endpoint" (`server/api.ts:1-13`)                                                                                                                       | router only                                                                                                                                          | 33 handlers                                           |
| qc_platform `server/` main                      | f2b7260, 2026-11-04                                                                  | Fastify ^5.12.7, @fastify/helmet ^13.2, @fastify/rate-limit ^11.2.1, @fastify/cookie ^11.1.5, @fastify/swagger ^9.9.2, @fastify/type-provider-zod ^1.0.3, @electric-sql/pglite ^0.5.14, zod ^4.6.7 (`package.json:65-86`)                        | `server/server.ts:101` listen                                                                                                                        | `server/app.ts` (502) + `server/routes/gate.ts` (316) |

## 2. Middleware chains, in mount order

### 2.1 jawn-iee main (`artifacts/jawn-iee/source/api/app.ts`, b75fbe6cf)

1. `trust proxy` 1 (`:102`).
2. Security headers: `helmetConfig` (`:104`; CSP at `middleware/securityHeaders.ts:58`, HSTS `:177`, frameguard deny except dev or Replit `:188`), `additionalSecurityHeaders` (`:105`), `enforceHttpsProduction` (`:106`).
3. CORS: `cors(corsOptions)` (`:108`); fatal check deferred to `index.ts` after listen (`validateCorsConfig`).
4. CSP report sink before the body parser (`:130-147`).
5. Raw-body route for the VITA referral boundary, 1 MB (`:149-172`).
6. Body limits: `express.json` and `urlencoded` 10 MB (`:173-174`). `compression()` (`:176`).
7. Service-to-service contracts outside `/api`, so outside session and CSRF: `/v1/case-data`, `/v1/rac-z3` (`:180-181`).
8. `xssSanitization()` (`:183`), `lowBandwidthMiddleware` (`:186`).
9. i18n: `acceptLanguageMiddleware` (`:190`).
10. Request ids and logging: `requestLogger.middleware()` (`:192`); it sets requestId and traceId and binds pino (`middleware/requestLogger.ts:34`, `:354-357`).
11. Session: express-session with connect-pg-simple on a separate pool, table `sessions`, refuses the default secret, cookie `secure: true`, `httpOnly`, rolling (`:205-238`).
12. Rate limit: `standardRateLimiter` on `/api` (`:240`); 15 min window, 1,000 requests (`middleware/enhancedRateLimiting.ts:215-221`); stores swap to Redis when `REDIS_URL` is ready (`:16`, `:121`).
13. `apiVersionMiddleware` (`:241`), `no-store` headers on `/api` (`:243-248`).
14. CSRF: token endpoint (`:250`), `csrfProtection()` on `/api` (`:251`); random token by `crypto.randomBytes` (`middleware/csrfProtection.ts:125`, `:137`).
15. Health routes, some gated by `requireRole('platform_admin')` (`:417-598`).
16. Routes mounted before MFA: `/api/auth` with `strictXssSanitization` + `authRateLimiter` (`:752`); `/api/internal` QC alerts (`:757`); Twilio voice and SMS with `publicRateLimiter` + `validateTwilioSignature` (`:769-783`); IVR (`:784`); Docassemble webhook with `express.raw` (`:792`).
17. Auth stage: `requireAAL(2)` on `/api` (`:837`; `middleware/auth.ts:1027`).
18. Audit of personal data reads: `piiAccessLogger()` (`:841`).
19. `restrictNavigatorRoutes` (`:843`), `attachExecutionContext` (`:845`).
20. Agency and jurisdiction scoping: `detectTenantContext` (`:846`). It writes the agency id and `app.jurisdiction_id` into Postgres GUCs with `set_config(..., false)`, session scoped (`middleware/tenantMiddleware.ts:327`), and clears them after (`:338`).
21. Routes: `registerApiRoutes(app)` (`:848`). Each group gets `authedIsolated` = `requireAuth` + agency isolation (`routes.ts:16-32`, `:71-80`).
22. Permission checks, per route: `requireRole`, `requireMinimumRole`, `requirePermission`, `requireCan` (CASL) and `requireRecentMfa` (`middleware/auth.ts:448-1255`).
23. Error handling: `errorHandler.handle404()` and `errorHandler.handle()` (`:939-940`).

48 files sit in `source/api/middleware/`. Also there: `avScan.ts`, `fileUploadSecurity.ts`, `turnstile.ts`, `vitaSoD.ts`, `piiRedaction.middleware.ts`, `gracefulShutdown.ts`.

### 2.2 Older IEE versions

The chain grew in 3 steps and then froze.

- jawnmono1 dbcd2d243 (2026-01-21): helmet (`server/index.ts:14`), cors (`:18`), JSON 10 MB (`:23-24`), one `apiLimiter` on `/api` (`:26-34`), error handler (`:45`). Auth was Replit Auth (`server/replit_integrations/auth/replitAuth.ts`, 3 handlers).
- jawnarch 42c4db268 (2026-01-24) and jawnmono1 d94b337c2 (2026-01-31): add `helmetConfig`, `requestLogger`, `express-session`, `restrictNavigatorRoutes`, `errorHandler.handle404/handle` (jawnmono1 `server/index.ts:26-144`; jawnarch `server/index.ts:25-103`). No CSRF, no MFA stage, no agency scoping yet.
- jawnmono1 7fb7bb22f^ (2026-05-28): the full chain of 2.1 exists (`server/app.ts:79-588`): CSRF `:173`, `requireAAL(2)` `:507`, `piiAccessLogger` `:511`, agency context `:516`. Session cookie `secure` only in production (`app.ts:154`).
- jawnmono1 aafd2a9a1, jawnarch 54c90a102, ccb921a4e, f48a8cb2d: same order (`api/app.ts:87-699`; `api/app.ts:92-825`; `src/api/app.ts:95-838`; `src/api/app.ts:98-866`). f48a8cb2d adds `/v1/case-data` and `/v1/rac-z3` (`:142-143`).

Changes into main:

- `/api/client/push-subscription` and `/api/applicant` were mounted with no `authedIsolated` in 54c90a102 (`api/app.ts:722`, `:725`), ccb921a4e (`:735`, `:738`) and f48a8cb2d (`:763`, `:766`). Main adds `...authedIsolated` (`app.ts:851`, `:854`).
- Session cookie `secure` changed from production-only to always (main `app.ts:232`).
- Mounts removed by main: `/api-docs` router and `/docs` static and `/__mockup` (jawnmono1 `api/app.ts:600`, `:608`, `:638`). Main gates `/api/docs` with `requireMinimumRole('program_admin')` (`app.ts:255`).
- The QC sidecar ran in the IEE process: `app.use('/api', createApiRouter())` loaded from `services/jawn-qc-sidecar/server/api` (jawnmono1 7fb7bb22f^ `server/app.ts:556-560`; aafd2a9a1 `api/app.ts:673`). Main only serves the QC build as static files at `/jawn-qc` (`app.ts:861`). QC now runs as its own process.

### 2.3 jawn-quality-control main (`artifacts/jawn-quality-control/server.ts`)

1. Base-path strip, `jawn_qc_base_path` (`:42-55`).
2. helmet, frameguard off because "not a browser app" (`:66-97`).
3. cors (`:98-110`).
4. Rate limit on `/api/`: 60 s window, `jawn_qc_rate_limit_rpm` default 300 (`:112-122`).
5. Body limit: JSON and urlencoded 10 MB (`:125-126`).
6. Human sign-in is proxied to the IEE at `jawn_auth_base_url`, default `http://127.0.0.1:8080` (`:133`); login, MFA verify, logout, user and CSRF token pass through (`:169-181`).
7. Request id: takes `x-request-id` or makes `req-<ms>` (`:206-209`). HTTP request logging is off (`:204`).
8. Routers: `/api/qc`, `/api/cap`, `/api/reports`, `/api/admin` (2), `/api/public`, `/api/docs` (`:217-237`); `/cross-check` with `requireScope('qc:submit')` (`:252`).
9. Permission checks: API-key scopes per route. `requireScope` or human-session checks appear 33 times in 5 route files (cap 12, predict 7, qc 8, reports 3, rulesAsCode 3). Keys are SHA-256 hashed and bound to one agency (`source/security/apiKey.ts:105-119`).
10. Agency scoping: RLS policies read the agency GUC (`migrations/0000_jawn_qc_baseline.sql:517-536`); the GUC is set per transaction, `set_config(..., true)` (`source/infrastructure/PolicyControlDb.ts:203`; `source/kernel/PolicyControlDb.ts:162`).
11. 404 (`:348`) and error handler that prints the stack to the console (`:353-366`).
12. Boot refuses to start without the audit HMAC key (`:375`).

No CSRF middleware (CSRF tokens come from the IEE). No i18n middleware.

### 2.4 jawn-vita-efile-diy main (`artifacts/jawn-vita-efile-diy/server/app.ts`)

1. `x-powered-by` off, `trust proxy` 1 (`:186-187`), base-path strip (`:191-196`).
2. Security headers set by hand: nosniff, X-Frame-Options DENY, `no-referrer`, CSP with `connect-src https://storage.googleapis.com`, HSTS 1 year (`:199-213`).
3. Request id: `x-request-id` or nanoid(16), echoed back (`:216-221`).
4. Body limit 2 MB (`:223-224`).
5. Session (`:227-229`; cookie `sameSite: 'lax'` at `identity/auth.ts:529`), `attachUser` (`:230`), agency context (`:231`).
6. `/api/auth` (`:247`), then each router from `VITA_API_ROUTE_AUTHORIZATION_BINDINGS` behind `requireAuth` (`:248-253`); roles in `identity/rbac.ts`.
7. Agency scoping: each transaction runs `SET LOCAL search_path` and `set_config(<agency GUC>, $1, true)` (`platform/db.ts:144-146`, `:190-192`).
8. 404 and error handler (`:278-279`).
9. Boot refuses a missing session secret or audit key (`server/index.ts:28-38`).

No rate limiter, no CORS and no CSRF middleware: `git grep` finds none of `rateLimit`, `csrf` or `cors` under `server/`.

### 2.5 qc_platform main (`server/app.ts`, `server/routes/gate.ts`, f2b7260)

1. `Fastify({logger: false, trustProxy: <configured list> or false})` (`app.ts:167-170`). No request log, no request-id header.
2. Form body parser for SAML and OIDC posts, 256 KiB (`app.ts:172-177`). JSON uses the Fastify default limit (no `bodyLimit` set).
3. Start-up checks before any route: `bindAgency` refuses a database login of another agency, and the migration login in production (`app.ts:184-186`; `db/agency.ts:26`); then jurisdiction seed, rule seed, `assertDeployment` (`app.ts:187-191`).
4. `@fastify/cookie` (`app.ts:214`). `@fastify/rate-limit` with `global: false` (`app.ts:215`); 6 routes set `config.rateLimit`, for example sign-in 20 per minute (`routes/auth_routes.ts:93`), SCIM 600 per minute (`routes/scim.ts:109`).
5. Zod validator and serializer; `@fastify/swagger` builds OpenAPI from route schemas (`app.ts:217-225`).
6. Gate (`routes/gate.ts`): `@fastify/helmet` with CSP, X-Frame-Options deny, `no-referrer`, HSTS when secure (`:49-67`); `Cache-Control: no-store` on every reply (`:68-72`); error handler with SCIM error bodies (`:74`); one `preHandler` (`:157`) that decodes the matched route, refuses `Sec-Fetch-Site: cross-site` changes (`:177`), lets `config: {public: true}` routes through, accepts `Bearer qcp_` service keys, checks the CSRF header against the session (`:217`), and enforces sign-in stage and the hourly State sign-in recheck (`:235-244`).
7. Permissions: `need` and `principalOf` (`gate.ts:243-258`), then the `Policy` class (`server/policy/permissions.ts`) inside services.
8. Routes: 8 `register*Routes(hub)` calls (`app.ts:261-268`), then about 45 more (`app.ts:270-500`), ending with API docs and the web app (`:499-500`).
9. Audit: hash-chained log (`server/audit/chain.ts`) and SIEM forwarding (`server/audit/siem.ts`).
10. No CORS plugin: the web app is served same-origin (`routes/web.ts`).

## 3. Route handlers per server (from backend-route-files.csv)

| Server, version                                 | Files | Handlers | Top areas (handlers)                                                                                                                                                        |
| ----------------------------------------------- | ----- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| jawnmono1 server/ 2026-01-21                    | 4     | 19       | other 13, auth 4                                                                                                                                                            |
| jawnmono1 server/ 2026-01-31                    | 45    | 582      | compliance 140, other 132, admin 60, cases 57                                                                                                                               |
| jawnmono1 server/ 2026-02                       | 102   | 888      | cases 129, compliance 119, policy/AI 106                                                                                                                                    |
| jawnmono1 server/ 2026-03                       | 124   | 1,062    | cases 147, compliance 124, admin 110                                                                                                                                        |
| jawnmono1 server/ 2026-04                       | 131   | 1,083    | cases 159, compliance 124, admin 119                                                                                                                                        |
| jawnmono1 server/ 2026-05-28                    | 215   | 1,651    | cases 292, admin 186, policy/AI 166                                                                                                                                         |
| jawnmono1 api/ main                             | 281   | 1,854    | cases 292, admin 244, compliance 179                                                                                                                                        |
| jawnmono1 qc-sidecar                            | 6     | 26       | admin 10, health 8, QC 8                                                                                                                                                    |
| jawnarch server/ 2026-01-24                     | 13    | 117      | other 24, auth 21                                                                                                                                                           |
| jawnarch api/ 2026-08-16                        | 315   | 1,987    | cases 314, admin 276, QC 192                                                                                                                                                |
| jawnarch qc-sidecar 2026-07-16                  | 10    | 49       | QC 27, admin 11                                                                                                                                                             |
| jawnarch jawn-qc 2026-08-16                     | 10    | 54       | QC 28, health 12                                                                                                                                                            |
| jawnarch artifacts/api-server 2026-09-03        | 310   | 1,972    | cases 314, admin 274, QC 190                                                                                                                                                |
| jawnarch artifacts/jawn-qc 2026-09-01           | 10    | 60       | QC 27, health 19                                                                                                                                                            |
| jawnarch artifacts/vita-efile 2026-09-01        | 7     | 27       | tax 10, compliance 5                                                                                                                                                        |
| jawnarch artifacts/jawn-benefits-api 2026-09-15 | 311   | 1,986    | cases 316, admin 274, QC 190                                                                                                                                                |
| jawnarch artifacts/jawn-vita-efile 2026-09-12   | 8     | 32       | tax 10                                                                                                                                                                      |
| jawnarch artifacts/jawn-iee main                | 310   | 1,988    | cases 320, admin 268, QC 193, policy/AI 174, eligibility 149, compliance 144, tax 142, health/docs 134, documents 106, auth 96, phone/SMS 94, analytics 87, integrations 72 |
| jawnarch artifacts/jawn-quality-control main    | 11    | 75       | QC 28, health 19, admin 19, eligibility 6                                                                                                                                   |
| jawnarch artifacts/jawn-vita-efile-diy main     | 13    | 84       | tax 30, compliance 21, auth 16                                                                                                                                              |
| jawnarch artifacts/jawn-policy-reference main   | 1     | 12       | policy 12                                                                                                                                                                   |
| ogqc1 server/api.ts                             | 1     | 33       | all in one router                                                                                                                                                           |
| qc_platform server/ main                        | 47    | 389      | auth 66, QC 53, policy/AI 53, cases 42, documents 38, integrations 37                                                                                                       |

The IEE line stopped growing at about 1,990 handlers after 2026-08-16. 193 IEE handlers are QC, which is 2.6 times the standalone QC server's 75.

## 4. Layers

### 4.1 Code layers

- IEE: domain folders under `source/` (api 763 files, engine 489, programs 107, cases 92, integrations 89, quality-control 77; `jawn-system-map.md` 2.1). Services are `*.service.ts` singletons. Drizzle `pgTable(` appears 513 times.
- QC: `source/routes` -> `source/services` -> `source/infrastructure/PolicyControlDb.ts` and `source/kernel/`; adapters in `source/adapters/` (CSV, REST, JAWN native).
- VITA: `server/platform/` (db, logger, object storage, startup gate), domain folders `filing/`, `intake/`, `identity/`, `compliance/`, `tax/`.
- qc_platform: `server/routes` (51 files) -> `server/domain` services constructed in `app.ts` with `(db, cfg, audit)` -> `server/db/client.ts`. No ORM: one query and transaction interface over PGlite or node-postgres (`db/client.ts:5`, `:23`).

### 4.2 Database, migrations, RLS

| Server, rev                             | Migration .sql files                                      | CREATE POLICY in .sql | ENABLE ROW LEVEL SECURITY lines | Drizzle `pgTable(`                     |
| --------------------------------------- | --------------------------------------------------------- | --------------------- | ------------------------------- | -------------------------------------- |
| jawnmono1 server/ dbcd2d243             | 0                                                         | 0                     | 0                               | 12                                     |
| jawnmono1 server/ d94b337c2             | 14                                                        | 0                     | 0                               | 152                                    |
| jawnmono1 server/ 7fb7bb22f^            | 77                                                        | 147                   | 138                             | 462                                    |
| jawnmono1 api/ aafd2a9a1                | 135                                                       | 205                   | 195                             | 19 in `api/`, rest in root domain dirs |
| jawnarch api/ 54c90a102                 | 30                                                        | 160                   | 157                             | 11 in `api/`                           |
| jawnarch api-server ccb921a4e           | 15                                                        | 157                   | 155                             | 490                                    |
| jawnarch jawn-benefits-api f48a8cb2d    | 46                                                        | 182                   | 168                             | 512                                    |
| jawnarch jawn-iee b75fbe6cf             | 37 (61 policies and 33 ENABLE in `migrations/` alone)     | 218                   | 188                             | 513                                    |
| jawnarch jawn-quality-control b75fbe6cf | 16                                                        | 10                    | 10                              | 48                                     |
| jawnarch jawn-vita-efile-diy b75fbe6cf  | 4                                                         | 16                    | 14                              | 0 (schema-qualified tables)            |
| qc_platform f2b7260                     | 1 (`server/db/schema.sql`, 2,670 lines, 143 CREATE TABLE) | 0                     | 0                               | none (no ORM)                          |

Counts cover the scoped folders at each revision; "lines" counts every file type. RLS removal: commit 4fc6f60c7 (2026-09-19) deleted IEE migrations 0001 to 0004 (RLS hardening). qc_platform has no RLS: each agency gets its own database and `bindAgency` checks the login at start (`db/agency.ts:1-25` header).

The IEE agency GUC is session scoped (`is_local=false`, `tenantMiddleware.ts:327`) and cleared after the request (`:338`). QC and VITA set it per transaction (`is_local=true`). Session-scoped GUCs on a pooled connection can leak to the next request if the clear step is skipped (opinion; not tested).

### 4.3 Caching

- IEE main: no general cache. Redis cache, Z3 result cache, regulation cache and VITA cache admin were deleted in 82998736e (2026-10-08). Redis stays for rate-limit stores (`enhancedRateLimiting.ts:121`) and latency history (`index.ts:157`).
- qc_platform: none found; `Cache-Control: no-store` on every reply (`gate.ts:68-72`).

### 4.4 Background jobs and schedulers

- jawnmono1 7fb7bb22f^ started at boot (`server/index.ts:233-265`): `notificationScheduler.startAll()`, `smartScheduler.startAll()`, `startJobScheduler()` (cert-expiry-sweep, ex-parte-renewal, mef-queue-drain, income-verification-sweep), VITA ERO retention (Form 8879, 3 years), AI cost snapshot (daily 00:05 UTC). Boot also ran seeds, triggers and RLS setup unless `JAWN_SKIP_BOOT_SEED` (`:165`).
- Deleted in jawnarch: smartScheduler, notificationScheduler, VITA ERO retention and AI cost snapshot schedulers in 12daafcd0 (2026-08-08), 6176e19c7 and 5ef37526f (2026-08-13). "A web start is intentionally side-effect free" first appears in 5d05cbc2e (2026-08-12).
- A request-driven job worker kept running through 54c90a102 (`api/index.ts:170-177`), ccb921a4e (`:173-180`) and f48a8cb2d (`:180-187`). Commit 589863e11 (2026-09-15) deleted `jobs/{index,queue,worker}.ts`, the neural verification handler and the POA&M freshness route, and added `0046_remove_job_runs_queue.sql`.
- IEE main: no scheduler starts at boot (`index.ts:148-150`). `documents/retention/documentRetentionScheduler.ts:28` (node-cron) and `compliance/audit/rbacAuditExportScheduler.service.ts` exist but nothing imports them; the retention one is named only in `db/lifecycle/lifecycle-manifest.json:567`. 3 job handlers remain in `api/jobs/handlers/` with no worker. `setInterval` is used only for heartbeats and the GovInfo checker (`govInfoVersionChecker.service.ts:502`).
- QC main: churn retraining reads a cron expression from `scheduler_configs`, default `0 3 * * 0` (`source/ml/churnRetraining.service.ts:1497-1515`); no scheduler found that runs it.
- qc_platform: 10 `setInterval` jobs in `server/background.ts:69-129`: break-glass expiry, access changes, account watch, alerts, flagged-case list, extra checks before approval, training refreshers, daily alert summary, household notifications, household reminders. Plus IEE extract schedules (`server/iee/schedule.ts`).

### 4.5 Queues

- IEE: `job_runs` queue removed (589863e11). Domain queues remain as tables: `mef_submission_queue` (`programs/vita/eFileQueue.service.ts`), `directSubmissionQueue.schema.ts`, `lifelineNladQueue.schema.ts`, plus document and e-file queue routes.
- No queue broker (no BullMQ or pg-boss import) in any copy at main.

### 4.6 Webhooks (inbound)

- IEE main: Twilio voice and SMS with signature check (`app.ts:769-783`), IVR (`:784`), Docassemble completion with raw body (`:792`), VITA referral boundary with raw body (`:149`), QC alerts from jawn_qc (`:757`), CSP reports (`:130`).
- qc_platform: SCIM 2.0 (`routes/scim.ts`), SAML POST and OIDC back-channel logout (`app.ts:172`).
- QC and VITA: none.

### 4.7 Files, email, SMS, PDF, AI, logging

- File storage: IEE `objectStorage.ts`, `middleware/uploadStorage.ts`, AV scan (`middleware/avScan.ts`). VITA `platform/objectStorage.ts` on GCS. qc_platform `domain/documents/virus_scan.ts` (configurable).
- Email and SMS: IEE nodemailer (`communications/notifications/email.service.ts`), Twilio, web-push. qc_platform one "open-source" provider: Nodemailer SMTP plus a self-hosted HTTP text gateway (`domain/notify/open_providers.ts:5`).
- PDF: IEE pdf-lib (4 imports; `documents/output/pdf.service.ts`). VITA pdf-lib. qc_platform Playwright Chromium (`domain/letters_pdf.ts`, `domain/case_file_pdf.ts`), closed on app close (`app.ts:179`).
- AI and LLM: IEE `api/infrastructure/aiProvider.service.ts` (Gemini `@google/genai`, 3 imports; OpenAI-compatible, 1). qc_platform `domain/policy_chat/anthropic.ts` (configurable) behind `provider.ts`; all outbound calls pass the host allowlist (`server/outbound.ts:5`).
- Logging and tracing: IEE pino with request and trace ids (`requestLogger.ts`). QC pino in `source/kernel/logger.ts`, HTTP log off. VITA `platform/logger.service.ts`. qc_platform has no request logger; security events go to the audit chain and SIEM. No OpenTelemetry in any copy. Sentry and GlitchTip exist only on branch `sentry-error-reporting-2026-10-23`.

## 5. Outside systems (summary of backend-integrations.csv)

1,704 rows: 675 real, 667 configurable, 334 stub, 28 simulated. "Real" means code that makes the call or does the work; "configurable" means real code that needs settings to run.

| Area                 | Systems (rows by status)                                                                                                                                                                                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI                   | LLM provider: 21 real, 37 configurable, 3 stub. Embeddings / vector search: 38 real, 7 configurable, 20 stub                                                                                                                                                                        |
| Email, SMS, mail     | Twilio: 19 real, 36 configurable, 1 stub. Email: 17 configurable, 2 real. Web Push: 18 real. Print/mail vendor: 9 configurable. USPS NCOA: 9 configurable, 1 stub. Interpreter booking: 1 stub. Notification registry: 1 simulated                                                  |
| Documents            | Docassemble: 20 real, 4 configurable. Object storage (GCS/S3/Replit): 19 real, 8 configurable. AV scan: 9 real, 10 configurable. Playwright PDF: 2 real                                                                                                                             |
| Federal data         | FDSH, SSA DMF, CMS Blue Button, FHIR: 9 configurable each. SSA SVES/SOLQ 10 and IRS IVES 10: configurable. IEVS: 18 real, 9 configurable. VA Lighthouse: 9 real, 9 configurable. USCIS SAVE: 12 stub. USDA retailer locator: 8 real. ACA account transfer: 171 configurable, 9 real |
| Wages and employment | SWICA: 22 real, 52 configurable, 74 stub. NDNH: 14 real, 11 stub. Other employment verification: 6 real, 10 configurable                                                                                                                                                            |
| State systems        | State eligibility adapters: 39 real, 27 configurable, 153 stub, 10 simulated. HSDS/211: 26 real, 18 configurable. Child support: 11 configurable. Partner/Propel: 8 real, 17 configurable                                                                                           |
| Payments             | EBT processors: 8 real, 32 stub                                                                                                                                                                                                                                                     |
| Tax                  | IRS MeF: 28 real, 26 configurable, 9 stub, 5 simulated. State e-file (MD iFile, PA): 31 real                                                                                                                                                                                        |
| Identity             | WebAuthn: 18 real. Replit Auth: 4 real. SCIM: 4 real. TOTP: 1 real. SAML/OIDC: 2 configurable                                                                                                                                                                                       |
| Policy sources       | eCFR/GovInfo/Federal Register/IRS scrapers: 73 real, 23 configurable, 11 stub. PolicyEngine: 67 real, 10 configurable, 4 simulated, 3 stub. Policy parameter service: 7 real, 4 configurable, 5 simulated, 2 stub                                                                   |
| QC                   | JAWN case-data contract: 12 real, 4 configurable. QC intake adapters: 16 real, 8 configurable. FNS-380 / SNAP QCS export: 11 real. qc_platform IEE extract connector: 10 real, 1 configurable                                                                                       |
| Ops and security     | Redis: 5 real, 9 configurable. Sentry/GlitchTip: 6 real. Slack on-call: 9 configurable. SIEM: 1 real, 1 configurable. Cloud KMS: 9 real. Turnstile: 9 configurable. Google Maps: 7 real, 8 configurable. CEJST/Census: 7 real                                                       |
| Health               | Medicaid managed care X12: 25 real, 8 configurable                                                                                                                                                                                                                                  |

qc_platform `server/` has 34 rows: 3 LLM rows (anthropic.ts configurable; `model_prompt.ts`, `provider.ts` stub), SMTP+SMS configurable, NCOA and interpreter booking stub, notification registry simulated, Playwright PDF real, SCIM/TOTP/WebAuthn real, SAML/OIDC configurable, SIEM configurable, FNS SNAP QCS export real, 11 IEE extract rows (10 real).

The IEE copies carry the stubs: 153 of 229 state-system rows and 74 of 148 SWICA rows are stubs. 19 IEE files are headed "STATUS: STUB" and fail closed in production (`jawn-system-map.md` 2.1).

## 6. What older versions had, and how qc_platform compares

### 6.1 In older versions, gone from current mains

| Item                                                                                                     | Where it was                                                            | Removed                                                       |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------- |
| Boot schedulers (notifications, smart scheduler, 4 deadline jobs, VITA ERO retention, AI cost snapshots) | jawnmono1 7fb7bb22f^ `server/index.ts:233-265`                          | 12daafcd0 2026-08-08; 6176e19c7, 5ef37526f 2026-08-13         |
| Request-driven job queue and worker                                                                      | jawnarch f48a8cb2d `src/api/index.ts:180-187`, `jobs/{queue,worker}.ts` | 589863e11 2026-09-15                                          |
| Boot-time seeds, triggers, RLS setup                                                                     | jawnmono1 7fb7bb22f^ `server/index.ts:165`                              | moved to `db/lifecycle/cli.ts`; 5d05cbc2e 2026-08-12          |
| IEE RLS hardening migrations 0001-0004                                                                   | jawn-iee `migrations/`                                                  | 4fc6f60c7 2026-09-19                                          |
| QC sidecar inside the IEE process                                                                        | jawnmono1 `server/app.ts:556-560`, `api/app.ts:673`                     | QC split into its own server (`artifacts/jawn-qc` 2026-09-01) |
| Redis, Z3, regulation and VITA caches                                                                    | IEE `redisCache.service.ts`, `cache.service.ts` and others              | 82998736e 2026-10-08                                          |
| On-call alert hook                                                                                       | `api/utils/alertOncall.ts`                                              | 1d1cfeef4 2026-10-08                                          |
| Release-evidence and report generators                                                                   | `artifacts/api-server/src/releaseEvidence`, `src/reports`               | fa9b3c6bd 2026-08-30                                          |
| QC usage metering                                                                                        | `artifacts/jawn-qc/src/metering/meter.ts`                               | 083f2a1cf 2026-08-30                                          |
| Public `/api-docs`, `/docs`, `/__mockup` mounts                                                          | jawnmono1 `api/app.ts:600`, `:608`, `:638`                              | replaced by role-gated `/api/docs` (main `app.ts:255`)        |

### 6.2 qc_platform Fastify 5 next to the JAWN servers

qc_platform has these and the JAWN servers do not:

- Fetch Metadata refusal of cross-site changes (`gate.ts:177`).
- Outbound host allowlist on every outside call (`outbound.ts`).
- Hash-chained audit with a verifier (`audit/chain.ts`). IEE uses an HMAC per record; VITA has a hash chain.
- OpenAPI built from zod route schemas (`app.ts:217-225`). IEE ships a static `contracts/openapi.json`.
- SCIM 2.0 and SAML/OIDC federation.
- A database login check per agency at start (`bindAgency`).
- 10 running background jobs. IEE main starts none.

The JAWN servers have these and qc_platform does not:

- Request logging with request and trace ids (IEE `requestLogger.ts`; QC and VITA request ids). qc_platform sets `logger: false` (`app.ts:168`).
- A rate limit on every API route (IEE `app.ts:240`, QC `server.ts:122`). qc_platform limits 6 routes; the rest have none.
- A Redis-backed rate-limit store for more than one process (IEE `enhancedRateLimiting.ts:121`). qc_platform uses the plugin's default store (probably in memory; not checked).
- Accept-Language middleware (IEE `app.ts:190`). qc_platform handles language in `LanguageAccessService` for letters only.
- Database RLS as a second guard (IEE 61 policies in `migrations/`, QC 10, VITA 16). qc_platform relies on one database per agency.
- Personal-data access logging as middleware (IEE `piiAccessLogger`, `app.ts:841`).
- Compression and CORS configuration (IEE `app.ts:108`, `:176`).

Both share: helmet security headers, a session cookie with a CSRF token, an MFA stage gate before data routes, API keys bound to one agency for service callers, and a global error handler.
