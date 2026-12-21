---
description: "Which roles the platform has, what each one may see and do, and how a jurisdiction changes access above the legal floor."
---

# Role model: who may see and do what

This page describes the roles in `settings/policy/base.json` and the code that enforces them in `server/policy/`. The tables below come from that file as it stood on December 1, 2026. If the file and this page differ, the file is right.

{% hint style="warning" %}
This page waits for the owner's decision. The old page was marked as a draft for Graham's review, and the role choices marked "design choice" in `settings/policy/base.json` are his. Read the tests listed at the end of each section for what the code proves today.
{% endhint %}

## What the rules rest on

- **FNS Handbook 310, section 154.7.** QC reviews may be discussed for future corrective action planning only after results go to the Food and Nutrition Administration (FNA, formerly FNS). They may not be examined to soften error findings before release. Handbook and policy titles keep the name FNS.
- **QC Policy Memo 16-02, "Integrity of the SNAP Quality Control System".** The `duties` text for `policy_staff`, the eligibility roles and `county_staff` in `base.json` cites it. The code keeps these roles from reading results before transmission.
- **QC Policy Memo 17-01, "Quality control procedural clarifications and Federal access to State systems".** The legal floor in `server/policy/fixed_permission_limits.ts` keeps federal reviewers from being blocked (`FEDERAL_REVIEWER_MINIMUM`).
- **7 CFR 277.18(m).** It requires a security program, a designated agency information system security manager, and biennial security reviews (Electronic Code of Federal Regulations, read October 19, 2026). It sets no approval steps for role changes.
- **7 CFR 275.21.** The `duties` text for `qc_director` cites it for transmittal.

A duty in `base.json` says "Design choice" in its `source` field when no regulation fixes it.

## The roles

The settings list 18 roles: 16 for people and 2 for services. The two tables below list every role in `settings/policy/base.json`, in the order of the file. Read the file when a row looks wrong.

### Flags and scope

| Role id                | Kind    | Flags                                   | Reads cases                                                    | Results scope |
| ---------------------- | ------- | --------------------------------------- | -------------------------------------------------------------- | ------------- |
| `software_owner`       | human   | casework                                | none                                                           | none          |
| `qc_reviewer`          | human   | casework                                | assigned cases; lower-grade reviewers in same unit (read only) | self          |
| `qc_supervisor`        | human   | casework                                | own unit and unassigned pool                                   | unit          |
| `qc_director`          | human   | casework                                | every office; own unit and unassigned pool                     | jurisdiction  |
| `policy_staff`         | human   | postTransmissionOnly                    | none                                                           | jurisdiction  |
| `trainer`              | human   | none                                    | none                                                           | none          |
| `iee_supervisor`       | human   | postTransmissionOnly, staffScoped: team | findings on own team (after transmission)                      | jurisdiction  |
| `iee_worker`           | human   | postTransmissionOnly, staffScoped: self | findings on own cases (after transmission)                     | jurisdiction  |
| `county_staff`         | human   | postTransmissionOnly, officeScoped      | none                                                           | office        |
| `call_center_staff`    | human   | postTransmissionOnly, officeScoped      | none                                                           | none          |
| `fna_reviewer`         | human   | readOnly                                | all cases                                                      | jurisdiction  |
| `system_admin`         | human   | none                                    | none                                                           | none          |
| `security_auditor`     | human   | none                                    | none                                                           | none          |
| `scan_center_transfer` | service | none                                    | none                                                           | none          |
| `service_adapter`      | service | none                                    | none                                                           | none          |
| `security_manager`     | human   | none                                    | none                                                           | none          |
| `qa_contractor`        | human   | readOnly                                | none                                                           | none          |
| `qa_vendor`            | human   | none                                    | none                                                           | none          |

The "Results scope" column comes from the `analytics:read:*` permissions. The permission ids use the word `state` for the jurisdiction scope. Those ids are code names.

What the flags mean:

- `casework`: the role works or decides cases.
- `postTransmissionOnly`: the role sees results only for cases already sent to FNA. The check is `transmitted_at` on the case, which is set when the director's transmittal moves the batch (`server/domain/cases.ts`). The analytics view for these roles counts transmitted cases only.
- `staffScoped`: `self` limits the role to the person's own cases. `team` limits it to the people the person manages. The role comes from the eligibility system sign-in or SCIM.
- `officeScoped`: the role sees its own office only.
- `readOnly`: the role writes nothing.

### Permissions

| Role id                | Permissions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `software_owner`       | `software:own`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `qc_reviewer`          | `case:read:assigned`, `case:read:grade`, `case:work:assigned`, `case:submit:assigned`, `suggestion:decide:assigned`, `exception:decide:assigned`, `doc:write:assigned`, `analytics:read:self`, `alert:own`, `letter:send`, `call:handle`, `doc:upload:assigned`, `mailroom:withdraw`, `second_look:work`, `audit:work:assigned`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `qc_supervisor`        | `case:read:unit`, `case:assign`, `case:clear`, `case:return`, `case:second_party_review`, `case:reopen`, `case:amend:unit`, `dispute:respond`, `coaching:read:unit`, `analytics:read:unit`, `hitl:queue:unit`, `alert:own`, `notify:read`, `letter:send`, `letter:approve`, `language:manage`, `hearing:manage`, `hearing:decide`, `hearing:configure`, `call:handle`, `mailroom:work`, `mailroom:withdraw`, `mailroom:reassign`, `training:manage`, `training:verify`, `case:move_stage`, `doc:verify`, `doc:upload:unit`, `doc:retention:manage`, `sample:manage`, `person:review`, `coaching:errors:unit`, `second_look:work`, `wage:load`                                                                                                                                                                                       |
| `qc_director`          | `help:propose`, `case:read:state`, `case:read:unit`, `analytics:read:state`, `transmit:approve`, `transmit:create`, `dispute:decide`, `arbitration:request`, `config:read`, `coaching:read:state`, `coaching:read:unit`, `hitl:queue:state`, `param:propose`, `alert:own`, `alert:manager`, `notify:read`, `letter:approve`, `language:manage`, `hearing:manage`, `hearing:configure`, `hearing:decide`, `training:manage`, `training:verify`, `ops:read`, `case:move_stage`, `case:second_party_review`, `regional:record`, `ca:read`, `ca:write`, `access:approve`, `access:read`, `breakglass:approve`, `doc:requirements:approve`, `doc:dispose:approve`, `doc:hold`, `doc:retention:manage`, `sample:manage`, `person:review`, `second_look:run`, `second_look:read`, `second_look:train`, `iee:load`, `iee:read`, `wage:load` |
| `policy_staff`         | `analytics:read:state`, `config:read`, `param:propose`, `letter:edit`, `training:author`, `training:verify`, `doc:requirements:edit`, `ca:read`, `ca:write`, `second_look:read`, `iee:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `trainer`              | `training:author`, `training:manage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `iee_supervisor`       | `ca:read`, `analytics:read:state`, `finding:read:team`, `training:progress:team`, `preapproval:read`, `preapproval:record`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `iee_worker`           | `ca:read`, `analytics:read:state`, `finding:read:own`, `preapproval:read`, `preapproval:record`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `county_staff`         | `analytics:read:office`, `ca:read`, `preapproval:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `call_center_staff`    | `preapproval:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `fna_reviewer`         | `case:read:all`, `analytics:read:state`, `second_look:read`, `iee:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `system_admin`         | `help:propose`, `user:admin`, `mailroom:configure`, `config:read`, `config:admin`, `alert:admin`, `notify:manage`, `ops:manage`, `ops:read`, `ops:release`, `access:propose`, `access:read`, `breakglass:request`, `second_look:configure`, `iee:configure`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `security_auditor`     | `audit:read`, `access:read`, `access:notices`, `audit:verify`, `ops:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `scan_center_transfer` | `intake:mailroom`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `service_adapter`      | `intake:write`, `intake:call`, `intake:wage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `security_manager`     | `audit:read`, `breakglass:approve`, `ops:read`, `access:read`, `access:notices`, `access:review`, `policy:concur`, `user:reset_sign_in`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `qa_contractor`        | `assurance:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `qa_vendor`            | `audit:work:assigned`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

Corrective action is work (`ca:read`, `ca:write`), not a role. The shared file gives `ca:write` to `policy_staff` and `qc_director`, so a plan written by one policy staff member can be approved by the State QC director (nobody approves a plan they wrote, returned to draft or submitted, because those moves can change its due date and owner). Owner decision 2026-11-09, after an in-use walkthrough found that an agency with one policy staff member could never get a plan approved.

The permission `case:read:transmitted` is held by no role in the shared file. A jurisdiction can add it through an access change (see "Changing who sees what"). It lets a `postTransmissionOnly` role read a case after transmission, never change it. For `county_staff` it covers the person's own office only. No other role may hold it.

### Roles that cannot be combined

`roleExclusions` in `settings/policy/base.json` lists role pairs that one person cannot hold together. `AuthService.setRoles` refuses a pair, whatever the source. For example:

- `security_manager` cannot be combined with `system_admin`, `qc_director`, `qc_reviewer`, `qc_supervisor` or `security_auditor`.
- `trainer` cannot be combined with `security_auditor`, `security_manager` or `system_admin`.
- `system_admin` cannot be combined with `qc_reviewer`, `qc_supervisor` or `qc_director`.

Read the file for the full list. The test is `test/policy.test.ts`.

### Separation of duties

`separationOfDuties` in `settings/policy/base.json` lists eight rules, SOD-1 to SOD-8. For example, a supervisor cannot clear a case they reviewed (SOD-1) or reopen it (SOD-8), and the person who proposes a policy parameter change cannot decide it (SOD-4). The gates that need a second-step check (`stepUp`) are in `humanGates`.

### Break-glass approval

Emergency access needs two different approvers who are not the requester. The approvers are people with `breakglass:approve`: `qc_director` and `security_manager`. The security auditor reads the audit log and does not approve what it audits. Code: `server/auth/break_glass.ts`.

## Reviewer grades and Level II reads

- **Rule.** `gradeReads` in the policy file says which grade reads which. The shared file has `{"PCS II": ["PCS I"]}`. A reviewer of grade PCS II opens every case of a PCS I reviewer who reports to the same supervisor. The reviewer role holds `case:read:grade` for this. The grade is `users.grade`, set on the Users page or the Staff page.
- **Read only.** The grade read covers the case list, the board, a case, its history, record preview, documents, household and board updates. Editing, contacts, letters, members, advancing and clearing still need the assigned reviewer or the supervisor.
- **Limits.** The read never goes upward. It never goes between two reviewers of the same grade, across units, or into the unassigned pool. Only a reviewer role may hold `case:read:grade`. `validateInvariants` in `server/config.ts` refuses any other role.
- **Tests.** `test/access.matrix.test.ts` and `test/grade_reads.test.ts`. Code: `server/policy/read_lower_grade_cases.ts`.

{% hint style="info" %}
Open question for Graham: the unit limit is a design choice. The Delaware answer (DQ-1) says Level II reviewers see "all of a Level I reviewer's work". It does not say whether that means the whole jurisdiction or one supervisor's unit. Which do you want?
{% endhint %}

Not built: a rule that Level II reviewers do not conduct client interviews, and separate Level I and Level II roles. Both grades are one reviewer role today.

## Eligibility staff and the trainer

- **Where the roles come from.** The two eligibility roles belong to the eligibility system that QC monitors. They arrive through that system's sign-in or through SCIM. An administrator cannot grant them by hand (`iee_role_from_idp`). Read [Accounts from the identity provider](PROVISIONING.md).
- **Where the facts come from.** The staff ID comes from the `staff_id` claim (`auth.idpStaffRefClaim`) or SCIM `employeeNumber`. The office comes from SCIM `department`. The team link comes from SCIM `manager.value`.
- **How a case ties to a worker.** The case extract carries `ewRef`, the worker's staff ID. A supervisor's team is the set of users whose manager ID is the supervisor's staff ID.
- **What these roles see.** Findings on cases already sent to FNA. The page shows no rate, score or rank for any person, and it never shows who reviewed the case. A worker with no staff ID gets a plain error, not an empty list.
- **Trainer.** The trainer writes lessons and cannot check a lesson, assign training or work corrective actions. Someone else checks each lesson against its sources before it is published.
- **Tests.** `test/iee_staff.test.ts` and `test/policy.test.ts`.

{% hint style="info" %}
Open question for Graham: the case-read contract with the eligibility system (`jawn-iee.case-read.1.0.0`) carries a worker ID but no supervisor ID. The old page said it was not yet approved on their side, so the team link rests on SCIM. I could not check that status from the repository. Is it still true?
{% endhint %}

## Changing who sees what

A jurisdiction edits its access settings from the product, never below the legal floor.

- **The legal floor.** Federal reviewers cannot be blocked. The administrator holds no case access. Committee-type roles see nothing before transmission. A reviewer cannot clear their own case. The code is in `server/policy/fixed_permission_limits.ts`.
- **Who signs off.** The agency administrator proposes (`access:propose`). The QC director approves with a second-step check (gate HG-8). The security manager concurs with a second-step check (gate HG-9). Nobody signs off a change they proposed or approved. The security auditor never approves.
- **Rollback.** A rollback is a new proposal with the same sign-offs.
- **What is stored.** The table `access_changes` holds one row per change. Each row is versioned, has an effective date, a reason, a legal or operational basis, and the three sign-offs.
- **Audit.** A change and its audit entry save in one database transaction. If the audit entry cannot be saved, the change is refused. Refusals are audited too.
- **Roles in force.** The jurisdiction's files plus active changes, in version order. A stored change that no longer passes the floor is skipped and audited. It is never applied.
- **Page.** Access settings (`#/access`), for anyone with `access:read`.
- **Tests.** `test/access.settings.test.ts` and `test/access.states.test.ts`. The second runs the matrix against every jurisdiction's merged policy.

The floor refuses a change that does any of these:

- Restricts federal reviewers.
- Gives the administrator, auditor or security manager case powers.
- Gives a committee-type role case access before transmission.
- Lets a reviewer clear, amend, assign or release cases.
- Edits the permissions that control access changes, audit and break-glass.

The floor also reruns the configuration checks.

## Start page and short menu

A role may set `menu` in `settings/policy/base.json`. It has two fields:

- **`start`.** The kind of start page for people in this role: `reviewer`, `manager`, `director` or `policy`. No other value is accepted (`server/config.ts`).
- **`main`.** The page keys to show first in the menu, main tasks first. The keys are the keys in `server/domain/page_registry.ts`. Every other page the person may open goes under "More". Home is not listed in `main`, because `start` names the start page.

### How it works

- **No access is granted.** `GET /api/auth/me` (`server/routes/auth_routes.ts`) returns `menu` beside `pages`. It cuts `main` down to pages the person can already open. A key the person cannot open is dropped.
- **Two roles.** The first role in the person's role order that has a `menu` decides. With no such role, `menu` is `null`.
- **Unknown keys.** A key in `main` that is not a page stops the server at start. The message names the role and the key. A key listed twice also stops the server, but the message ("main lists a page key twice", `server/config.ts`) names neither the role nor the key.
- **Dispatcher.** `Home` in `portal/pages/home.tsx` reads `menu.start` from `/api/auth/me` and shows the start page of that kind. With `menu` null it shows the Home page (`TodayHome` in the same file).
- **Menu.** `portal/lib/menu_groups.ts` builds the side menu and the Ctrl+K list. Home and the `main` pages come first with no heading. Every other page is under one group, "More", with its old group names as sub-headings. "More" opens by itself when the open page is inside it. Software-owner pages stay in "Owner workspace".
- **More pages.** Each start page ends with the list "More pages" (`portal/components/app/role_work_areas.tsx`): every page the person may open, by group. The Home page shows the same list under "Your work areas".
- **Shared parts.** Every start page opens with "Your next step" (`portal/components/app/start/next_step.tsx`; the choice is made in `portal/lib/next_step.ts`). Then come the sections of the role, then the duties of the person's roles (`portal/components/app/role_responsibilities.tsx`), then "More pages". A start page adds no permission. It reads the endpoints named below and the server limits each list.

The four roles that set a menu:

| Role id         | `start`    | `main`, in order                                                                                      |
| --------------- | ---------- | ----------------------------------------------------------------------------------------------------- |
| `qc_reviewer`   | `reviewer` | `my-tasks`, `cases`, `letters`                                                                        |
| `qc_supervisor` | `manager`  | `cases`, `board`, `review`, `unit-workload`, `alerts`                                                 |
| `qc_director`   | `director` | `payment-error-rate`, `results`, `corrective-actions`, `transmittal`, `cases`                         |
| `policy_staff`  | `policy`   | `rules`, `manual`, `chat` (`chat` shows only while the policy chat setting is on, `flag: policyChat`) |

### Reviewer (`qc_reviewer`)

- **Start page.** "Your next step", then "My cases": the reviewer's own open cases, earliest due date first, 10 at most with a "more cases not shown" line, three counts (open, due soon, late), and a "Returned" chip with the supervisor's comment on a returned case.
- **Reads.** `GET /api/cases` (`case:read:assigned`), `GET /api/my-tasks` (`case:work:assigned`), `GET /api/how-it-works` (any signed-in user). With the permission only: `GET /api/hitl` (`case:clear`) and `GET /api/rule-changes?status=proposed` (`config:read` or `param:propose`). A reviewer holds neither by default.
- **Code.** `portal/components/app/start/reviewer_start.tsx`, `portal/components/app/start/case_row.tsx`, `portal/lib/reviewer_start.ts`.
- **Tests.** `test/reviewer_start.test.ts`; in the browser `test/start_reviewer_ui.browser.ts` (`npm run test:reviewer-ui`).

| Main page             | Opens with                                       | Reads                                                                                                                                          | Code                        |
| --------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| My tasks (`my-tasks`) | `case:work:assigned`                             | `/api/my-tasks`                                                                                                                                | `portal/pages/my_tasks.tsx` |
| Cases (`cases`)       | any case read permission                         | `/api/cases`; `/api/coaching` only with `case:assign`                                                                                          | `portal/pages/cases.tsx`    |
| Letters (`letters`)   | `letter:send`, `letter:edit` or `letter:approve` | `/api/cases`, `/api/letter-templates`, `/api/letter-batches`, `/api/letters/*`, `/api/language-access/languages`, `/api/notifications/consent` | `portal/pages/letters.tsx`  |

### Manager (`qc_supervisor`)

- **Start page.** "Your next step", then "Unit work": the unit's open cases in the groups "Unassigned", "Assigned" and "Returned", earliest due date first, 5 per group with a "more cases not shown" line, and three counts (open, due soon, late). The open count equals the three groups plus the cases at supervisory review. Then, with `case:clear`, "Waiting for supervisory review".
- **Shared pool.** "Unassigned" is the pool of cases with no reviewer. `case:read:unit` includes that pool (`server/policy/permissions.ts`), so every supervisor sees the same unassigned cases. A case with no reviewer shows no stage name.
- **Reads.** `GET /api/cases` (`case:read:unit`), `GET /api/how-it-works`. With the permission only: `GET /api/hitl` (`case:clear`) and `GET /api/rule-changes?status=proposed` (`config:read` or `param:propose`). A supervisor holds `case:clear` by default, but not `config:read` or `param:propose`. The server limits the list to the unit; the case summary has no unit field, so the page cannot filter by unit itself.
- **Code.** `portal/components/app/start/manager_start.tsx`, `portal/components/app/start/case_row.tsx`, sorting in `portal/lib/manager_start.ts` (with `portal/lib/reviewer_start.ts`).
- **Tests.** `test/manager_start.test.ts`; in the browser `test/start_manager_ui.browser.ts` (`npm run test:manager-ui`).

| Main page                       | Opens with                   | Reads                                                                                 | Code                               |
| ------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------- |
| Cases (`cases`)                 | any case read permission     | `/api/cases`; `/api/coaching` with `case:assign` (names the reviewers)                | `portal/pages/cases.tsx`           |
| Case board (`board`)            | any case read permission     | `/api/board`, `/api/board/stream` (live updates), `/api/cases/:id`                    | `portal/pages/board.tsx`           |
| Supervisory review (`review`)   | `case:clear`                 | `/api/hitl`, `/api/cases`                                                             | `portal/pages/review.tsx`          |
| Unit workload (`unit-workload`) | `coaching:read:unit`         | `/api/coaching`, `/api/cases`                                                         | `portal/pages/manage.tsx` (`Unit`) |
| Alerts (`alerts`)               | `alert:own` or `alert:admin` | `/api/alerts`, `/api/alert-rules`, `/api/alert-preferences`, `/api/config/deployment` | `portal/pages/alerts.tsx`          |

### Director (`qc_director`)

- **Start page.** In this order: "Your next step", "Payment error rate", "Error elements", "Corrective actions", "Federal upload file", the role duties, "More pages". The rate section has two numbers (the jurisdiction's own rate and the published rate), the chart "Finished reviews with an error, by month" with each month's range, and a forecast for next month. Each chart has a "Show as table" section with the same numbers.
- **Reads.** `GET /api/payment-error-rate`, `/api/reports/review-results`, `/api/reports/error-rate-forecast` and `/api/analytics` (the sections show with `analytics:read:state`), `/api/corrective-actions` (`ca:read`), `/api/transmittals` (`transmit:create`), `/api/cases` (any case read permission), `/api/rule-changes?status=proposed` (`config:read` or `param:propose`) and `/api/how-it-works`. The page asks `/api/payment-error-rate` for up to 3 earlier years when the year has no published rate.
- **Code.** `portal/components/app/start/director_start.tsx`, `portal/lib/director_start.ts`, `portal/lib/rates.ts` (fiscal year and rate words), `portal/components/app/charts/` (plain SVG charts), `portal/components/app/error_rate_forecast.tsx`.
- **Tests.** `test/director_start.test.ts`, `test/chart_colors.test.ts`; in the browser `test/start_director_ui.browser.ts` (`npm run test:director-ui`).

| Main page                                 | Opens with                                   | Reads                                                                                                                                       | Code                                   |
| ----------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Payment error rate (`payment-error-rate`) | `analytics:read:state`                       | `/api/payment-error-rate`, `/api/sample/plan`, `/api/reports/review-results`, and a scenario the person runs at `/api/cost-share/scenarios` | `portal/pages/payment_rate.tsx`        |
| Error results (`results`)                 | `analytics:read:state`, `:office` or `:unit` | `/api/analytics`                                                                                                                            | `portal/pages/manage.tsx` (`Insights`) |
| Corrective actions (`corrective-actions`) | `ca:read`                                    | `/api/corrective-actions`                                                                                                                   | `portal/pages/corrective_actions.tsx`  |
| Federal upload file (`transmittal`)       | `transmit:create`                            | `/api/transmittals`                                                                                                                         | `portal/pages/manage.tsx` (`Transmit`) |
| Cases (`cases`)                           | any case read permission                     | `/api/cases`                                                                                                                                | `portal/pages/cases.tsx`               |

### Policy staff (`policy_staff`)

- **Start page.** In this order: "Your next step", "Rules and sources", the role duties, "More pages". "Rules and sources" holds four counts: "Rules in force", "Ending soon", "No version in force" and "Rule changes waiting" (shown only with `config:read` or `param:propose`). It lists the rules in force by program, with rules that cite the Code of Federal Regulations first. It also lists the rules that end soon, the rules with no version in force, and the rule changes that wait for a decision. Policy staff cannot decide a rule change, so the next step for them is the rules that ended.
- **Reads.** `GET /api/rules` (any signed-in user), `GET /api/how-it-works`, and `GET /api/rule-changes?status=proposed` (`config:read` or `param:propose`). The counts cover the deployment's jurisdiction and the Federal rules.
- **Code.** `portal/components/app/start/policy_start.tsx`, `portal/lib/policy_start.ts`, `portal/pages/rules/rule_display.ts` (rule place and dates).
- **Tests.** `test/policy_start.test.ts`; in the browser `test/start_policy_ui.browser.ts` (`npm run test:policy-ui`).

| Main page                   | Opens with                                              | Reads                                                                                                         | Code                                                      |
| --------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Rules and sources (`rules`) | any signed-in user                                      | `/api/rules`, `/api/rule-changes`, and the rule detail, coverage and source routes of the tabs                | `portal/pages/rules.tsx`, `portal/pages/rules/`           |
| Policy manual (`manual`)    | `case:read:assigned`, `config:read` or `param:propose`  | `/api/manual/books`, `/api/manual/flags`, `/api/manual/links`                                                 | `portal/pages/manual.tsx`                                 |
| Policy chat (`chat`)        | any signed-in user, while the policy chat setting is on | the manual page with the chat panel: `/api/policy-chat/status`, `/api/policy-chat/threads`, `/api/llm/switch` | `portal/pages/manual.tsx`, `portal/pages/policy_chat.tsx` |

### Roles with no menu

The other 14 roles in `settings/policy/base.json` set no `menu`: `software_owner`, `trainer`, `iee_supervisor`, `iee_worker`, `county_staff`, `call_center_staff`, `fna_reviewer`, `system_admin`, `security_auditor`, `scan_center_transfer`, `service_adapter`, `security_manager`, `qa_contractor` and `qa_vendor`. `/api/auth/me` returns `menu: null` for them. They get:

- **The Home page** (`TodayHome` in `portal/pages/home.tsx`): "Your next step", the duties of their roles, case counts and the "Due next" list when they may read cases, the deadline panel when they hold a hearing or dispute permission, and the owner workspace for the software owner.
- **"Your work areas"**, the list of every page they may open, grouped as in the page registry.
- **The full side menu**, grouped as in the page registry, with no "More".

`scan_center_transfer` and `service_adapter` are services. They use the API and have no browser menu. No menu is invented for the other 12. Giving one of them a start page is an owner decision.

### Add a start page for another role

1. **Decide the role and the page keys.** Pick one role id from `settings/policy/base.json`. List the pages for its main tasks, using the keys in `server/domain/page_registry.ts`. Name the sections and list what each one reads. Check each endpoint and permission in the code, not in an older page.
2. **Add the kind.** Add the new value to the `start` list in `server/config.ts` (the `menu` object of the role schema) and to the `menu.start` type in `portal/lib/api.ts`.
3. **Set the menu.** Add `"menu": {"start": "<kind>", "main": [...]}` to the role in `settings/policy/base.json`. Start the server: it stops on a key that is not a page.
4. **Write the page logic.** Put sorting, counts and wording that need no browser in `portal/lib/<kind>_start.ts`, so a node test can run it. Reuse `earliestFirst` and `firstCases` from `portal/lib/reviewer_start.ts` for a list of cases.
5. **Write the component.** Add `portal/components/app/start/<kind>_start.tsx`. Open with "Your next step" (`NextStepCard`), end with `RoleResponsibilities` and `RoleWorkAreas` with `shortMenu`. Read through `useApi` and ask for an endpoint only when the person holds its permission, as the existing pages do. Write the file header from `docs/CONVENTIONS.md`, with the endpoints and permissions in `Access:`.
6. **Connect it.** Add a `case '<kind>':` to the dispatcher in `portal/pages/home.tsx`, and the import above it. A kind with no case falls through to the Home page.
7. **Write the words.** Follow `docs/COPY_STANDARD.md`. Add the section names to "Names decided" in that file. A word that more than one page uses goes in `portal/lib/terms.ts`.
8. **Write the tests.** Add `test/<kind>_start.test.ts` for the lib code, and add the role to `test/role_menu.test.ts`. Add `test/start_<kind>_ui.browser.ts` for the page in a browser.
9. **Add the scripts.** Add `test:<kind>-ui` to `package.json`, with the pattern `bash scripts/browser_tests.sh test/start_<kind>_ui.browser.ts`, and add the file to `test:all-roles-ui`. `npm run check:scripts` checks that every script names a file that exists. No CI job runs these role-specific browser scripts today; see `.handoff/backlog.md`.
10. **Update the docs.** Change this section, run `npm run docs:sitemap` and `npm run check:sitemap`, then run `npm run check:headers`, `npm run check:links` and `npm run verify`.

Tests for the menu itself: `test/role_menu.test.ts` and `test/menu_groups.test.ts`. For the shared list: `test/role_work_areas.test.ts`.

## Open decisions

{% hint style="info" %}
Open question for Graham: federal reviewer read-only access is a design choice. Memo 17-01 says jurisdictions may not restrict federal access. It does not require a read-only role. Should the duty text in `settings/policy/base.json` say so instead of citing the memo?
{% endhint %}

{% hint style="info" %}
Open question for Graham: should county staff see findings only, not case access? The old page called this a jurisdiction setting. The shared file should hold the federal default.
{% endhint %}
