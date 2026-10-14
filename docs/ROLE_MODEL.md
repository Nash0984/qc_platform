# Role model: who may see and do what

Status: DRAFT for Graham's review. Nothing here is built or tested until he marks it. The access matrix test (`test/access.matrix.test.ts`) asserts only the rows marked **settled**.

Sources: FNS Handbook 310; 7 CFR 275.21; QC Policy Memo 16-02 (FNS-published, read 2026-10-13); QC Policy Memo 17-01 (read 2026-10-13); Delaware spec DE-1.3, DE-8.1, X-1.4; docs/AUTH_DESIGN.md. Where the sources are silent the row says **design choice**, and the choice is Graham's.

## What Memo 16-02 actually fixes

- State QC reviewers follow the same procedure on every case and report everything verified to be incorrect.
- Error review committees (QC, policy and eligibility-systems staff) "may only review individual cases for future corrective action planning after case results have been transmitted to FNS." Informal staff discussion of findings counts as committee activity.
- Reviewing error cases before transmission to soften a reviewer's findings is biased. Supervisory review of error cases for that purpose is treated the same way.
- States act on every error and variance regardless of dollar amount.
- The memo names no county or local-office role beyond the eligibility worker who receives findings for action.

Memo 17-01: states "may not restrict" federal reviewer access to state systems, certification files and QC information. Read-only roles are an option some states may build, not a requirement.

## The thirteen roles

Corrective action is not a role. It is work (`ca:read`, `ca:write`) that a state gives to whichever role does it; the shared file gives it to policy staff. Memo 16-02 names no such role and the Minnesota posting cited for it is a QC Lead Worker title.

| Role | Real-world role | Individual cases | When | Aggregates | Basis |
|---|---|---|---|---|---|
| QC reviewer | State QC reviewer (PCS I/II in Delaware) | Own assigned cases; works them | Every stage | Own workload only | Handbook 310; DE-1.3. **Settled** |
| QC supervisor | Second-party reviewer, QC lead | Their reviewers' cases plus the unassigned pool; assigns, clears, returns | Every stage | Their unit | DE-1.3; Memo 16-02. **Settled** (assign-to-own-reviewers is a design choice) |
| State QC director | Head of state QC | All cases; approves transmittal to FNS | Every stage | Statewide | 7 CFR 275.21. **Settled** |
| FNS reviewer | Federal reviewer | All cases and files | Every stage | Statewide | Memo 17-01. **Settled** that access can't be blocked; **read-only is a design choice** |
| Policy staff | Policy member of an error review committee; also plans and tracks corrective actions | Any case, statewide, read only | **Only after transmission to FNS** | Statewide, transmitted results only | Memo 16-02. **Open: confirm** |
| County staff | Local office / eligibility supervisor receiving findings | Cases from their own office, read only | **Only after transmission to FNS** | Their office, transmitted results only | Memo 16-02 (eligibility worker); X-1.4. **Open: state choice** |
| System administrator | IT / account administrator | None | Never | None | AUTH_DESIGN separation of duties. **Settled** (design) |
| Security auditor | Independent auditor | None (audit log only; no case contents) | Never | None | AUTH_DESIGN. **Design choice** |
| Security manager | The state's designated Agency IS Security Manager (7 CFR 277.18(m)(2)(ii)(H)) | None | Never | None | 277.18(m). **Added 2026-10-13.** Concurs in access changes and, with the director, approves break-glass emergency access; cannot be combined with administrator, director, reviewer, supervisor or auditor |
| Trainer | Training author | None | Never | None | Writes and publishes lessons; cannot verify a lesson, assign training or work corrective actions. Someone else checks each lesson against its cited sources before it can be published. **Design choice (Graham, 2026-10-14).** Cannot be combined with administrator, security manager or auditor |
| Eligibility supervisor (`iee_supervisor`) | Supervisor in the eligibility system | None. Sees findings on cases handled by the people the eligibility system names them manager of | **Only after transmission to FNS** | Statewide totals; corrective actions read only; training progress for their team | Memo 16-02 (findings go to eligibility staff for action). **Design choice (Graham, 2026-10-14).** Role comes from the eligibility system sign-in (group claim) or SCIM, never from an administrator |
| Eligibility worker (`iee_worker`) | Worker in the eligibility system | None. Sees findings on their own cases | **Only after transmission to FNS** | Statewide totals; corrective actions read only | Memo 16-02. **Design choice (Graham, 2026-10-14).** Same sign-in rule as the supervisor |
| Service adapter | Eligibility-system feed | Delivers case extracts; can never make or change a finding | Intake only | None | Sidecar design. **Settled** (design) |

## Eligibility staff and the trainer (built 2026-10-14)

- **Where the roles come from.** The two eligibility roles belong to the eligibility system being monitored, wherever it was bought. They arrive through that system's sign-in (OIDC or SAML group claim) or through SCIM 2.0 (RFC 7643/7644). An administrator here cannot grant them (`iee_role_from_idp`). The person's staff id comes from the `staff_id` claim (`auth.idpStaffRefClaim`) or SCIM `employeeNumber`; the office from SCIM `department`; the team link from SCIM `manager.value`.
- **How a case is tied to a worker.** The case extract carries `ewRef`, the worker's staff id. The supervisor's team is the set of users whose manager id is the supervisor's staff id. One source of truth: the eligibility system.
- **Memo 16-02 check.** Findings show only for cases already sent to FNA. The page lists cases and findings. It shows no rate, score or rank for any person, and it never shows who reviewed the case. A worker with no staff id gets a plain error, not an empty list. The Replit burnout score was not copied for this reason.
- **Tests.** `test/ieeStaff.test.ts` (scoping, transmission, manual grants refused, SCIM, trainer limits) and the exclusion pairs in `test/policy.test.ts`.
- **Open.** The JAWN IEE case-read contract (`jawn-iee.case-read.1.0.0`) carries a worker id but no supervisor id and is not yet approved on their side, so the team link rests on SCIM. A provider version with a supervisor id would be a second source and is not assumed.

## Questions this raises

1. **The transmission boundary must be a real, testable stage.** Policy staff, corrective action and county staff open nothing before it. The code has stage marks; I have not yet confirmed which stage means "transmitted to FNS".
2. **Aggregates before transmission.** Memo 16-02 treats committee discussion of findings before transmission as biased. These three roles have statewide or office analytics today. Those must show transmitted results only, or the roles break the memo. Not yet checked in code.
3. **County staff** may be findings-only rather than case access. This is a state setting; the shared base file should hold the federal default.
4. **Break-glass approval** moved from the security auditor to the security manager on 2026-10-13, so the independent auditor no longer approves what it audits. Test: the auditor is refused.
5. **FNS read-only** stays as a design choice and the policy file's duty text should say so rather than cite Memo 17-01.

## Changing who sees what (decided and built 2026-10-13)

- State access settings are editable from the product, per state, and never below the **legal floor**: federal reviewers cannot be blocked (Memo 17-01); the administrator holds no case access; committee-type roles see nothing before transmission (Memo 16-02); a reviewer cannot clear their own case.
- A change is a versioned, effective-dated record with a reason and a legal or operational basis. Grants, revocations, denials and separation-of-duties violations are audited, and if the audit entry cannot be saved the change is refused (pattern from the JAWN authorization catalog).
- **Who:** the system administrator proposes; the State QC director approves with step-up sign-in; the security manager concurs. The security auditor never approves; it is alerted and reviews afterwards, so it is not auditing its own sign-off.
- **What federal regulation says:** 7 CFR 277.18(m) requires a security program, a security plan with personnel security, a designated Agency IS Security Manager, a risk analysis when significant system changes occur, and biennial security reviews. It sets no approval workflow for role changes, and it was the only regulation read for this. 7 CFR 272.1(c) and the NIST access-control families are not yet verified.

### As built

- Table `access_changes` (in the baseline schema): one row per change, versioned when it takes effect, effective-dated, with reason, legal or operational basis and the three sign-offs.
- Legal floor in `src/policy/legalFloor.ts`. It refuses any change that restricts federal reviewers, gives the administrator, auditor or security manager case powers, gives a committee-type role case access before transmission, lets a reviewer clear, amend, assign or release, or edits the permissions that control access changes, audit and break-glass. It also reruns the configuration's own checks.
- Steps: the administrator proposes (`access:propose`); the director approves (gate HG-8, step-up); the security manager concurs (gate HG-9, step-up). Nobody signs off a change they proposed or approved. Rollback is a new proposal with the same sign-offs. The floor is checked again at each step.
- Each change and its audit entry are saved in one database transaction, so if the audit entry cannot be saved the change is refused. Refusals are audited too.
- The auditor is not alerted separately; it reads `access.*` entries in the audit trail and can read the change history (`access:read`).
- Roles in force are the State's files plus active changes in version order. A stored change that no longer passes the floor is skipped and audited, never applied.
- Page: Access settings (`#/access`), for anyone with `access:read`.
- `test/access.states.test.ts` runs the matrix against every State's merged policy.

- Read-only access to transmitted cases (built 2026-10-13): permission `case:read:transmitted`, off by default in every State. A State turns it on for policy staff or county staff through an access change. It opens a case only after it has been transmitted to FNS, never lets the role change anything, and for county staff covers their own office only. No other role may hold it.

### Still open

- Federal-reviewer read-only is still a design choice.
