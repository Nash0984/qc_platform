# QC Platform — current site map and role breakdowns

Generated from executable screen registration, the shared page registry and effective RBAC configuration. This describes **this QC Platform repository**, not sibling products or historical sandbox mockups.

Regenerate: `node --import tsx scripts/site_map.ts`. Validate without rewriting: `node --import tsx scripts/site_map.ts --check`.

Machine-readable companion: [SITE_MAP.json](SITE_MAP.json). Configuration files can extend shared roles, so each configuration is mapped separately. No individual account information is included.

## Public entry and authentication

Paths: `/`, `/sign-in`, `/benefits-glossary`. The public benefits glossary is a separate pathname and reads only its public glossary API. Staff sign-in requires authentication and application MFA; staff screen addresses use URL hashes.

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
- Global search lists nested workspace tabs and sections only when their parent page and existing permission checks allow them; the screen and its APIs remain authoritative.
- Manual-section search uses the current loaded edition and preserves that edition in the direct link. Other editions remain browsable in the manual reader.
- QA error-rate and corrections-due sections are searchable only when QA errors exist or the availability check fails; the page itself explains a failed request.

## Complete screen map

| Group                       | Screen                        | Address                            | Screen admission                                                                                                               |
| --------------------------- | ----------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| My queue                    | Home                          | `/#/`                              | Every authenticated user                                                                                                       |
| Casework                    | Cases                         | `/#/cases`                         | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted`                    |
| Linked detail/account       | Case                          | `/#/case/:caseId`                  | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted`                    |
| My queue                    | My tasks                      | `/#/my-tasks`                      | `case:work:assigned`                                                                                                           |
| Casework                    | Extra checks before approval  | `/#/pre-approval`                  | `preapproval:read`                                                                                                             |
| Casework                    | Supervisory review            | `/#/review`                        | `case:clear`                                                                                                                   |
| Casework                    | Case board                    | `/#/board`                         | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted`                    |
| My queue                    | Alerts                        | `/#/alerts`                        | `alert:own` OR `alert:admin`                                                                                                   |
| My queue                    | Notifications                 | `/#/notifications`                 | Every authenticated user                                                                                                       |
| Casework                    | Letters                       | `/#/letters`                       | `letter:send` OR `letter:edit` OR `letter:approve`                                                                             |
| Policy and guidance         | Policy manual                 | `/#/manual (or /#/manual/:caseId)` | Every authenticated user                                                                                                       |
| Casework                    | Fair hearings                 | `/#/hearings`                      | `hearing:manage` OR `hearing:decide`                                                                                           |
| Casework                    | Language access               | `/#/language-access`               | `language:manage` OR `letter:send` OR `letter:edit` OR `letter:approve` OR `call:handle`                                       |
| Casework                    | Calls                         | `/#/calls`                         | `call:handle`; flag: callCenter                                                                                                |
| Casework                    | Benefits mailroom             | `/#/mailroom`                      | `mailroom:work` OR `mailroom:configure`                                                                                        |
| Casework                    | Federal upload file           | `/#/transmittal`                   | `transmit:create`                                                                                                              |
| Casework                    | Disputes and arbitration      | `/#/disputes`                      | `dispute:respond` OR `dispute:decide`                                                                                          |
| Quality control             | QA reviews                    | `/#/qa-reviews`                    | `sample:manage`                                                                                                                |
| Quality control             | QA follow-up                  | `/#/qa-follow-up`                  | `sample:manage` OR `finding:read:own` OR `finding:read:team`                                                                   |
| Quality control             | Document checks               | `/#/document-checks`               | `doc:requirements:approve`                                                                                                     |
| Quality control             | Post-QA audits                | `/#/qa-audits`                     | `sample:manage` OR `audit:work:assigned`                                                                                       |
| Quality control             | Independent assurance         | `/#/assurance`                     | `assurance:read`                                                                                                               |
| Quality control             | Flagged cases                 | `/#/qa-flagged`                    | `sample:manage`                                                                                                                |
| Quality control             | QC summary                    | `/#/qc`                            | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted`                    |
| Quality control             | Timeliness                    | `/#/timeliness`                    | `case:read:assigned` OR `case:read:unit` OR `case:read:state` OR `case:read:all` OR `case:read:transmitted`                    |
| Quality control             | Payment error rate            | `/#/payment-error-rate`            | `analytics:read:state`                                                                                                         |
| Quality control             | Error results                 | `/#/results`                       | `analytics:read:state` OR `analytics:read:office` OR `analytics:read:unit`                                                     |
| Performance and improvement | Corrective actions            | `/#/corrective-actions`            | `ca:read`                                                                                                                      |
| Performance and improvement | Findings for my work          | `/#/my-findings`                   | `finding:read:own` OR `finding:read:team`                                                                                      |
| Policy and guidance         | Training                      | `/#/training`                      | Every authenticated user                                                                                                       |
| Performance and improvement | Reviewer reports              | `/#/reports`                       | `coaching:read:unit` OR `coaching:read:state`                                                                                  |
| Performance and improvement | Unit workload                 | `/#/unit-workload`                 | `coaching:read:unit`                                                                                                           |
| Policy and guidance         | Rules and sources             | `/#/rules`                         | Every authenticated user                                                                                                       |
| Policy and guidance         | How it works                  | `/#/how-it-works`                  | Every authenticated user                                                                                                       |
| Administration              | Jurisdiction configuration    | `/#/configuration`                 | Every authenticated user                                                                                                       |
| Administration              | Accounts                      | `/#/accounts`                      | `user:admin`                                                                                                                   |
| Administration              | Staff                         | `/#/staff`                         | `case:assign` OR `user:admin` OR `audit:read`                                                                                  |
| Administration              | Audit log                     | `/#/audit`                         | `audit:read`                                                                                                                   |
| Administration              | Eligibility system            | `/#/eligibility-system`            | `iee:read` OR `iee:configure`                                                                                                  |
| Administration              | SNAP QC Review Prioritization | `/#/second-look`                   | `second_look:work` OR `second_look:read` OR `second_look:run` OR `second_look:configure`                                       |
| Administration              | AI governance                 | `/#/ai-governance`                 | `ai_governance:read` OR `ai_governance:manage` OR `ai_governance:review` OR `ai_governance:decide` OR `ai_governance:feedback` |
| Administration              | Access settings               | `/#/access`                        | `access:read`                                                                                                                  |
| Administration              | Security notices              | `/#/security-notices`              | `access:notices`                                                                                                               |
| Administration              | Access reviews                | `/#/access-reviews`                | `access:notices`                                                                                                               |
| Administration              | Emergency access              | `/#/emergency`                     | `breakglass:request` OR `breakglass:approve` OR `audit:read`                                                                   |
| Administration              | System health                 | `/#/ops`                           | `ops:read` OR `ops:manage`                                                                                                     |
| Linked detail/account       | My account                    | `/#/account`                       | Every authenticated user                                                                                                       |

## Nested workspace destinations

These links open the named section within its parent workspace. Case sections first ask the user to choose an authorized case. Manual section results are loaded at runtime from the current manual edition.

| Parent                        | Section                                   | Address                                        | Additional permission                                         | Availability                                      |
| ----------------------------- | ----------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| Rules and sources             | Current rules                             | `/#/rules?tab=rules`                           | Parent page access                                            | Parent page and permission allow access           |
| Rules and sources             | Coverage and gaps                         | `/#/rules?tab=coverage`                        | Parent page access                                            | Parent page and permission allow access           |
| Rules and sources             | Staff source inventory                    | `/#/rules?tab=coverage&section=sources`        | `config:read`                                                 | Parent page and permission allow access           |
| Rules and sources             | Policy documents                          | `/#/rules?tab=documents`                       | `config:read` OR `param:propose`                              | Parent page and permission allow access           |
| Rules and sources             | Try a rule calculation                    | `/#/rules?tab=try`                             | Parent page access                                            | Parent page and permission allow access           |
| Rules and sources             | Proposed rule changes                     | `/#/rules?tab=changes`                         | `config:read` OR `param:propose`                              | Parent page and permission allow access           |
| Rules and sources             | Error elements                            | `/#/rules?tab=el`                              | Parent page access                                            | Parent page and permission allow access           |
| Rules and sources             | Nature of error codes                     | `/#/rules?tab=na`                              | Parent page access                                            | Parent page and permission allow access           |
| Rules and sources             | Cause of error codes                      | `/#/rules?tab=ca`                              | Parent page access                                            | Parent page and permission allow access           |
| Alerts                        | My alerts                                 | `/#/alerts?tab=inbox`                          | `alert:own`                                                   | Parent page and permission allow access           |
| Alerts                        | Alert delivery preferences                | `/#/alerts?tab=prefs`                          | `alert:own`                                                   | Parent page and permission allow access           |
| Alerts                        | Alert rules                               | `/#/alerts?tab=rules`                          | `alert:admin`                                                 | Parent page and permission allow access           |
| Document checks               | Measure document checks                   | `/#/document-checks?tab=measure`               | Parent page access                                            | Parent page and permission allow access           |
| Document checks               | Income verification settings              | `/#/document-checks?tab=income`                | Parent page access                                            | Parent page and permission allow access           |
| Document checks               | IRS and Social Security income checks     | `/#/document-checks?tab=restricted`            | Parent page access                                            | Parent page and permission allow access           |
| Document checks               | Wage data                                 | `/#/document-checks?tab=wage`                  | `wage:load`                                                   | Parent page and permission allow access           |
| Fair hearings                 | Hearings                                  | `/#/hearings?tab=hearings`                     | Parent page access                                            | Parent page and permission allow access           |
| Fair hearings                 | Hearing notices                           | `/#/hearings?tab=notices`                      | Parent page access                                            | Parent page and permission allow access           |
| Fair hearings                 | Hearing deadlines                         | `/#/hearings?tab=settings`                     | Parent page access                                            | Parent page and permission allow access           |
| Language access               | Languages and required wording            | `/#/language-access?tab=languages`             | Parent page access                                            | Parent page and permission allow access           |
| Language access               | Plain-language review                     | `/#/language-access?tab=reading`               | Parent page access                                            | Parent page and permission allow access           |
| Language access               | Interpreter requests                      | `/#/language-access?tab=interpreters`          | Parent page access                                            | Parent page and permission allow access           |
| Language access               | Language access report                    | `/#/language-access?tab=report`                | Parent page access                                            | Parent page and permission allow access           |
| Letters                       | Prepare letters                           | `/#/letters?tab=send`                          | Parent page access                                            | Parent page and permission allow access           |
| Letters                       | Mailed letters                            | `/#/letters?tab=mailed`                        | `letter:send`                                                 | Parent page and permission allow access           |
| Letters                       | Letter templates                          | `/#/letters?tab=templates`                     | Parent page access                                            | Parent page and permission allow access           |
| Letters                       | Contact permission                        | `/#/letters?tab=consent`                       | `notify:manage`                                               | Parent page and permission allow access           |
| Policy manual                 | Read and ask about policy                 | `/#/manual (or /#/manual/:caseId)?tab=read`    | Parent page access                                            | Parent page and permission allow access           |
| Policy manual                 | Policy manual flags and changes           | `/#/manual (or /#/manual/:caseId)?tab=flags`   | Parent page access                                            | Parent page and permission allow access           |
| Policy manual                 | Set up policy manual editions             | `/#/manual (or /#/manual/:caseId)?tab=setup`   | `param:propose`                                               | Parent page and permission allow access           |
| System health                 | System status                             | `/#/ops?tab=status`                            | Parent page access                                            | Parent page and permission allow access           |
| System health                 | System health targets                     | `/#/ops?tab=targets`                           | Parent page access                                            | Parent page and permission allow access           |
| System health                 | System incidents                          | `/#/ops?tab=incidents`                         | Parent page access                                            | Parent page and permission allow access           |
| System health                 | Record a system check                     | `/#/ops?tab=evidence`                          | `ops:manage`                                                  | Parent page and permission allow access           |
| System health                 | System releases                           | `/#/ops?tab=releases`                          | Parent page access                                            | Parent page and permission allow access           |
| System health                 | Check stored records for identifiers      | `/#/ops?tab=scan`                              | `ops:manage`                                                  | Parent page and permission allow access           |
| Payment error rate            | Agency payment error results              | `/#/payment-error-rate?tab=results`            | Parent page access                                            | Parent page and permission allow access           |
| Payment error rate            | Agency and Regional Office agreement      | `/#/payment-error-rate?tab=agreement`          | Parent page access                                            | Parent page and permission allow access           |
| Post-QA audits                | Post-QA audits                            | `/#/qa-audits?tab=audits`                      | Parent page access                                            | Parent page and permission allow access           |
| Post-QA audits                | How many cases to audit                   | `/#/qa-audits?tab=shares`                      | Parent page access                                            | Parent page and permission allow access           |
| Post-QA audits                | QA reviewer feedback                      | `/#/qa-audits?tab=feedback`                    | Parent page access                                            | Parent page and permission allow access           |
| QA follow-up                  | QA errors and corrections                 | `/#/qa-follow-up?tab=errors`                   | Parent page access                                            | Parent page and permission allow access           |
| QA follow-up                  | QA error causes                           | `/#/qa-follow-up?tab=causes`                   | `sample:manage`                                               | Parent page and permission allow access           |
| QA follow-up                  | QA error rates                            | `/#/qa-follow-up?tab=rates`                    | `sample:manage`                                               | QA errors exist or the error check is unavailable |
| QA follow-up                  | QA corrections due                        | `/#/qa-follow-up?tab=who`                      | `sample:manage`                                               | QA errors exist or the error check is unavailable |
| Reviewer reports              | Reviewer activity report                  | `/#/reports?tab=activity`                      | Parent page access                                            | Parent page and permission allow access           |
| Reviewer reports              | Monthly review report                     | `/#/reports?tab=monthly`                       | Parent page access                                            | Parent page and permission allow access           |
| Reviewer reports              | Error types for coaching                  | `/#/reports?tab=errors`                        | `coaching:errors:unit`                                        | Parent page and permission allow access           |
| Staff                         | Staff workload and grades                 | `/#/staff?tab=work`                            | `case:assign` OR `case:read:state` OR `user:admin`            | Parent page and permission allow access           |
| Staff                         | Who has system access                     | `/#/staff?tab=access`                          | `audit:read` OR `user:admin`                                  | Parent page and permission allow access           |
| Training                      | My training                               | `/#/training?tab=mine`                         | Parent page access                                            | Parent page and permission allow access           |
| Training                      | Training lesson library                   | `/#/training?tab=library`                      | Parent page access                                            | Parent page and permission allow access           |
| Training                      | My training badges                        | `/#/training?tab=badges`                       | Parent page access                                            | Parent page and permission allow access           |
| Training                      | My team training progress                 | `/#/training?tab=team`                         | `training:manage` OR `training:progress:team`                 | Parent page and permission allow access           |
| Training                      | Training and error trends                 | `/#/training?tab=trends`                       | `training:manage`                                             | Parent page and permission allow access           |
| Training                      | Error patterns and training               | `/#/training?tab=patterns`                     | `ca:read`                                                     | Parent page and permission allow access           |
| Training                      | Add or verify training lessons            | `/#/training?tab=create`                       | `training:author` OR `training:verify`                        | Parent page and permission allow access           |
| SNAP QC Review Prioritization | Extra check work list                     | `/#/second-look?tab=work`                      | `second_look:work` OR `second_look:read` OR `second_look:run` | Parent page and permission allow access           |
| SNAP QC Review Prioritization | Extra check settings and evidence         | `/#/second-look?tab=settings`                  | `second_look:configure` OR `second_look:read`                 | Parent page and permission allow access           |
| SNAP QC Review Prioritization | Extra check model training                | `/#/second-look?tab=training`                  | `second_look:train` OR `second_look:configure`                | Parent page and permission allow access           |
| SNAP QC Review Prioritization | Extra check model monitoring              | `/#/second-look?tab=monitoring`                | `second_look:configure` OR `second_look:read`                 | Parent page and permission allow access           |
| Independent assurance         | Assurance configuration                   | `/#/assurance?tab=configuration`               | Parent page access                                            | Parent page and permission allow access           |
| Independent assurance         | Assurance rule editions                   | `/#/assurance?tab=rules`                       | Parent page access                                            | Parent page and permission allow access           |
| Independent assurance         | Assurance tests and scans                 | `/#/assurance?tab=tests`                       | Parent page access                                            | Parent page and permission allow access           |
| Independent assurance         | Assurance change history                  | `/#/assurance?tab=changes`                     | Parent page access                                            | Parent page and permission allow access           |
| Eligibility system            | Medicaid and separate CHIP renewal review | `/#/eligibility-system?section=renewal-review` | `iee:read`                                                    | Parent page and permission allow access           |
| Case                          | Case overview                             | `/#/case/:caseId?tab=overview`                 | Parent page access                                            | Parent page and permission allow access           |
| Case                          | Case field investigation                  | `/#/case/:caseId?tab=field`                    | Parent page access                                            | Parent page and permission allow access           |
| Case                          | Case benefit computation                  | `/#/case/:caseId?tab=comp`                     | Parent page access                                            | Parent page and permission allow access           |
| Case                          | Case findings and household schedule      | `/#/case/:caseId?tab=findings`                 | Parent page access                                            | Parent page and permission allow access           |
| Case                          | Case narrative                            | `/#/case/:caseId?tab=narr`                     | Parent page access                                            | Parent page and permission allow access           |
| Case                          | Case documents and income                 | `/#/case/:caseId?tab=docs`                     | Parent page access                                            | Parent page and permission allow access           |
| Case                          | Case record preview                       | `/#/case/:caseId?tab=record`                   | Parent page access                                            | Parent page and permission allow access           |

## Configuration: de

Agency: `delaware`. Environment: `test`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries and 73 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Contact permission: `/#/letters?tab=consent`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 20 screen entries and 31 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries and 45 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries and 61 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries and 29 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries and 16 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Error patterns and training: `/#/training?tab=patterns`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries and 15 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries and 12 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries and 11 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries and 24 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries and 28 searchable nested destinations.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries and 15 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

## Configuration: demo

Agency: `demo-state`. Environment: `test`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries and 73 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Contact permission: `/#/letters?tab=consent`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 20 screen entries and 31 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries and 45 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries and 61 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries and 29 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries and 16 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Error patterns and training: `/#/training?tab=patterns`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries and 15 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries and 12 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries and 11 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries and 24 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries and 28 searchable nested destinations.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries and 15 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

## Configuration: dev-keycloak

Agency: `demo-state`. Environment: `test`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries and 73 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Contact permission: `/#/letters?tab=consent`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 20 screen entries and 31 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries and 45 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries and 61 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries and 29 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries and 16 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Error patterns and training: `/#/training?tab=patterns`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries and 15 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries and 12 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries and 11 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries and 24 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries and 28 searchable nested destinations.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries and 15 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

## Configuration: hosted-demonstration

Agency: `training-state`. Environment: `training`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries and 73 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Contact permission: `/#/letters?tab=consent`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 20 screen entries and 31 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries and 45 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries and 61 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Policy staff (`policy_staff`)

Principal kind: **human**. 16 screen entries and 29 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries and 16 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Error patterns and training: `/#/training?tab=patterns`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries and 15 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries and 12 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries and 11 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries and 24 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries and 28 searchable nested destinations.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries and 15 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

## Configuration: training

Agency: `training-state`. Environment: `training`. 18 configured roles.

### Software owner (`software_owner`)

Principal kind: **human**. 47 screen entries and 73 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Audit log: `/#/audit`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Security notices: `/#/security-notices`
- Access reviews: `/#/access-reviews`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Contact permission: `/#/letters?tab=consent`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC reviewer (`qc_reviewer`)

Principal kind: **human**. 20 screen entries and 31 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### QC supervisor (`qc_supervisor`)

Principal kind: **human**. 30 screen entries and 45 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Staff: `/#/staff`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Mailed letters: `/#/letters?tab=mailed`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- Error types for coaching: `/#/reports?tab=errors`
- Staff workload and grades: `/#/staff?tab=work`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### State QC director (`qc_director`)

Principal kind: **human**. 35 screen entries and 61 searchable nested destinations.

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
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Measure document checks: `/#/document-checks?tab=measure`
- Income verification settings: `/#/document-checks?tab=income`
- IRS and Social Security income checks: `/#/document-checks?tab=restricted`
- Wage data: `/#/document-checks?tab=wage`
- Hearings: `/#/hearings?tab=hearings`
- Hearing notices: `/#/hearings?tab=notices`
- Hearing deadlines: `/#/hearings?tab=settings`
- Languages and required wording: `/#/language-access?tab=languages`
- Plain-language review: `/#/language-access?tab=reading`
- Interpreter requests: `/#/language-access?tab=interpreters`
- Language access report: `/#/language-access?tab=report`
- Prepare letters: `/#/letters?tab=send`
- Letter templates: `/#/letters?tab=templates`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Set up policy manual editions: `/#/manual (or /#/manual/:caseId)?tab=setup`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- QA error causes: `/#/qa-follow-up?tab=causes`
- QA error rates: `/#/qa-follow-up?tab=rates`
- QA corrections due: `/#/qa-follow-up?tab=who`
- Reviewer activity report: `/#/reports?tab=activity`
- Monthly review report: `/#/reports?tab=monthly`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Error patterns and training: `/#/training?tab=patterns`
- Add or verify training lessons: `/#/training?tab=create`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Policy staff (`policy_staff`)

Principal kind: **human**. 14 screen entries and 18 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Payment error rate: `/#/payment-error-rate`
- Error results: `/#/results`

**Performance and improvement**

- Corrective actions: `/#/corrective-actions`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`

### Trainer (`trainer`)

Principal kind: **human**. 8 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Training and error trends: `/#/training?tab=trends`
- Add or verify training lessons: `/#/training?tab=create`

### Eligibility supervisor (`iee_supervisor`)

Principal kind: **human**. 14 screen entries and 16 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- My team training progress: `/#/training?tab=team`
- Error patterns and training: `/#/training?tab=patterns`

### Eligibility worker (`iee_worker`)

Principal kind: **human**. 14 screen entries and 15 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- QA errors and corrections: `/#/qa-follow-up?tab=errors`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Local office lead (`county_staff`)

Principal kind: **human**. 11 screen entries and 12 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Error patterns and training: `/#/training?tab=patterns`

### Call center staff (`call_center_staff`)

Principal kind: **human**. 9 screen entries and 11 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Casework**

- Extra checks before approval: `/#/pre-approval`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### FNA reviewer (`fna_reviewer`)

Principal kind: **human**. 17 screen entries and 24 searchable nested destinations.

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

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`

**Linked detail/account**

- Case: `/#/case/:caseId`
- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Agency payment error results: `/#/payment-error-rate?tab=results`
- Agency and Regional Office agreement: `/#/payment-error-rate?tab=agreement`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check work list: `/#/second-look?tab=work`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model monitoring: `/#/second-look?tab=monitoring`
- Medicaid and separate CHIP renewal review: `/#/eligibility-system?section=renewal-review`
- Case overview: `/#/case/:caseId?tab=overview`
- Case field investigation: `/#/case/:caseId?tab=field`
- Case benefit computation: `/#/case/:caseId?tab=comp`
- Case findings and household schedule: `/#/case/:caseId?tab=findings`
- Case narrative: `/#/case/:caseId?tab=narr`
- Case documents and income: `/#/case/:caseId?tab=docs`
- Case record preview: `/#/case/:caseId?tab=record`

### Agency administrator (`system_admin`)

Principal kind: **human**. 18 screen entries and 28 searchable nested destinations.

**My queue**

- Home: `/#/`
- Alerts: `/#/alerts`
- Notifications: `/#/notifications`

**Casework**

- Benefits mailroom: `/#/mailroom`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`
- Accounts: `/#/accounts`
- Staff: `/#/staff`
- Eligibility system: `/#/eligibility-system`
- SNAP QC Review Prioritization: `/#/second-look`
- AI governance: `/#/ai-governance`
- Access settings: `/#/access`
- Emergency access: `/#/emergency`
- System health: `/#/ops`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Staff source inventory: `/#/rules?tab=coverage&section=sources`
- Policy documents: `/#/rules?tab=documents`
- Try a rule calculation: `/#/rules?tab=try`
- Proposed rule changes: `/#/rules?tab=changes`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- My alerts: `/#/alerts?tab=inbox`
- Alert delivery preferences: `/#/alerts?tab=prefs`
- Alert rules: `/#/alerts?tab=rules`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- Record a system check: `/#/ops?tab=evidence`
- System releases: `/#/ops?tab=releases`
- Check stored records for identifiers: `/#/ops?tab=scan`
- Staff workload and grades: `/#/staff?tab=work`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Extra check settings and evidence: `/#/second-look?tab=settings`
- Extra check model training: `/#/second-look?tab=training`
- Extra check model monitoring: `/#/second-look?tab=monitoring`

### Security auditor (`security_auditor`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### Scan center transfer (`scan_center_transfer`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Service adapter (`service_adapter`)

Principal kind: **service**. 0 screen entries and 0 searchable nested destinations.

Service account: no interactive human site map. Its API abilities are listed in the JSON companion; service permissions are not human page grants.

### Security manager (`security_manager`)

Principal kind: **human**. 15 screen entries and 16 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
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

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- System status: `/#/ops?tab=status`
- System health targets: `/#/ops?tab=targets`
- System incidents: `/#/ops?tab=incidents`
- System releases: `/#/ops?tab=releases`
- Who has system access: `/#/staff?tab=access`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`

### QA contractor (`qa_contractor`)

Principal kind: **human**. 9 screen entries and 15 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Independent assurance: `/#/assurance`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
- Assurance configuration: `/#/assurance?tab=configuration`
- Assurance rule editions: `/#/assurance?tab=rules`
- Assurance tests and scans: `/#/assurance?tab=tests`
- Assurance change history: `/#/assurance?tab=changes`

### QA vendor (`qa_vendor`)

Principal kind: **human**. 9 screen entries and 14 searchable nested destinations.

**My queue**

- Home: `/#/`
- Notifications: `/#/notifications`

**Quality control**

- Post-QA audits: `/#/qa-audits`

**Policy and guidance**

- Policy manual: `/#/manual (or /#/manual/:caseId)`
- Training: `/#/training`
- Rules and sources: `/#/rules`
- How it works: `/#/how-it-works`

**Administration**

- Jurisdiction configuration: `/#/configuration`

**Linked detail/account**

- My account: `/#/account`

**Searchable workspace sections**

- Current rules: `/#/rules?tab=rules`
- Coverage and gaps: `/#/rules?tab=coverage`
- Try a rule calculation: `/#/rules?tab=try`
- Error elements: `/#/rules?tab=el`
- Nature of error codes: `/#/rules?tab=na`
- Cause of error codes: `/#/rules?tab=ca`
- Read and ask about policy: `/#/manual (or /#/manual/:caseId)?tab=read`
- Policy manual flags and changes: `/#/manual (or /#/manual/:caseId)?tab=flags`
- Post-QA audits: `/#/qa-audits?tab=audits`
- How many cases to audit: `/#/qa-audits?tab=shares`
- QA reviewer feedback: `/#/qa-audits?tab=feedback`
- My training: `/#/training?tab=mine`
- Training lesson library: `/#/training?tab=library`
- My training badges: `/#/training?tab=badges`
