# Route inventory (16 route files, 160 endpoints)

Extracted from the code by syntax tree. Columns show what is visible inside each file only: gating applied where a router is mounted is not visible here. Full detail in route-inventory.csv.

**Totals:** 160 endpoints; 68 write endpoints; write endpoints without schema validation 23; write endpoints without audit logging 36; endpoints with no gate inside the file 39.

| File | Endpoints | In-file gates | Writes | Writes validated | Writes audited | No in-file gate |
| --- | --- | --- | --- | --- | --- | --- |
| applicantDetermination.routes.ts | 1 | requireAuth | 0 | 0 | 0 | 0 |
| callCenter.routes.ts | 7 | requireAuth; requireRole('call_center_rep','supervisor','program_admin','jurisdiction_admin') | 2 | 2 | 1 | 0 |
| caseDataContract.routes.ts | 1 | requireApiKey(JAWN_IEE_CASE_CONTRACT_SCOPE); trackApiUsage() | 1 | 1 | 0 | 0 |
| cmsAggregateReporting.routes.ts | 4 | attachExecutionContext; requireAuth; requireMinimumRole('program_admin'); requireStaff | 0 | 0 | 0 | 0 |
| ebtTheftClaim.routes.ts | 6 | requireMinimumRole('applicant'); requireMinimumRole('supervisor'); requireRole('applicant','eligibility_worker | 4 | 3 | 3 | 0 |
| healthBreakers.routes.ts | 1 | requirePlatformAdmin | 1 | 0 | 1 | 0 |
| lapseRisk.routes.ts | 1 | requireAuth; requireRole('eligibility_worker','qc_reviewer','supervisor','program_admin') | 0 | 0 | 0 | 0 |
| lifecycleFamilies.routes.ts | 1 | requireAuth; requireRole('eligibility_worker','qc_reviewer','supervisor','program_admin') | 0 | 0 | 0 | 0 |
| navigator.routes.ts | 31 | attachExecutionContext; navigatorOnBehalfRateLimiter; requireAuth; requireNavigatorPermission('navigator:view_ | 10 | 9 | 9 | 0 |
| outreach.routes.ts | 32 | applyUploadPermissions; avScanMiddleware; cleanupUploadOnFinish; requireAuth | 16 | 3 | 8 | 8 |
| qcSupervisor.routes.ts | 4 | requireRole(...QC_SUPERVISOR_ROLES) | 1 | 1 | 0 | 0 |
| racZ3Contract.routes.ts | 1 | requireApiKey(JAWN_API_RAC_Z3_CONTRACT_SCOPE); trackApiUsage() | 1 | 1 | 0 | 0 |
| researchPatterns.routes.ts | 43 | requireAuth; requireMinimumRole('eligibility_worker'); requireMinimumRole('program_admin'); requireMinimumRole | 18 | 17 | 1 | 24 |
| screener.routes.ts | 8 | requireAuth | 5 | 3 | 2 | 7 |
| workRequirement.routes.ts | 11 | attachExecutionContext; requireAuth; requireMinimumRole('applicant'); requireMinimumRole('eligibility_worker') | 6 | 3 | 6 | 0 |
| workforceIntelligence.routes.ts | 8 | requireAuth; requireMinimumRole('eligibility_worker'); requireMinimumRole('supervisor') | 3 | 2 | 1 | 0 |

## Dependencies on the rest of the core (from imports)

| Route file | Depends on |
| --- | --- |
| applicantDetermination.routes.ts | cases/determinations/schema |
| callCenter.routes.ts | cases/determinations/callCenter.service, compliance/audit/auditLog.service |
| caseDataContract.routes.ts | cases/determinations/schema, programs/snap/schema |
| ebtTheftClaim.routes.ts | cases/determinations/caseData.service, cases/determinations/ebtTheftClaim.service, compliance/audit/auditLog.service |
| healthBreakers.routes.ts | compliance/audit/auditLog.service |
| lapseRisk.routes.ts | cases/determinations/schema |
| lifecycleFamilies.routes.ts | cases/determinations/schema |
| navigator.routes.ts | cases/applications/navigator.service, cases/applications/navigatorContext.service, compliance/audit/auditLog.service, engine/hybrid/eligibilityEngine, engine/neural/documentVision.service, shared/permissions, users/auth/schema, us |
| outreach.routes.ts | cases/determinations/caseData.service, cases/determinations/caseOwnership.service, cases/determinations/changeReport.service, cases/renewals/smsRenewalOutreach.service, communications/channels/outreachContact.service, communicatio |
| qcSupervisor.routes.ts | compliance/reporting/schema, documents/pqa/index |
| researchPatterns.routes.ts | cases/applications/wizardFlowConfig.service, cases/determinations/caseEventTracking.service, cases/determinations/jurisdictionRouting.service, cases/determinations/schema, compliance/audit/auditLog.service, engine/hybrid/multiProg |
| screener.routes.ts | cases/applications/screener.service, compliance/audit/auditLog.service, engine/policy/adapters, engine/policy/ccdfLimitLookup.service, engine/policy/regulationCache.service, engine/policy/rulesEngines, engine/z3/z3Solver.service,  |
| workRequirement.routes.ts | cases/determinations/caseData.service, cases/determinations/workRequirement.service, compliance/audit/auditLog.service, compliance/pii/piiFieldEncryption.service, programs/medicaid/medicaidWorkHours.service, shared/types/workstatu |
| workforceIntelligence.routes.ts | compliance/audit/auditLog.service, users/management/workforceIntelligence.service |

## Entry-point caveat
These routers are mounted elsewhere (the core's route registry, not supplied). Where a file has no gate, the real gate may be applied at the mount; that must be confirmed from the registry before the finding SEC-09 is closed.
