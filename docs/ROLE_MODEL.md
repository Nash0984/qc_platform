---
description: 'Which roles the platform has, what each one may see and do, and how a jurisdiction changes access above the legal floor.'
---

# Role model: who may see and do what

This page describes the roles in `settings/policy/base.json` and the code that enforces them in `server/policy/`. The tables below come from that file as it stood on October 23, 2026. If the file and this page differ, the file is right.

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

The settings list 16 roles: 15 for people and 1 for a service. The tables are generated from `settings/policy/base.json`. Do not edit them by hand.

### Flags and scope

| Role id             | Kind    | Flags                                   | Reads cases                                                    | Results scope |
| ------------------- | ------- | --------------------------------------- | -------------------------------------------------------------- | ------------- |
| `qc_reviewer`       | human   | casework                                | assigned cases; lower-grade reviewers in same unit (read only) | self          |
| `qc_supervisor`     | human   | casework                                | own unit and unassigned pool                                   | unit          |
| `qc_director`       | human   | casework                                | every office; own unit and unassigned pool                     | jurisdiction  |
| `policy_staff`      | human   | postTransmissionOnly                    | none                                                           | jurisdiction  |
| `trainer`           | human   | none                                    | none                                                           | none          |
| `iee_supervisor`    | human   | postTransmissionOnly, staffScoped: team | findings on own team (after transmission)                      | jurisdiction  |
| `iee_worker`        | human   | postTransmissionOnly, staffScoped: self | findings on own cases (after transmission)                     | jurisdiction  |
| `county_staff`      | human   | postTransmissionOnly, officeScoped      | none                                                           | office        |
| `call_center_staff` | human   | postTransmissionOnly, officeScoped      | none                                                           | none          |
| `fna_reviewer`      | human   | readOnly                                | all cases                                                      | jurisdiction  |
| `system_admin`      | human   | none                                    | none                                                           | none          |
| `security_auditor`  | human   | none                                    | none                                                           | none          |
| `service_adapter`   | service | none                                    | none                                                           | none          |
| `security_manager`  | human   | none                                    | none                                                           | none          |
| `qa_contractor`     | human   | readOnly                                | none                                                           | none          |
| `qa_vendor`         | human   | none                                    | none                                                           | none          |

The "Results scope" column comes from the `analytics:read:*` permissions. The permission ids use the word `state` for the jurisdiction scope. Those ids are code names.

What the flags mean:

- `casework`: the role works or decides cases.
- `postTransmissionOnly`: the role sees results only for cases already sent to FNA. The check is `transmitted_at` on the case, which is set when the director's transmittal moves the batch (`server/domain/cases.ts`). The analytics view for these roles counts transmitted cases only.
- `staffScoped`: `self` limits the role to the person's own cases. `team` limits it to the people the person manages. The role comes from the eligibility system sign-in or SCIM.
- `officeScoped`: the role sees its own office only.
- `readOnly`: the role writes nothing.

### Permissions

| Role id             | Permissions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `qc_reviewer`       | `case:read:assigned`, `case:read:grade`, `case:work:assigned`, `case:submit:assigned`, `suggestion:decide:assigned`, `exception:decide:assigned`, `doc:write:assigned`, `analytics:read:self`, `alert:own`, `letter:send`, `call:handle`, `doc:upload:assigned`, `second_look:work`, `audit:work:assigned`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `qc_supervisor`     | `case:read:unit`, `case:assign`, `case:clear`, `case:return`, `case:second_party_review`, `case:reopen`, `case:amend:unit`, `dispute:respond`, `coaching:read:unit`, `analytics:read:unit`, `hitl:queue:unit`, `alert:own`, `notify:read`, `letter:send`, `letter:approve`, `language:manage`, `hearing:manage`, `hearing:decide`, `hearing:configure`, `call:handle`, `training:manage`, `training:verify`, `case:move_stage`, `doc:verify`, `doc:upload:unit`, `doc:retention:manage`, `sample:manage`, `person:review`, `coaching:errors:unit`, `second_look:work`, `wage:load`                                                                                                                                                                                                                             |
| `qc_director`       | `help:propose`, `case:read:state`, `case:read:unit`, `analytics:read:state`, `transmit:approve`, `transmit:create`, `dispute:decide`, `arbitration:request`, `config:read`, `coaching:read:state`, `coaching:read:unit`, `hitl:queue:state`, `param:propose`, `alert:own`, `alert:manager`, `notify:read`, `letter:approve`, `language:manage`, `hearing:manage`, `hearing:configure`, `hearing:decide`, `training:manage`, `training:verify`, `ops:read`, `case:move_stage`, `case:second_party_review`, `regional:record`, `ca:read`, `ca:write`, `access:approve`, `access:read`, `breakglass:approve`, `doc:requirements:approve`, `doc:dispose:approve`, `doc:hold`, `doc:retention:manage`, `sample:manage`, `person:review`, `second_look:run`, `second_look:read`, `iee:load`, `iee:read`, `wage:load` |
| `policy_staff`      | `analytics:read:state`, `config:read`, `param:propose`, `letter:edit`, `training:author`, `training:verify`, `doc:requirements:edit`, `ca:read`, `ca:write`, `second_look:read`, `iee:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `trainer`           | `training:author`, `training:manage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `iee_supervisor`    | `ca:read`, `analytics:read:state`, `finding:read:team`, `training:progress:team`, `preapproval:read`, `preapproval:record`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `iee_worker`        | `ca:read`, `analytics:read:state`, `finding:read:own`, `preapproval:read`, `preapproval:record`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `county_staff`      | `analytics:read:office`, `ca:read`, `preapproval:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `call_center_staff` | `preapproval:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `fna_reviewer`      | `case:read:all`, `analytics:read:state`, `second_look:read`, `iee:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `system_admin`      | `help:propose`, `user:admin`, `config:read`, `config:admin`, `alert:admin`, `notify:manage`, `ops:manage`, `ops:read`, `ops:release`, `access:propose`, `access:read`, `breakglass:request`, `second_look:configure`, `iee:configure`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `security_auditor`  | `audit:read`, `access:read`, `access:notices`, `audit:verify`, `ops:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `service_adapter`   | `intake:write`, `intake:call`, `intake:wage`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `security_manager`  | `audit:read`, `breakglass:approve`, `ops:read`, `access:read`, `access:notices`, `access:review`, `policy:concur`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `qa_contractor`     | `assurance:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `qa_vendor`         | `audit:work:assigned`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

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

- **`start`.** The kind of start page for people in this role: `director`, `manager`, `reviewer` or `policy`. No other value is accepted.
- **`main`.** The page keys to show first in the menu, main tasks first. Every other page the person may open goes under "More". The keys are the keys in `server/domain/page_registry.ts`. Home is not listed in `main`, because `start` names the start page.

Four roles set a menu today: `qc_director`, `qc_supervisor`, `qc_reviewer` and `policy_staff`. A role without `menu` keeps the full menu and Home.

- **No access is granted.** `/api/auth/me` returns `menu` beside `pages`. It cuts `main` down to pages the person can already open. A key the person cannot open is dropped.
- **Two roles.** The first role in the person's role order that has a `menu` decides. With no such role, `menu` is `null`.
- **Unknown keys.** A key in `main` that is not a page stops the server at start. The message names the role and the key.
- **Start pages built.** `reviewer` has its page: next step, "My cases" (the reviewer's open cases, returned ones flagged with the supervisor's comment) and "More pages". Code: `portal/components/app/start/reviewer_start.tsx`. `manager` has its page: next step, "Unit work" (the unit's open cases as unassigned, assigned and returned, earliest due date first, five per group with a "more cases not shown" line, and counts of open, due soon and late cases; the open count equals the three groups plus the cases at supervisory review). The unassigned group is the pool of cases with no reviewer. `case:read:unit` includes that pool (`server/policy/permissions.ts`), so every supervisor sees the same unassigned cases. A case with no reviewer shows no stage name, the cases waiting for supervisory review (with `case:clear`), responsibilities and "More pages". Code: `portal/components/app/start/manager_start.tsx`, sorting in `portal/lib/manager_start.ts`. It reads only `/api/cases`, `/api/hitl` and `/api/rule-changes`; the server limits the unit. `director` and `policy` still show the Home page until their pages land.
- **Tests.** `test/role_menu.test.ts`, `test/reviewer_start.test.ts`, `test/manager_start.test.ts`, and in the browser `test/start_reviewer_ui.browser.ts` and `test/start_manager_ui.browser.ts` (`npm run test:manager-ui`).
- **Menu.** `portal/lib/menu_groups.ts` builds the side menu and the Ctrl+K list. Home and the `main` pages come first with no heading. Every other page is under one group, "More", with its old group names as sub-headings. "More" opens by itself when the open page is inside it. Software-owner pages stay in "Owner workspace". A role without `menu` keeps the old groups. Home keeps a "More pages" list of every page the person may open.
- **Tests.** `test/role_menu.test.ts` and `test/menu_groups.test.ts`.

## Open decisions

{% hint style="info" %}
Open question for Graham: federal reviewer read-only access is a design choice. Memo 17-01 says jurisdictions may not restrict federal access. It does not require a read-only role. Should the duty text in `settings/policy/base.json` say so instead of citing the memo?
{% endhint %}

{% hint style="info" %}
Open question for Graham: should county staff see findings only, not case access? The old page called this a jurisdiction setting. The shared file should hold the federal default.
{% endhint %}
