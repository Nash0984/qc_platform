# QC Platform — current site map and role breakdowns

Generated from executable screen registration, the shared page registry and effective RBAC configuration. This describes **this QC Platform repository**, not sibling products or historical sandbox mockups.

Regenerate: `node --import tsx scripts/site_map.ts`. Validate without rewriting: `node --import tsx scripts/site_map.ts --check`.

Machine-readable companion: [SITE_MAP.json](SITE_MAP.json). Configuration files can extend shared roles, so each configuration is mapped separately. No individual account information is included.

## Public entry and authentication

Paths: `/`, `/sign-in`. The application renders sign-in until authentication and required application MFA are complete; authenticated screen addresses use URL hashes.

These are frontend entry addresses, not a list of authentication callbacks or backend API endpoints. Unrecognized frontend routes show the application’s route notice; missing API routes return 404.

## Access conditions

- Role permissions combine for users holding multiple roles.
- All flagged pages are listed assuming their flag is enabled; Calls additionally requires callCenter at runtime.
- Screen access does not grant every action or every record. Server checks still enforce agency, assignment, office/unit, workflow state, MFA and human gates.
- Software owner receives the union of configured human-role permissions; it is not an unrestricted authentication or cross-agency bypass.
- Solo-owner approval is configuration-dependent and does not remove MFA, evidence or workflow-state requirements.
- Chat and manual render the same living policy manual. Chat is hidden from the menu when manual is available, but its direct route remains.
- Configuration is open as a screen to authenticated users; configuration changes require their own server permissions.
- The shell moves owner administration links into Owner workspace; all other groups follow the registry.

## Complete screen map

| Group                       | Screen                       | Address                            | Screen admission                                                                                            |
| --------------------------- | ---------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| My queue                    | Home                         | `/#/`                              | Every authenticated user                                                                                    |
| Casework                    | Cases                        | `/#/cases`                         | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted` |
| Linked detail/account       | Case                         | `/#/case/:caseId`                  | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted` |
| My queue                    | My tasks                     | `/#/my-tasks`                      | `case:work:assigned`                                                                                        |
| Casework                    | Extra checks before approval | `/#/pre-approval`                  | `preapproval:read`                                                                                          |
| Casework                    | Supervisory review           | `/#/review`                        | `case:clear`                                                                                                |
| Casework                    | Case board                   | `/#/board`                         | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted` |
| My queue                    | Alerts                       | `/#/alerts`                        | `alert:own` OR `alert:admin`                                                                                |
| My queue                    | Notifications                | `/#/notifications`                 | Every authenticated user                                                                                    |
| Casework                    | Letters                      | `/#/letters`                       | `letter:send` OR `letter:edit` OR `letter:approve`                                                          |
| Policy and guidance         | Policy manual                | `/#/manual (or /#/manual/:caseId)` | `case:read:assigned` OR `config:read` OR `param:propose`                                                    |
| Casework                    | Fair hearings                | `/#/hearings`                      | `hearing:manage` OR `hearing:decide`                                                                        |
| Casework                    | Language access              | `/#/language-access`               | `language:manage` OR `letter:send` OR `letter:edit` OR `letter:approve` OR `call:handle`                    |
| Casework                    | Calls                        | `/#/calls`                         | `call:handle`; flag: callCenter                                                                             |
| Casework                    | Benefits mailroom            | `/#/mailroom`                      | `mailroom:work` OR `mailroom:configure`                                                                     |
| Casework                    | Federal upload file          | `/#/transmittal`                   | `transmit:create`                                                                                           |
| Casework                    | Disputes and arbitration     | `/#/disputes`                      | `dispute:respond` OR `dispute:decide`                                                                       |
| Quality control             | QA reviews                   | `/#/qa-reviews`                    | `sample:manage`                                                                                             |
| Quality control             | QA follow-up                 | `/#/qa-follow-up`                  | `sample:manage` OR `finding:read:own` OR `finding:read:team`                                                |
| Quality control             | Document checks              | `/#/document-checks`               | `doc:requirements:approve`                                                                                  |
| Quality control             | Post-QA audits               | `/#/qa-audits`                     | `sample:manage` OR `audit:work:assigned`                                                                    |
| Quality control             | Independent assurance        | `/#/assurance`                     | `assurance:read`                                                                                            |
| Quality control             | Flagged cases                | `/#/qa-flagged`                    | `sample:manage`                                                                                             |
| Quality control             | QC summary                   | `/#/qc`                            | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted` |
| Quality control             | Timeliness                   | `/#/timeliness`                    | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted` |
| Quality control             | Payment error rate           | `/#/payment-error-rate`            | `analytics:read:state`                                                                                      |
| Quality control             | Error results                | `/#/results`                       | `analytics:read:state` OR `analytics:read:office` OR `analytics:read:unit`                                  |
| Performance and improvement | Corrective actions           | `/#/corrective-actions`            | `ca:read`                                                                                                   |
| Performance and improvement | Findings for my work         | `/#/my-findings`                   | `finding:read:own` OR `finding:read:team`                                                                   |
| Policy and guidance         | Training                     | `/#/training`                      | Every authenticated user                                                                                    |
| Performance and improvement | Reviewer reports             | `/#/reports`                       | `coaching:read:unit` OR `coaching:read:state`                                                               |
| Performance and improvement | Unit workload                | `/#/unit-workload`                 | `coaching:read:unit`                                                                                        |
| Policy and guidance         | Policy chat                  | `/#/chat`                          | Every authenticated user; flag: policyChat                                                                  |
| Policy and guidance         | Rules and sources            | `/#/rules`                         | Every authenticated user                                                                                    |
| Policy and guidance         | How it works                 | `/#/how-it-works`                  | Every authenticated user                                                                                    |
| Administration              | Jurisdiction configuration   | `/#/configuration`                 | Every authenticated user                                                                                    |
| Administration              | Accounts                     | `/#/accounts`                      | `user:admin`                                                                                                |
| Administration              | Staff                        | `/#/staff`                         | `case:assign` OR `user:admin` OR `audit:read`                                                               |
| Administration              | Audit log                    | `/#/audit`                         | `audit:read`                                                                                                |
| Administration              | Eligibility system           | `/#/eligibility-system`            | `iee:read` OR `iee:configure`                                                                               |
| Administration              | Extra check list             | `/#/second-look`                   | `second_look:work` OR `second_look:read` OR `second_look:run` OR `second_look:configure`                    |
| Administration              | Access settings              | `/#/access`                        | `access:read`                                                                                               |
| Administration              | Security notices             | `/#/security-notices`              | `access:notices`                                                                                            |
| Administration              | Access reviews               | `/#/access-reviews`                | `access:notices`                                                                                            |
| Administration              | Emergency access             | `/#/emergency`                     | `breakglass:request` OR `breakglass:approve` OR `audit:read`                                                |
| Administration              | System health                | `/#/ops`                           | `ops:read` OR `ops:manage`                                                                                  |
| Linked detail/account       | My account                   | `/#/account`                       | Every authenticated user                                                                                    |

## Configuration: de

Agency: `delaware`. Environment: `test`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Extra checks before approval: `/#/pre-approval`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Independent assurance: `/#/assurance`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 21 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter

**Quality control**

- Post-QA audits: `/#/qa-audits`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Error results: `/#/results`

**Performance and improvement**

- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Letters: `/#/letters`
- Language access: `/#/language-access`

**Quality control**

- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- My account: `/#/account`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`

**Quality control**

- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

## Configuration: demo

Agency: `demo-state`. Environment: `test`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Extra checks before approval: `/#/pre-approval`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Independent assurance: `/#/assurance`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 21 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter

**Quality control**

- Post-QA audits: `/#/qa-audits`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Error results: `/#/results`

**Performance and improvement**

- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Letters: `/#/letters`
- Language access: `/#/language-access`

**Quality control**

- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- My account: `/#/account`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`

**Quality control**

- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

## Configuration: dev-keycloak

Agency: `demo-state`. Environment: `test`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Extra checks before approval: `/#/pre-approval`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Independent assurance: `/#/assurance`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 21 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter

**Quality control**

- Post-QA audits: `/#/qa-audits`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Error results: `/#/results`

**Performance and improvement**

- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Letters: `/#/letters`
- Language access: `/#/language-access`

**Quality control**

- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- My account: `/#/account`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`

**Quality control**

- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

## Configuration: training

Agency: `training-state`. Environment: `training`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Extra checks before approval: `/#/pre-approval`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Independent assurance: `/#/assurance`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 21 screen entries.

**My queue**

- Home: `/#/`
- My tasks: `/#/my-tasks`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter

**Quality control**

- Post-QA audits: `/#/qa-audits`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Supervisory review: `/#/review`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Calls: `/#/calls` — requires callCenter
- Benefits mailroom: `/#/mailroom`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Error results: `/#/results`

**Performance and improvement**

- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`
- Letters: `/#/letters`
- Fair hearings: `/#/hearings`
- Language access: `/#/language-access`
- Federal upload file: `/#/transmittal`
- Disputes and arbitration: `/#/disputes`

**Quality control**

- QA reviews: `/#/qa-reviews`
- QA follow-up: `/#/qa-follow-up`
- Document checks: `/#/document-checks`
- Post-QA audits: `/#/qa-audits`
- Flagged cases: `/#/qa-flagged`
- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Reviewer reports: `/#/reports`
- Unit workload: `/#/unit-workload`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Letters: `/#/letters`
- Language access: `/#/language-access`

**Quality control**

- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- My account: `/#/account`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- QA follow-up: `/#/qa-follow-up`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`
- Findings for my work: `/#/my-findings`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Quality control**

- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Cases: `/#/cases`
- Case board: `/#/board`

**Quality control**

- QC summary: `/#/qc`
- Timeliness: `/#/timeliness`
- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat — legacy alias; hidden in menu
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- Extra check list: `/#/second-look`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Training: `/#/training`
- Policy chat: `/#/chat` — requires policyChat
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`
