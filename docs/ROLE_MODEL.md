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

## The ten roles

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
| Service adapter | Eligibility-system feed | Delivers case extracts; can never make or change a finding | Intake only | None | Sidecar design. **Settled** (design) |

## Questions this raises

1. **The transmission boundary must be a real, testable stage.** Policy staff, corrective action and county staff open nothing before it. The code has stage marks; I have not yet confirmed which stage means "transmitted to FNS".
2. **Aggregates before transmission.** Memo 16-02 treats committee discussion of findings before transmission as biased. These three roles have statewide or office analytics today. Those must show transmitted results only, or the roles break the memo. Not yet checked in code.
3. **County staff** may be findings-only rather than case access. This is a state setting; the shared base file should hold the federal default.
4. **Break-glass approval** moved from the security auditor to the security manager on 2026-10-13, so the independent auditor no longer approves what it audits. Test: the auditor is refused.
5. **FNS read-only** stays as a design choice and the policy file's duty text should say so rather than cite Memo 17-01.

## Changing who sees what (decided 2026-10-13, not yet built)

- State access settings are editable from the product, per state, and never below the **legal floor**: federal reviewers cannot be blocked (Memo 17-01); the administrator holds no case access; committee-type roles see nothing before transmission (Memo 16-02); a reviewer cannot clear their own case.
- A change is a versioned, effective-dated record with a reason and a legal or operational basis. Grants, revocations, denials and separation-of-duties violations are audited, and if the audit entry cannot be saved the change is refused (pattern from the JAWN authorization catalog).
- **Who:** the system administrator proposes; the State QC director approves with step-up sign-in; the security manager concurs. The security auditor never approves; it is alerted and reviews afterwards, so it is not auditing its own sign-off.
- **What federal regulation says:** 7 CFR 277.18(m) requires a security program, a security plan with personnel security, a designated Agency IS Security Manager, a risk analysis when significant system changes occur, and biennial security reviews. It sets no approval workflow for role changes, and it was the only regulation read for this. 7 CFR 272.1(c) and the NIST access-control families are not yet verified.
