---
description: "Maps the NIST SP 800-53 Rev. 5, moderate controls to what the platform does, with the code, tests and records that prove each one."
---

# NIST SP 800-53 control map

{% hint style="info" %}
This page is generated. Do not edit it by hand. To change it, edit `settings/compliance/nist-800-53-moderate.json` or `scripts/compliance_docs.ts`, then run `npm run docs:compliance`.
{% endhint %}

Baseline: NIST SP 800-53 Rev. 5, moderate. We checked it on October 23, 2026 against the [NIST publication page](https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final). It lists Revision 5, release 5.2.0 (August 27, 2025) as the latest.

Controls the product itself addresses or inherits. This is not the full baseline: controls that are only organizational (policy, personnel, facilities) are listed where the product supplies evidence or the jurisdiction must supply it.

The map lists 54 controls.

| Status | Meaning | Controls |
| --- | --- | --- |
| Implemented | built and covered by code and a test | 21 |
| Partial | some of the control is built; the note says what is missing | 26 |
| Inherited from the host | provided by the hosting provider; the product records evidence | 5 |
| Organizational | the jurisdiction's own process | 1 |
| Not built | nothing built | 1 |

In the evidence column, "code" is a source file, "test" is an automated test, "page" is a page in `docs/`, and "operations record" is a kind of record the platform keeps for the security review.

## AC: Access control

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| AC-2 | Account management | Implemented | Accounts come from the jurisdiction's identity provider (SCIM pre-provisioning or first sign-in). An administrator creates accounts only for break-glass and demo use. Roles come from provider groups through one map, and excluded role pairs are refused. When the provider deactivates a person, the account turns off and its sessions end at once. A provider that sends no signal is checked again at least hourly, so a person turned off there loses access within one hour (AC-2(13)). The one-hour limit is the platform's own, because FedRAMP notice 0013 removes most FedRAMP-assigned values. Every create, change, enable, disable and role change is audited. Accounts unused for 90 days turn off after warnings at 14 and 3 days, and unused service keys are revoked (AC-2(3)(d)). The security manager hears of every turn-off, removed role and move within minutes (AC-2(h)). Access reviews open every 3 months for privileged accounts and every 12 months for the rest (AC-2(j)). Unusual use of privileged accounts is reported to the security manager (AC-2(12)). See docs/ACCOUNT_MANAGEMENT.md. | code: `server/auth/service.ts`<br>test: `test/auth.test.ts`<br>test: `test/access.matrix.test.ts`<br>test: `test/local_sign_in.test.ts`<br>test: `test/oidc_backchannel_logout.test.ts`<br>code: `server/auth/provisioning.ts`<br>code: `server/auth/scim.ts`<br>test: `test/scim.test.ts`<br>code: `server/auth/federation.ts`<br>test: `test/idp_recheck.test.ts`<br>code: `server/domain/account_watch.ts`<br>test: `test/account_watch.test.ts` |
| AC-3 | Access enforcement | Implemented | Every service call checks a named permission; every route is covered by a guard test. | code: `server/policy/permissions.ts`<br>test: `test/routes.guard.test.ts`<br>test: `test/access.matrix.test.ts` |
| AC-5 | Separation of duties | Implemented | A reviewer cannot clear their own case; a release approver must differ from the recorder; a model approver must differ from its trainer; a privileged role an administrator gives by hand, or turning back on an account that has one, waits until a security manager who holds no administrator permission approves it (gate HG-14). | code: `server/domain/ops.ts`<br>test: `test/workflow.test.ts`<br>code: `server/auth/service.ts`<br>test: `test/delaware.access.test.ts` |
| AC-6 | Least privilege | Implemented | Roles are agency configuration with minimum permissions; service accounts get only adapter permissions. | page: `docs/ROLE_MODEL.md`<br>test: `test/role_functions.test.ts` |
| AC-7 | Unsuccessful logon attempts | Implemented | Accounts lock after a set number of failures for a set time. | code: `server/auth/service.ts`<br>test: `test/auth.test.ts` |
| AC-8 | System use notification | Implemented | Every page shows the jurisdiction's use and monitoring notice. | code: `portal/components/app/shell.tsx` |
| AC-11 | Device lock (session lock) | Partial | Sessions end after an idle time. No screen lock exists in the browser beyond sign-out. | code: `server/auth/service.ts`<br>test: `test/auth.test.ts` |
| AC-12 | Session termination | Implemented | Idle and absolute session limits are configuration. | code: `server/config.ts`<br>test: `test/auth.test.ts` |
| AC-17 | Remote access | Inherited from the host | All access is over the web through the host's TLS; no other remote path exists. | operations record: `tls_scan` |

## AT: Awareness and training

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| AT-2 | Literacy training | Partial | Staff training with pass marks and attempt limits is built; the jurisdiction sets its own security awareness content. | code: `server/domain/training.ts` |

## AU: Audit and accountability

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| AU-2 | Event logging | Implemented | Sign-ins, denials, reads of case data, decisions, administration and refused outbound calls are logged. | code: `server/audit/chain.ts`<br>test: `test/audit.chain.test.ts` |
| AU-3 | Content of audit records | Implemented | Each record holds actor, roles, action, resource, outcome, detail and time. | code: `server/audit/chain.ts` |
| AU-6 | Audit review and reporting | Partial | Auditors can list and filter the log. No automated anomaly report. | code: `server/routes/ops.ts` |
| AU-8 | Time stamps | Implemented | Records use the database server's clock in UTC. | code: `server/audit/chain.ts` |
| AU-9 | Protection of audit information | Implemented | The log is append-only and hash chained; a trigger refuses change or delete; verification is an audited action. With QCP_AUDIT_KEY set, each row is keyed with HMAC-SHA-256, so a person who can write the database but lacks the key cannot rebuild a valid chain; an agency can require the key with audit.requireKey. The security event export also sends the chain head to the collector every hour. | code: `server/audit/chain.ts`<br>test: `test/audit.chain.test.ts` |
| AU-10 | Non-repudiation | Implemented | Decisions carry the signed-in person, step-up confirmation and the chain hash at the time. | code: `server/domain/policy_chat/service.ts`<br>test: `test/policy_chat.test.ts` |
| AU-11 | Audit record retention | Partial | Records are never deleted by the product; the jurisdiction sets backup and archive retention. | code: `server/audit/chain.ts` |
| AU-12 | Audit record generation | Implemented | Services append through one audit class; no service writes its own log. | code: `server/audit/chain.ts` |

## CA: Assessment, authorization and monitoring

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| CA-2 | Control assessments | Partial | The biennial review package (7 CFR 277.18(m)) is generated from live records. No third party assessment has been done. | code: `server/domain/security_review.ts`<br>test: `test/security_review.test.ts` |
| CA-7 | Continuous monitoring | Partial | Status shows each scan, test and drill against its target. No scheduled collection yet. | code: `server/domain/ops.ts`<br>operations record: `dependency_scan`<br>operations record: `code_scan` |
| CA-8 | Penetration testing | Partial | The product records pen test reports and flags an overdue one. No pen test has been run. | code: `server/domain/ops.ts`<br>operations record: `pen_test` |

## CM: Configuration management

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| CM-2 | Baseline configuration | Implemented | A jurisdiction is two files under version control; the environment and agency are checked at start. | code: `server/domain/deployment.ts`<br>code: `settings/agencies` |
| CM-3 | Configuration change control | Implemented | Rule and policy changes need a reason and approver; releases need a different approver. | code: `server/domain/rule_changes.ts`<br>test: `test/rulechanges.test.ts` |
| CM-6 | Configuration settings | Implemented | Production refuses to start with unsafe settings. | code: `server/domain/deployment.ts`<br>test: `test/restart.test.ts` |
| CM-8 | System component inventory | Partial | Dependencies are listed in package files. A CycloneDX and SPDX software bill of materials can be generated (npm sbom, cyclonedx-npm) but is not committed or checked yet. The CISA 2026 Minimum Elements also ask for supplier, hashes and licenses. | code: `package.json` |

## CP: Contingency planning

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| CP-2 | Contingency plan | Partial | Targets for recovery time and point are recorded; a written plan is the jurisdiction's. | code: `server/domain/ops.ts`<br>operations record: `backup_run` |
| CP-4 | Contingency plan testing | Partial | Restore tests and incident drills are recorded against targets; none has been run on a real backup. | operations record: `restore_test`<br>operations record: `incident_drill` |
| CP-9 | System backup | Inherited from the host | Backups are the database host's. The product records each backup run as evidence. | operations record: `backup_run` |
| CP-10 | System recovery | Partial | Recovery time is measured in the restore test record. | operations record: `restore_test` |

## IA: Identification and authentication

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| IA-2 | Identification and authentication | Implemented | Staff sign in through the jurisdiction's identity provider (OIDC or SAML) and are identified by issuer plus subject. Every staff account must use a phishing-resistant second factor (IA-2(1), IA-2(2), IA-2(8); NIST SP 800-63B-4 sec. 2.2.2): a passkey or security key, or a trusted OIDC sign-in whose ID token says acr phr or phrh. App codes are refused unless the agency lists the role in auth.mfa.appCodeRoles with a reason. SAML never stands in for the local key. Break-glass uses a password plus a passkey or security key only. | code: `server/auth/service.ts`<br>code: `server/auth/totp.ts`<br>code: `server/auth/webauthn.ts`<br>test: `test/auth.test.ts`<br>code: `server/auth/federation.ts`<br>test: `test/key_only.test.ts` |
| IA-4 | Identifier management | Implemented | Each person has one account id, and an id is never reused. A provider identity (issuer plus subject) belongs to one account, and a unique index enforces that. Accounts are disabled and not deleted, so ids are never reassigned. | code: `server/auth/service.ts`<br>code: `server/db/schema.sql`<br>test: `test/scim.test.ts` |
| IA-5 | Authenticator management | Implemented | Passwords are hashed with PBKDF2-HMAC-SHA-512, checked against common lists and length rules. There are no recovery codes: a security manager resets a lost key with a reason and a fresh second factor (gate HG-13), never their own, and the person registers a new passkey. | code: `server/auth/crypto.ts`<br>test: `test/auth.test.ts`<br>test: `test/password_hash.test.ts` |
| IA-8 | Non-organizational users | Partial | Federation through OIDC or SAML for jurisdiction staff is built; no outside users have accounts. | code: `server/auth/federation.ts`<br>test: `test/identity.test.ts` |

## IR: Incident response

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| IR-4 | Incident handling | Implemented | An incident register records notices to the jurisdiction against a notice target and flags an overdue one. | code: `server/domain/ops.ts`<br>test: `test/restart.test.ts` |
| IR-6 | Incident reporting | Implemented | The jurisdiction notice time is recorded and compared to the target (provisional 24 hours, approved 2026-10-14). | code: `server/domain/ops.ts` |

## MP: Media protection

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| MP-6 | Media sanitization | Inherited from the host | Disposal of storage is the host's; document disposal after the retention period is built. | code: `server/domain/documents` |

## PE: Physical and environmental protection

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| PE-2 | Physical access authorizations | Inherited from the host | Physical controls belong to the hosting provider; its attestation is the evidence. | Host or jurisdiction evidence |

## PL: Planning

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| PL-2 | System security and privacy plans | Partial | This map, the architecture notes and the auth design are the product's part of the plan; the jurisdiction writes its own. | page: `docs/ARCHITECTURE.md`<br>page: `docs/AUTH_DESIGN.md` |

## PS: Personnel security

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| PS-3 | Personnel screening | Organizational | The jurisdiction screens its own staff. | Host or jurisdiction evidence |

## RA: Risk assessment

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| RA-5 | Vulnerability monitoring and scanning | Partial | Scan results are recorded by severity and age against fix-by-day targets; a late finding shows as not meeting target. | code: `server/domain/ops.ts`<br>operations record: `dependency_scan`<br>operations record: `code_scan` |

## SA: System and services acquisition

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| SA-11 | Developer testing and evaluation | Partial | The Semaphore pipeline and explicit local verification run automated tests, type checks, linting, secret scanning, and dependency and license checks. The repository has no dedicated static application security testing step. | code: `scripts/verify.sh`<br>code: `scripts/scan_secrets.ts`<br>code: `.semaphore/semaphore.yml` |
| SA-22 | Unsupported system components | Partial | Dependencies are pinned in a lock file; no automated end-of-life check. | code: `package.json` |

## SC: System and communications protection

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| SC-5 | Denial of service protection | Partial | Route-level rate limits are configured. No current load-capacity test is available. | code: `server/app.ts`<br>page: `docs/LOAD_TEST.md` |
| SC-7 | Boundary protection | Inherited from the host | Network boundary is the host's; the app trusts only named proxies. The app calls out only to hosts in outboundHosts, and each refused call writes an outbound.blocked audit row. | code: `server/server.ts`<br>code: `server/outbound.ts`<br>test: `test/not_yet_built.verify.test.ts` |
| SC-8 | Transmission confidentiality and integrity | Partial | Production refuses a non-HTTPS base URL; the TLS scan result is recorded as evidence. | code: `server/server.ts`<br>operations record: `tls_scan` |
| SC-12 | Cryptographic key establishment and management | Partial | A data key is read from the environment; no rotation tool or key management service yet. | code: `server/auth/crypto.ts` |
| SC-13 | Cryptographic protection | Partial | Node crypto (OpenSSL) for AES-256-GCM, SHA-256 and PBKDF2-HMAC-SHA-512, all in the OpenSSL FIPS provider. No FIPS 140 validated module is claimed: the host must run Node against a validated OpenSSL in FIPS mode. | code: `server/auth/crypto.ts` |
| SC-28 | Protection of information at rest | Partial | Sensitive case fields are encrypted by the application. Uploaded document files, mailroom originals and letter PDFs are stored as received and rely on the host's storage encryption, which is recorded as evidence. The application does not yet encrypt them. | code: `server/auth/crypto.ts`<br>operations record: `encryption_check` |

## SI: System and information integrity

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| SI-2 | Flaw remediation | Partial | Fix-by-day targets by severity; findings are tracked in the scan record. | code: `server/domain/ops.ts` |
| SI-4 | System monitoring | Partial | Audit events can go to the jurisdiction's SIEM; no alert rules ship. | code: `server/audit/siem.ts` |
| SI-10 | Information input validation | Partial | Routes check input with zod schemas in the handler, and 9 of 51 route schemas refuse unknown fields. 9 of 387 routes also declare a Fastify schema. The rest are not yet checked against a strict schema. | code: `server/routes/policy_chat.ts`<br>test: `test/routes.guard.test.ts` |
| SI-12 | Information management and retention | Partial | Retention periods are jurisdiction settings; none is assumed. | code: `server/domain/documents` |

## SR: Supply chain risk management

| Control | Title | Status | What the product does | Evidence |
| --- | --- | --- | --- | --- |
| SR-3 | Supply chain controls and processes | Partial | Dependencies are locked; an outside model provider is off until the jurisdiction names it and approves the data flow. Two locked packages run install scripts, and no provenance check exists. | code: `server/domain/policy_chat/anthropic.ts` |
| SR-4 | Provenance | Not built | The product does not record where each dependency came from or check a signature or provenance statement. | Host or jurisdiction evidence |

## GovRAMP readiness

{% hint style="warning" %}
GovRAMP authorizes a cloud product for jurisdiction use after an approved third party assessor reviews it. The gaps below are the ones the product team can see today. Check each against the current GovRAMP Moderate baseline and process before you rely on this list. The GovRAMP program office has not reviewed it.
{% endhint %}

| Gap | Why it matters | Who closes it |
| --- | --- | --- |
| No third party assessment | GovRAMP authorization requires one | Product owner, with an approved assessor |
| No FIPS 140 validated cryptographic module claimed (SC-13) | Federal and jurisdiction baselines expect validated modules to protect data | Engineering, or the host through its platform |
| No key management service or rotation tool (SC-12) | The data key lives in an environment variable | Engineering and host |
| No scheduled continuous monitoring (CA-7) | GovRAMP expects monthly vulnerability scan reports | Engineering: schedule the scans and store the results as evidence |
| No software bill of materials (CM-8) | Supply chain review needs one | Engineering |
| No penetration test on file (CA-8) | Authorization requires one | Product owner |
| No real backup restore on file (CP-4, CP-10) | The restore test proves the recovery time target | Host and engineering |
| Host attestations missing (PE, MP, SC-7, CP-9) | Inherited controls need the host provider's own authorization letter | Product owner |
| No written system security plan (PL-2) | The plan is the core authorization document | Product owner, using this map as its control section |
| Provisional operating targets (CA-7, IR-6) | The jurisdiction has not agreed availability, recovery and notice targets | The jurisdiction |
