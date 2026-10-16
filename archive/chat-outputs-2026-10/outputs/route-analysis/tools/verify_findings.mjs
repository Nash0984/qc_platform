import { load, call } from './harness.mjs';
const results = [];
const note = (id, ok, text) => { results.push({ id, ok, text }); console.log(`${ok ? 'CONFIRMED' : 'NOT CONFIRMED'}  ${id}: ${text}`); };
const F = globalThis.__F;

// ---------- A. work-requirement applicant routes: ownership check only runs when the user already has a household
{ const calls = []; let households = []; let ownedCaseIds = [];
  const extra = [
    [/caseData\.service$/, `export const caseDataService = { getHouseholdsByPrimaryUserId: async () => globalThis.__A.households, getCasesByHouseholdIds: async () => globalThis.__A.cases };`],
    [/workRequirement\.service$/, `export const workRequirementService = { checkWorkRequirementStatus: async (caseId) => { globalThis.__A.calls.push(['status', caseId]); return { clientCaseId: caseId, isSubjectToWorkRequirement: true, currentMonthHours: 12, swicaWageRecordFound: true, swicaVerifiedHours: 80, secretInternalField: 'x' }; }, reportWorkHours: async (caseId, hours) => { globalThis.__A.calls.push(['reportHours', caseId, hours]); return { ok: true }; } }; export const ExemptionType = {}, MedicaidExemptionCategory = {}, VerificationMethod = { SELF_REPORTED: 'self' };`],
    [/piiFieldEncryption/, `export const resolveHouseholdProfilePii = () => ({ taxpayerSsn: null });`],
  ];
  const m = await load('workRequirement.routes.ts', extra); globalThis.__A = { households: [], cases: [], calls };
  const applicant = { id: 'user-no-household', role: 'applicant', tenantId: 'T1' };
  const r1 = await call(m.default, { path: '/my-status/987654', user: applicant });
  const r2 = await call(m.default, { method: 'POST', path: '/self-report/987654', user: applicant, body: { hours: 40 } });
  note('H-01a', r1.status === 200 && r1.body.success && calls.some(c => c[0] === 'status' && c[1] === '987654'), `applicant with NO household reads work-requirement status of arbitrary case 987654 -> HTTP ${r1.status}; fields returned: ${Object.keys(r1.body?.status || {}).join(', ')}`);
  note('H-01b', r2.status === 200 && calls.some(c => c[0] === 'reportHours' && c[1] === '987654'), `same applicant WRITES 40 self-reported hours onto case 987654 -> HTTP ${r2.status}`);
  globalThis.__A.households = [{ id: 1 }]; globalThis.__A.cases = [{ id: 111 }];
  const r3 = await call(m.default, { path: '/my-status/987654', user: { ...applicant, id: 'user-with-household' } });
  note('H-01c', r3.status === 403, `an applicant WITH a household is correctly refused for a case that is not theirs -> HTTP ${r3.status} (the guard works only after a household exists)`);
}
// ---------- B. EBT theft claims: ownership guard is fail-closed here, but staff reads are not tenant-scoped
{ const seen = []; const extra = [
    [/caseData\.service$/, `export const caseDataService = { getHouseholdsByPrimaryUserId: async () => [], getCasesByHouseholdIds: async () => [] };`],
    [/ebtTheftClaim\.service$/, `export const fileClaim = async () => ({}), approveClaim = async () => ({}), denyClaim = async () => ({}), markReplaced = async () => ({}), getOpenClaimsForDashboard = async () => [], getCaseTheftClaims = async (...a) => { globalThis.__B.push(a); return [{ id: 'c1', caseId: a[0], claimedAmountCents: 15000 }]; }; export class EbtClaimNotFoundError extends Error {}; export class EbtClaimAlreadyResolvedError extends Error {};`]];
  const m = await load('ebtTheftClaim.routes.ts', extra); globalThis.__B = seen;
  const noHousehold = await call(m.ebtTheftClaimCaseRouter, { path: '/42/ebt-theft-claims', user: { id: 'u1', role: 'applicant', tenantId: 'T1' } });
  const staffOtherTenant = await call(m.ebtTheftClaimCaseRouter, { path: '/42/ebt-theft-claims', user: { id: 's1', role: 'eligibility_worker', tenantId: 'TENANT-B' } });
  note('H-02a', noHousehold.status === 403, `EBT claims guard is fail-closed for an applicant with no household -> HTTP ${noHousehold.status} (the correct pattern; compare H-01)`);
  note('H-02b', staffOtherTenant.status === 200 && seen.length === 1 && seen[0].length === 1, `a worker from TENANT-B reads claims for case 42 -> HTTP ${staffOtherTenant.status}; the data call received only the case id (${JSON.stringify(seen[0])}), no tenant`);
}
// ---------- C. CMS community-engagement report: failures become a clean empty report; tenant filter disappears without a tenant
{ const queries = []; F.dbExecute = async (q) => { queries.push(q.text); throw new Error('relation does not exist'); };
  const m = await load('cmsAggregateReporting.routes.ts');
  const r = await call(m.default, { path: '/aggregate', user: { id: 'p1', role: 'program_admin', tenantId: 'T1' } });
  note('H-03a', r.status === 200 && r.body.success === true && r.body.summary.totalEnrolleesTracked === 0, `database failure -> HTTP ${r.status}, success=${r.body?.success}, tracked=${r.body?.summary?.totalEnrolleesTracked}, compliant=${r.body?.summary?.compliant} (a report that looks real but is empty)`);
  note('H-03b', r.body?.cmsImplementationDeadline === '2026-10-01' && /§4001/.test(JSON.stringify(r.body)), `report states statutory authority "${r.body?.statutoryAuthority}" and an implementation deadline of ${r.body?.cmsImplementationDeadline}`);
  queries.length = 0; F.dbExecute = async (q) => { queries.push(q.text); return { rows: [] }; };
  await call(m.default, { path: '/aggregate', user: { id: 'p1', role: 'program_admin', tenantId: 'T1' } }); const withTenant = queries.some(q => /tenant_id\s*=/.test(q));
  queries.length = 0; await call(m.default, { path: '/aggregate', user: { id: 'p2', role: 'program_admin', tenantId: null } }); const noTenant = queries.some(q => /tenant_id\s*=/.test(q));
  note('H-03c', withTenant && !noTenant, `tenant filter present with a tenant (${withTenant}); with tenantId = null the query has NO tenant condition (${!noTenant}) so it aggregates every tenant`);
}
// ---------- D. QC supervisor sampling status: calendar-year default and window measured from month start; fixed sample size of 60
{ const RealDate = Date; const fixed = new RealDate('2026-10-06T12:00:00Z').getTime();
  globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(fixed); } static now() { return fixed; } };
  const extra = [[/documents\/pqa\/index$/, `export const pqaAuditorService = { getQueueItems: async () => [] };`], [/qcPer\.schema$/, `export const qcReviews = { reviewStatus: {}, federalFiscalYear: {}, tenantId: {}, id: {} };`]];
  const m = await load('qcSupervisor.routes.ts', extra); F.dbSelect = async () => [{ reviewStatus: 'completed', cnt: 7 }];
  const r = await call(m.default, { path: '/sampling-status', user: { id: 'q1', role: 'qc_supervisor', tenantId: 'T1' } }); globalThis.Date = RealDate;
  const s = r.body?.status || {}; const endSept = new RealDate('2026-09-30T00:00:00Z'); const correct = new RealDate(endSept.getTime() + 115 * 86400000).toISOString().slice(0, 10);
  note('H-04a', s.fiscalYear === 2026, `on 2026-10-06 the default fiscal year is ${s.fiscalYear}, but federal fiscal year 2027 began on 2026-10-01`);
  note('H-04b', /Jan 24, 2027/.test(s.regulatoryDeadline || ''), `"regulatoryDeadline" = ${s.regulatoryDeadline} (first day of the current month + 115 days); 7 CFR 275.21(b)(2) counts 115 days from the END of the sample month, which for the September 2026 sample month is ${correct}`);
  note('H-04c', s.targetSampleSize === 60 && Math.abs(s.completionRate - 7 / 60) < 1e-9, `target sample size is fixed at ${s.targetSampleSize}; 7 of 60 reports ${(s.completionRate * 100).toFixed(1)}% complete; 7 CFR 275.11(b) sets annual sample sizes by caseload tier (hundreds of cases)`);
}
// ---------- E. call center: scheduling confirmation and queue metrics are fabricated
{ let inserts = 0; const extra = [[/callCenter\.service$/, `export const getCallsCountToday = async () => 37, getRepCallsToday = async () => ({ count: 0, logs: [] }), getRepCallLogs = async () => [], lookupCaseForCallCenter = async () => null, insertCallLog = async (...a) => { globalThis.__E.inserts++; return {}; }, getActiveCallScripts = async () => [];`]]; globalThis.__E = { inserts };
  const m = await load('callCenter.routes.ts', extra); const rep = { id: 'rep1', role: 'call_center_rep', tenantId: 'T1' };
  const a = await call(m.default, { method: 'POST', path: '/appointments', user: rep, body: { appointmentType: 'interview', preferredDate: '2026-11-02', preferredTime: '10:00' } });
  const q = await call(m.default, { path: '/queue/live', user: rep });
  note('H-05a', a.status === 200 && a.body?.data?.status === 'scheduled' && /^APPT-\d+$/.test(a.body?.data?.confirmationNumber || '') && globalThis.__E.inserts === 0, `POST /appointments returns status "${a.body?.data?.status}" with confirmation ${a.body?.data?.confirmationNumber} and persists nothing (inserts: ${globalThis.__E.inserts})`);
  note('H-05b', q.body?.data?.totalCallsToday === 37 && q.body.data.callsInQueue === 0 && q.body.data.agentsAvailable === 1 && q.body.data.abandonmentRateToday === 0, `GET /queue/live reports the real call count (${q.body?.data?.totalCallsToday}) next to hard-coded values: in queue ${q.body?.data?.callsInQueue}, agents available ${q.body?.data?.agentsAvailable}, abandonment ${q.body?.data?.abandonmentRateToday}`);
}
// ---------- F. lifecycle demo families: no tenant filter; stage labels come from the case number, not the case
{ F.dbSelect = async () => [ { id: 1, caseNumber: 'LC-SNAP-2026-0004', program: 'snap', status: 'denied', z3TraceId: 'z-1' }, { id: 2, caseNumber: 'LC-SNAP-2026-0007', program: 'snap', status: 'approved', tenantId: 'OTHER' } ];
  const m = await load('lifecycleFamilies.routes.ts'); const r = await call(m.default, { path: '/lifecycle-families', user: { id: 'w1', role: 'eligibility_worker', tenantId: 'T1' } }); const fam = r.body?.families || [];
  const f4 = fam.find(f => f.caseNumber === 'LC-SNAP-2026-0004');
  note('H-06', r.status === 200 && f4 && f4.status === 'denied' && /Determined Eligible/.test(f4.stageLabel) && fam.length === 2, `a case with status "${f4?.status}" is shown as "${f4?.stageLabel}"; rows from two tenants returned together (${fam.length}); the query has no tenant condition`);
}
const c = results.filter(r => r.ok).length; console.log(`\n${c} of ${results.length} findings confirmed by running the real handlers`);
import fs from 'node:fs'; fs.writeFileSync('/tmp/rt/an/verified_findings.json', JSON.stringify(results, null, 1));
