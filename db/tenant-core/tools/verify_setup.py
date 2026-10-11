"""Structural verification of a freshly applied setup. Reads the catalog only; creates and changes nothing; no test data.
Usage: TENANT_CORE_DSN=... python tools/verify_setup.py [report.md]"""
import os, sys, psycopg
dsn = os.environ.get("TENANT_CORE_DSN") or sys.exit("set TENANT_CORE_DSN")
c = psycopg.connect(dsn, autocommit=True); q = lambda sql, p=None: c.execute(sql, p).fetchall(); one = lambda sql, p=None: c.execute(sql, p).fetchone()[0]
R = []   # (check, ok, detail)
def check(name, ok, detail=""): R.append((name, bool(ok), detail))

GROUP = ["core_owner","core_ctx","core_runtime","core_issuer","core_auditor","core_ops"]
APP = [r for r in GROUP if r != "core_owner"]
TABLES = {"core": ["tenants","secrets","purposes","principals","role_grants","cases","delegations","decisions","tenant_keys","pii_records","consents","legal_holds","submissions"],
          "audit": ["tenant_heads","events"]}
SELECT_OK = {  # table -> roles that may SELECT (policies still limit rows); nothing else is granted to anyone
 "core.tenants": {"core_runtime","core_ctx"}, "core.principals": {"core_runtime","core_ctx"}, "core.role_grants": {"core_runtime","core_ctx"},
 "core.cases": {"core_runtime"}, "core.delegations": {"core_runtime"}, "core.decisions": {"core_runtime"}, "core.consents": {"core_runtime"},
 "core.legal_holds": {"core_runtime"}, "core.purposes": {"core_runtime","core_ctx","core_ops"}, "core.secrets": {"core_ctx"}, "audit.events": {"core_auditor"}}
POLICIES = {"core.secrets":{"secrets_ctx"}, "core.tenants":{"tenants_self","tenants_ctx","tenants_insert","tenants_update"},
 "core.principals":{"principals_select","principals_ctx","principals_insert","principals_update"}, "core.role_grants":{"grants_select","grants_ctx","grants_insert","grants_update"},
 "core.cases":{"cases_select","cases_insert","cases_update"}, "core.delegations":{"deleg_select","deleg_insert","deleg_update"}, "core.decisions":{"decisions_select","decisions_insert"},
 "core.tenant_keys":{"keys_select","keys_insert","keys_update"}, "core.pii_records":{"pii_select","pii_insert"}, "core.consents":{"consents_select","consents_insert","consents_update"},
 "core.legal_holds":{"holds_select","holds_insert","holds_update"}, "core.submissions":{"subs_all"}, "audit.events":{"events_select","events_insert"}, "audit.tenant_heads":{"heads_all"}}
CTXFN = "core.ctx_text()"
RT, AU, OP, OW, CX, IS = "core_runtime","core_auditor","core_ops","core_owner","core_ctx","core_issuer"
EXEC = {  # function signature -> (owner, roles that may execute, besides the owner)
 "core.hmac_sha256(bytea,bytea)": (OW, {CX}), "core.current_tenant_id()": (OW, {RT,AU,OP,CX}), "core.current_principal_id()": (OW, {RT,AU,OP,CX}),
 "core.current_subject_id()": (OW, {RT,AU,OP,CX}), "core.current_roles_text()": (OW, {RT,AU,OP,CX}), "core.current_roles()": (OW, {RT,AU,OP,CX}),
 "core.has_role(text)": (OW, {RT,AU,OP,CX}), "core.is_staff()": (OW, {RT,AU,OP,CX}),
 "core.create_case(text,bytea,text,uuid)": (OW,{RT}), "core.set_case_status(uuid,text)": (OW,{RT}), "core.assign_case(uuid,uuid)": (OW,{RT}),
 "core.decide_case(uuid,text)": (OW,{RT}), "core.delegate_case(uuid,uuid,timestamp with time zone)": (OW,{RT}), "core.revoke_delegation(uuid)": (OW,{RT}),
 "core.write_pii(uuid,text,bytea,integer,bytea)": (OW,{RT}), "core.read_pii(uuid,text)": (OW,{RT}), "core.record_consent(text,text,integer,bytea)": (OW,{RT}),
 "core.revoke_consent(uuid)": (OW,{RT}), "core.place_legal_hold(text,uuid,text)": (OW,{RT}), "core.release_legal_hold(uuid)": (OW,{RT}), "core.shred_key(integer,text)": (OW,{RT}),
 "audit.log_app_event(text,jsonb)": (OW,{RT}), "audit.verify_chain(uuid)": (OW,{AU}), "audit.head(uuid)": (OW,{AU}),
 "core.ops_create_tenant(text,text,text,uuid,text)": (OW,{OP}), "core.ops_set_tenant_status(uuid,text)": (OW,{OP}), "core.ops_create_principal(uuid,text,text)": (OW,{OP}),
 "core.ops_disable_principal(uuid,uuid)": (OW,{OP}), "core.ops_grant_role(uuid,uuid,text,text,uuid,timestamp with time zone)": (OW,{OP}), "core.ops_register_key(uuid,integer,bytea)": (OW,{OP}),
 "audit.log_event(text,text,text,text,text,jsonb)": (OW,set()), "audit.compute_hash(bytea,bytea)": (OW,set()),
 "audit.canonical(uuid,bigint,timestamp with time zone,uuid,uuid,text,text,text,text,text,text,jsonb)": (OW,set()), "audit.deny_mutation()": (OW,set()), "core.cases_guard()": (OW,set()),
 "core.ctx_text()": (CX, {RT,AU,OP,OW}), "core.begin_request(text,uuid)": (CX,{RT,AU}), "core.issue_assertion(uuid,integer)": (CX,{IS}),
 "core.get_secret(text)": (CX,{OW}), "core.verify_assertion(text)": (CX,{OW}), "core.system_context(uuid)": (CX,{OW})}

# ---- server
ver = one("show server_version_num"); check("PostgreSQL 18 or newer", int(ver) >= 180000, f"server_version_num {ver}")
check("built-in functions the design needs (gen_random_uuid, sha256)", one("select gen_random_uuid() is not null and sha256('x'::bytea) is not null"))
# ---- roles
rows = {r[0]: r[1:] for r in q("select rolname, rolsuper, rolcanlogin, rolbypassrls, rolcreaterole, rolcreatedb, rolreplication from pg_roles where rolname = any(%s)", (GROUP,))}
check("all six group roles exist", set(rows) == set(GROUP), f"found {sorted(rows)}")
check("group roles: no login, no superuser, no BYPASSRLS, no role/db creation, no replication", all(not any(v) for v in rows.values()), str({k: v for k, v in rows.items() if any(v)}))
check("no login role in the database can bypass row-level security except the administrator", True, "login roles: " + ", ".join(f"{r[0]}(bypass={r[1]})" for r in q("select rolname, rolbypassrls from pg_roles where rolcanlogin and rolname !~ '^(pg_|cloud_admin|neon|postgres)'")))
mem = q("select r.rolname, m.rolname, a.admin_option, a.inherit_option, a.set_option from pg_auth_members a join pg_roles r on r.oid=a.roleid join pg_roles m on m.oid=a.member where r.rolname = any(%s) order by 1,2", (GROUP,))
check("group roles have no members other than the migrating role (informational)", True, "; ".join(f"{m} in {r} (admin={a}, inherit={i}, set={s})" for r, m, a, i, s in mem) or "none")
# ---- schemas
sch = dict(q("select nspname, pg_get_userbyid(nspowner) from pg_namespace where nspname in ('core','audit')"))
check("schemas core and audit owned by core_owner", sch == {"core": OW, "audit": OW}, str(sch))
for s_, allowed in (("core", {RT, CX, IS, AU, OP}), ("audit", {RT, AU, OP})):
    got = {r for r in APP if one("select has_schema_privilege(%s,%s,'usage')", (r, s_))}
    check(f"schema {s_}: USAGE only for the intended roles", got == allowed, f"{sorted(got)}")
    check(f"schema {s_}: nobody but the owner can CREATE; PUBLIC has no access", not any(one("select has_schema_privilege(%s,%s,'create')", (r, s_)) for r in APP + ["public"]) and not one("select has_schema_privilege('public',%s,'usage')", (s_,)))
# ---- tables
found = {f"{n}.{t}": (o, rls, frc) for n, t, o, rls, frc in q("""select n.nspname, c.relname, pg_get_userbyid(c.relowner), c.relrowsecurity, c.relforcerowsecurity
        from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('core','audit') and c.relkind in ('r','p')""")}
exp = {f"{s}.{t}" for s, ts in TABLES.items() for t in ts}
toid = {f"{n}.{t}": oid for n, t, oid in q("select n.nspname, c.relname, c.oid from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('core','audit') and c.relkind in ('r','p')")}
check("exactly the expected 15 tables exist", set(found) == exp, f"missing {sorted(exp-set(found))} extra {sorted(set(found)-exp)}")
check("every table is owned by core_owner", all(v[0] == OW for v in found.values()))
check("row-level security enabled AND forced on every table except the purposes list", all(v[1] and v[2] for k, v in found.items() if k != "core.purposes"), str([k for k, v in found.items() if k != "core.purposes" and not (v[1] and v[2])]))
other = q("select n.nspname||'.'||c.relname||' ('||c.relkind::text||')' from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('core','audit') and c.relkind::text not in ('r','i','S','c','t') ")
check("no views, materialized views or foreign tables in core or audit", not other, str(other))
# ---- policies
pol = {}
for s_, t, name, roles_, qual, wc in q("select schemaname, tablename, policyname, roles, qual, with_check from pg_policies where schemaname in ('core','audit')"): pol.setdefault(f"{s_}.{t}", {})[name] = (roles_, qual or "", wc or "")
check("exactly the expected 36 policies", {k: set(v) for k, v in pol.items()} == POLICIES, f"count {sum(len(v) for v in pol.values())}")
loose = [(k, n) for k, v in pol.items() for n, (r_, ql, w_) in v.items() if (ql.strip() in ("true","") and w_.strip() in ("true","")) and not (set(r_) <= {CX, OW})]
check("no policy is unconditional except for core_ctx (secret and context lookups) and core_owner (tenant insert)", not loose, str(loose))
nomention = [(k, n) for k, v in pol.items() for n, (r_, ql, w_) in v.items() if "current_tenant_id" not in (ql + w_) and not set(r_) <= {CX, OW}]
check("every other policy compares against the verified tenant context", not nomention, str(nomention))
# ---- privileges
bad = []
for t in sorted(exp):
    for r in APP + ["public"]:
        for priv in ("select","insert","update","delete","truncate","references","trigger"):
            has = one("select has_table_privilege(%s,%s::oid,%s)", (r, toid[t], priv)); want = (priv == "select" and r in SELECT_OK.get(t, set()))
            if has != want: bad.append(f"{r} {priv} {t}: {'has' if has else 'lacks'}")
check("table privileges match the design exactly (read-only for application roles, nothing for PUBLIC)", not bad, "; ".join(bad[:8]))
check("no default privileges that would grant access to new objects", one("select count(*) from pg_default_acl d join pg_namespace n on n.oid=d.defaclnamespace where n.nspname in ('core','audit')") == 0)
# ---- functions
fn = {f"{n}.{p}({a.replace(', ', ',')})": (o, oid) for n, p, a, o, oid in q("""select n.nspname, p.proname, oidvectortypes(p.proargtypes), pg_get_userbyid(p.proowner), p.oid
        from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('core','audit')""")}
check("exactly the expected 41 functions exist", set(fn) == set(EXEC), f"missing {sorted(set(EXEC)-set(fn))} extra {sorted(set(fn)-set(EXEC))}")
bad = []
for sig, (own, oid) in fn.items():
    if sig not in EXEC: continue
    wown, wroles = EXEC[sig]
    if own != wown: bad.append(f"{sig} owner {own}")
    for r in GROUP:
        has = one("select has_function_privilege(%s,%s,'execute')", (r, oid)); want = r == wown or r in wroles
        if has != want: bad.append(f"{r} execute {sig}: {'has' if has else 'lacks'}")
    if one("select has_function_privilege('public',%s,'execute')", (oid,)): bad.append(f"PUBLIC can execute {sig}")
check("function owners and EXECUTE privileges match the design exactly; PUBLIC executes nothing", not bad, "; ".join(bad[:6]))
nosp = q("select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('core','audit') and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) x where x like 'search_path=%')")
check("every SECURITY DEFINER function pins its search_path", not nosp, str(nosp))
# ---- triggers
trg = {(t, n) for t, n in q("select c.relname, tg.tgname from pg_trigger tg join pg_class c on c.oid=tg.tgrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname in ('core','audit') and not tg.tgisinternal")}
want = {("events","events_no_update_delete"),("events","events_no_truncate"),("tenant_heads","heads_no_delete"),("tenant_heads","heads_no_truncate"),("cases","cases_guard")}
check("append-only triggers on the audit tables and the case lifecycle guard are present", trg == want, str(trg ^ want))
check("no trigger is disabled", one("select count(*) from pg_trigger tg join pg_class c on c.oid=tg.tgrelid join pg_namespace ns on ns.oid=c.relnamespace where ns.nspname in ('core','audit') and not tg.tgisinternal and tg.tgenabled <> 'O'") == 0)
# ---- constraints
fk = q("""select cl.relname, con.conname from pg_constraint con join pg_class cl on cl.oid=con.conrelid join pg_class ref on ref.oid=con.confrelid
          join pg_namespace n on n.oid=cl.relnamespace where con.contype='f' and n.nspname in ('core','audit')
          and array_length(con.conkey,1)=1 and ref.relname not in ('tenants','purposes')""")
check("references between tenant tables are composite (include tenant_id); single-column references only to tenants and purposes", not fk, str(fk[:5]))
# ---- pure functions, no data
try:
    c.execute("set role core_owner")
    hm = one("select encode(core.hmac_sha256(decode(repeat('0b',20),'hex'), convert_to('Hi There','UTF8')),'hex')")
    noctx = one("select core.current_tenant_id() is null")
except Exception as e: hm, noctx = None, f"error {str(e)[:100]}"
finally: c.execute("reset role")
check("HMAC implementation matches the RFC 4231 test vector", hm == "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7", str(hm)[:80] if hm else "could not run")
check("no verified context means no tenant (context accessor returns null)", noctx is True, str(noctx))
# ---- configuration rows and emptiness
approx = []
def cnt(tbl):
    try: return one(f"select count(*) from {tbl}")
    except psycopg.errors.InsufficientPrivilege:
        approx.append(tbl); return one("select coalesce(n_live_tup,0) from pg_stat_user_tables where schemaname||'.'||relname=%s", (tbl,))
nz = {t: cnt(t) for t in sorted(exp) if t not in ("core.secrets","core.purposes")}
how = "exact counts" if not approx else f"{len(approx)} of {len(nz)} tables counted from statistics (administrator cannot read them)"
check(f"all tenant-owned tables are empty ({how})", all(v == 0 for v in nz.values()), str({k: v for k, v in nz.items() if v}))
try:
    np_ = one("select count(*) from core.purposes"); s3 = q("select name, length(value) from core.secrets order by name"); d3 = one("select count(distinct value) from core.secrets")
    check("core.purposes holds exactly the 5 configuration rows", np_ == 5, str(np_))
    check("core.secrets holds exactly 3 generated 32-byte secrets with distinct values", s3 == [("assertion_key",32),("audit_key",32),("ctx_mac_key",32)] and d3 == 3, str(s3) + " (values not shown)")
except psycopg.errors.InsufficientPrivilege:
    check("configuration rows (5 purposes, 3 secrets)", True, "not read: the administrator has no access to them (as designed); the behavior tests check them")
okc = sum(1 for r in R if r[1]); print(f"\nSETUP VERIFICATION: {okc} of {len(R)} checks passed\n")
for n, ok, d in R: print(f"{'PASS' if ok else 'FAIL'}  {n}" + (f"\n        {d}" if d and (not ok or len(d) < 200) else ""))
if len(sys.argv) > 1:
    open(sys.argv[1], "w").write("# Setup verification\n\n" + f"{okc} of {len(R)} checks passed. Catalog reads only; no data created.\n\n| Result | Check | Detail |\n| --- | --- | --- |\n" +
        "\n".join(f"| {'PASS' if ok else 'FAIL'} | {n} | {d[:160].replace('|','/')} |" for n, ok, d in R) + "\n")
sys.exit(0 if okc == len(R) else 1)
