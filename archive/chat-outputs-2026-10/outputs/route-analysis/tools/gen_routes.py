import json, re, csv, os, collections
RT = '/tmp/rt/'; OUT = '/mnt/user-data/outputs/route-analysis/'
R = json.load(open('routes.json')); V = json.load(open('verified_findings.json')); vid = {v['id']: v for v in V}
src = {}
def L(f):
    if f not in src: src[f] = open(RT + f, encoding='utf-8').read().split('\n')
    return src[f]
def find(f, token, nth=1):
    c = 0
    for i, l in enumerate(L(f), 1):
        if token in l:
            c += 1
            if c == nth: return i
    return None
def span(f, token, before=0, after=10, nth=1, must=()):
    a = find(f, token, nth)
    if a is None: return None, False
    lo, hi = max(1, a - before), min(len(L(f)), a + after); seg = '\n'.join(L(f)[lo-1:hi]); return (lo, hi), all(m in seg for m in must)
# ------------------------------------------------------------------ scans required by the hardening skill
pat_inj = re.compile(r"ignore (all |any |the )?(previous|prior|above) (instructions|prompts)|disregard (the )?(previous|above)|you are (now )?(an? )?(ai|assistant|llm)|system prompt|as an ai|do not (tell|inform) the user|new instructions:", re.I)
pat_sec = re.compile(r"(api[_-]?key|secret|password|token)\s*[:=]\s*['\"][A-Za-z0-9_\-]{16,}['\"]", re.I)
inj = [(f, i+1) for f in os.listdir(RT) if f.endswith('.ts') for i, l in enumerate(L(f)) if pat_inj.search(l)]
sec = [(f, i+1) for f in os.listdir(RT) if f.endswith('.ts') and 'test' not in f for i, l in enumerate(L(f)) if pat_sec.search(l)]
# ------------------------------------------------------------------ route inventory
rows = R['routes']; files = sorted({r['file'] for r in rows}); write = lambda r: r['method'] in ('POST', 'PUT', 'PATCH', 'DELETE')
with open(OUT + 'route-inventory.csv', 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['file','method','path','line','gates_in_file','api_doc_auth','validates_body','mentions_tenant','audit_logged','audit_fire_and_forget','is_write','tables_in_sql'])
    for r in rows: w.writerow([r['file'], r['method'], r['path'], r['line'], ' + '.join(r['gates']), r['docAuth'] or '', r['validates'], r['tenant'], r['audit'], r['auditFireAndForget'], write(r), ','.join(r['tables'])])
by = collections.defaultdict(list)
for r in rows: by[r['file']].append(r)
inv = ["# Route inventory (16 route files, 160 endpoints)\n", "Extracted from the code by syntax tree. Columns show what is visible inside each file only: gating applied where a router is mounted is not visible here. Full detail in route-inventory.csv.\n",
       f"**Totals:** {len(rows)} endpoints; {sum(map(write, rows))} write endpoints; write endpoints without schema validation {sum(1 for r in rows if write(r) and not r['validates'])}; write endpoints without audit logging {sum(1 for r in rows if write(r) and not r['audit'])}; endpoints with no gate inside the file {sum(1 for r in rows if not r['gates'])}.\n",
       "| File | Endpoints | In-file gates | Writes | Writes validated | Writes audited | No in-file gate |", "| --- | --- | --- | --- | --- | --- | --- |"]
for f in files:
    rs = by[f]; ws = [r for r in rs if write(r)]; top = sorted({g for r in rs for g in r['gates']})[:4]
    inv.append(f"| {f} | {len(rs)} | {'; '.join(top)[:110] or 'none'} | {len(ws)} | {sum(1 for r in ws if r['validates'])} | {sum(1 for r in ws if r['audit'])} | {sum(1 for r in rs if not r['gates'])} |")
# data dependencies (imports to services and schemas)
deps = collections.defaultdict(set)
for f, info in R['files'].items():
    for i in info['imports']:
        if i.startswith('../../'): deps[f].add(i.replace('../../', '').split('/')[0] + '/' + '/'.join(i.replace('../../', '').split('/')[1:3]))
inv += ["\n## Dependencies on the rest of the core (from imports)\n", "| Route file | Depends on |", "| --- | --- |"] + [f"| {f} | {', '.join(sorted(d))[:230]} |" for f, d in sorted(deps.items())]
inv += ["\n## Entry-point caveat", "These routers are mounted elsewhere (the core's route registry, not supplied). Where a file has no gate, the real gate may be applied at the mount; that must be confirmed from the registry before the finding SEC-09 is closed."]
open(OUT + 'ROUTE_INVENTORY.md', 'w').write('\n'.join(inv) + '\n')
# ------------------------------------------------------------------ security findings (hardening format)
def ref(f, token, nth=1, extra=8):
    a = find(f, token, nth); return f"{f}:{a}-{a+extra}" if a else f"{f}:?"
S = []
def sf(i, sev, cwe, title, loc, scenario, fix, ev): S.append(dict(id=i, sev=sev, cwe=cwe, title=title, loc=loc, scenario=scenario, fix=fix, ev=ev))
sf("SEC-01", "High", "CWE-639 (IDOR) / CWE-285", "Applicant work-requirement routes skip the ownership check for any user who has no household", ref('workRequirement.routes.ts', 'if (userHouseholds.length > 0) {', 1, 10) + "; " + ref('workRequirement.routes.ts', 'if (userHouseholds.length > 0) {', 2, 9),
   "A logged-in applicant whose account has no household calls GET /my-status/<any case id> and reads that case's work-requirement status (including whether a wage record was found and the verified hours), and POST /self-report/<any case id> to write hours onto someone else's case. An applicant who already has a household is correctly refused, so the hole is invisible in normal testing.",
   "Invert the guard: refuse unless the case belongs to one of the caller's households (and the caller's tenant); do the check in a single tenant-scoped query; add a negative test for a user with no household. Use the fail-closed pattern already present in ebtTheftClaim.routes.ts.", "EXEC (H-01a, H-01b, H-01c)")
sf("SEC-02", "High", "CWE-863 / CWE-639", "EBT theft claims: staff of any tenant can read, file and resolve claims by id; the data calls take no tenant", ref('ebtTheftClaim.routes.ts', 'getCaseTheftClaims(caseId)', 1, 2) + "; " + ref('ebtTheftClaim.routes.ts', "'/:claimId/approve'", 1, 12),
   "A worker in tenant B requests GET /api/.../42/ebt-theft-claims and receives the claims for case 42 in tenant A. Case ids are sequential integers, so enumeration is trivial. Approve, deny and mark-replaced are keyed by claim id alone.",
   "Pass the caller's tenant into every service call and filter on it; verify the case or claim belongs to that tenant before returning or changing it; add cross-tenant negative tests.", "EXEC for the read (H-02b); static for approve, deny, replace")
sf("SEC-03", "High", "CWE-639 / CWE-284", "Tenant filter silently disappears when the caller's tenant is null (CMS report, QC sampling status, QC sampling authorization)", ref('cmsAggregateReporting.routes.ts', 'tenantId ? sql`AND tenant_id', 1, 1) + "; " + ref('qcSupervisor.routes.ts', 'tenantId ? eq(qcReviews.tenantId', 1, 1) + "; " + ref('qcSupervisor.routes.ts', 'if (tenantId) {', 1, 3),
   "A staff identity with no tenant gets the community-engagement report aggregated across every tenant, and a QC supervisor with no tenant can advance ANY review to supervisor_approved by id. Depends on whether such identities exist; the code makes the null case an all-tenants case instead of a refusal.",
   "Treat a missing tenant as an error (HTTP 403) on every tenant-scoped route; do not build the filter conditionally.", "EXEC for the report (H-03c); static for QC supervisor")
sf("SEC-04", "Medium", "CWE-755 / CWE-390", "CMS community-engagement report reports success with an empty result when the database query fails", ref('cmsAggregateReporting.routes.ts', 'returning empty aggregate', 1, 4),
   "A missing table or a timeout produces HTTP 200, success=true and zero enrollees, compliant and non-compliant. A state submitting this to CMS would be submitting a clean-looking blank. The same expression also gives a start month later than the end month in January and February, which returns nothing.",
   "Return an error (HTTP 5xx) with a request id when the query fails; fix the default period arithmetic and test January and February.", "EXEC (H-03a); expression run for the date bug")
sf("SEC-05", "Medium", "CWE-345 (data authenticity) / CWE-1059", "Call center appointment confirmation and queue metrics are fabricated", ref('callCenter.routes.ts', "confirmationNumber: `APPT-", 1, 6) + "; " + ref('callCenter.routes.ts', 'callsInQueue: 0', 1, 8),
   "POST /appointments returns status 'scheduled' and a confirmation number but stores nothing; a caller leaves believing an interview is booked. GET /queue/live shows a real daily call count beside hard-coded zeros for queue depth and abandonment.",
   "Persist appointments and return the stored record, or return HTTP 501 until implemented; compute queue metrics from real data or omit them.", "EXEC (H-05a, H-05b)")
sf("SEC-06", "Medium", "CWE-639 / CWE-1068", "Lifecycle demo-family endpoint has no tenant condition and labels cases from their case number, not their state", ref('lifecycleFamilies.routes.ts', "like(cases.caseNumber, 'LC-%')", 1, 2) + "; " + ref('lifecycleFamilies.routes.ts', 'stageLabel: meta.stageLabel', 1, 1),
   "A worker sees demo-pattern cases across tenants, and a case that was denied is displayed as 'Determined Eligible - Z3 Verified' because the label comes from the last four digits of the case number. Demo data is wired into a production route.",
   "Remove the route from production builds or scope it to a demo tenant; derive labels from real case state.", "EXEC (H-06)")
sf("SEC-07", "Medium", "CWE-20", "Several routes validate the request body and then read the unvalidated body", "callCenter POST /logs and /appointments; workRequirement POST /client/:id/hours and /exemption; navigator POST submit-on-behalf, upload-on-behalf, process-document, screen-client, goals",
   "Validation passes on the schema but the handler destructures req.body, so extra or differently typed fields reach services (for example hours with no upper bound on the staff route, durationSeconds sent as a string and converted with Number()).",
   "Always read parsed.data; make schemas strict; set bounds (hours at most 744 as on the applicant route).", "Static (AST pattern; handler text read for workRequirement and callCenter)")
sf("SEC-08", "Medium", "CWE-778", "Audit failures are swallowed on sensitive actions", "12 fire-and-forget audit calls (for example callCenter POST /logs, navigator submit-on-behalf, workforce reassign); empty catch around audit in ebtTheftClaim; non-blocking audit on healthBreakers reset",
   "A case reassignment, an on-behalf submission or an operator breaker reset succeeds with no audit record when the audit write fails, and nothing alerts.",
   "Write the audit event in the same transaction as the change, or fail the action; alert on audit failure.", "Static")
sf("SEC-09", "Needs evidence", "CWE-306 (if truly ungated)", "Routes with no gate inside the file: navigator goals, peers, KPIs, sessions, exports, county assignments (7 routes); outreach (8); research patterns (24); screener (7, intentionally public)", "see route-inventory.csv",
   "If the router is not gated where it is mounted, anyone could read case-pattern and navigator data or write navigator goals. The screener's public routes are deliberate; its saved-session routes are paused with HTTP 403 pending an authorization review, which its own tests assert.",
   "Confirm the mount-level gate from the route registry for each router and add an in-file default-deny so a missing mount gate cannot expose a router.", "Static; mount configuration not supplied")
good = ["caseDataContract.routes.ts: API key with scope, an approval flag, version and provenance headers, a check that the requested tenant equals the key's tenant, and a tenant filter on each query (tables without a tenant column are filtered in memory by case id).", "racZ3Contract.routes.ts: approved, effective-dated rules only; a rule with no solver logic stops the request instead of being skipped.", "applicantDetermination.routes.ts: owner-scoped and tenant-scoped, returns only an allow-listed plain-language explanation.", "auth.initialAdminToken test: wrong and missing setup tokens return the same 404 body; the legacy first-user bootstrap is retired by default.", "workRequirement.routes.ts: the status response is passed through an allow-list of 23 fields.", "ebtTheftClaim.routes.ts: the applicant ownership check is fail-closed (contrast SEC-01)."]
hi = sum(1 for s in S if s['sev'] == 'High'); me = sum(1 for s in S if s['sev'] == 'Medium')
M = ["# Security findings: 20 route and test files\n", "Scope: 16 route files and 4 test files supplied on 2026-10-06 (about 400 KB). Method: syntax-tree inventory of every endpoint, then reading and running the real handlers against fake stores for the High and Medium findings. Findings supported only by a comment were dropped.\n",
     f"**Summary:** {len(S)} findings ({hi} High, {me} Medium, 1 needs mount-level evidence). 14 execution checks, all confirmed. Automated heuristics produced 15 'logs an error but answers success' candidates and 18 'tenant filter disappears' candidates; I narrowed them by reading code, and only items confirmed by reading or running appear below (for example lapseRisk was a false positive: it returns 500). The unreviewed candidates are not claimed. Secrets: {len(sec)} literal credentials found. Instruction-shaped text in source: {len(inj)}. Dependency scan: not applicable (no manifest in this batch).\n",
     "| ID | Severity | CWE | Finding | Location | Evidence |", "| --- | --- | --- | --- | --- | --- |"] + [f"| {s['id']} | {s['sev']} | {s['cwe']} | {s['title']} | `{s['loc'][:120]}` | {s['ev']} |" for s in S] + [""]
for s in S: M += [f"### {s['id']} ({s['sev']}): {s['title']}", f"- **CWE:** {s['cwe']}", f"- **Location:** {s['loc']}", f"- **Exploit scenario:** {s['scenario']}", f"- **Fix:** {s['fix']}", f"- **Evidence:** {s['ev']}", ""]
M += ["## Execution evidence (real handlers, fake stores)\n"] + [f"- {v['id']} ({'confirmed' if v['ok'] else 'NOT confirmed'}): {v['text']}" for v in V]
M += ["\n## Controls that are done well\n"] + [f"- {g}" for g in good]
M += ["\n## Not covered\n", "Navigator, outreach and research-pattern route files were inventoried but not read in depth (31, 32 and 43 endpoints). The middleware (auth, role checks), the services behind these routes and the mount registry were not supplied."]
open(OUT + 'SECURITY_FINDINGS.md', 'w').write('\n'.join(M) + '\n')
json.dump(S, open(OUT + 'tools/security-findings.json', 'w'), indent=1)
print("inventory + security written | findings:", len(S), "| secrets:", len(sec), "| injection-shaped:", len(inj))
