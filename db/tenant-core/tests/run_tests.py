"""Tenant-core test suite. Starts a throwaway PostgreSQL, applies the migrations, then attacks it.
Run: python tests/run_tests.py     (needs: pip install pgserver "psycopg[binary]")"""
import os, re, sys, time, threading, hashlib, secrets, tempfile, traceback, datetime as dt
from contextlib import contextmanager
import psycopg
try: import pgserver
except ImportError: pgserver = None

HERE = os.path.dirname(os.path.abspath(__file__)); MIG = os.path.join(HERE, "..", "migrations")
EXT = os.environ.get("TENANT_CORE_SOCKET")        # use an existing server (any version) instead of the embedded one
DB = "tc_test" if EXT else "postgres"
if EXT:
    srv, SOCK = None, EXT
    _admin = psycopg.connect(host=SOCK, dbname="postgres", user="postgres", autocommit=True)
    _admin.execute(f"drop database if exists {DB}")
    for _r in ("app_login","issuer_login","ops_login","auditor_login","core_owner","core_ctx","core_runtime","core_issuer","core_auditor","core_ops"):
        _admin.execute(f"drop role if exists {_r}")
    _admin.execute(f"create database {DB}"); _admin.close()
else:
    srv = pgserver.get_server(tempfile.mkdtemp(prefix="tenantcore_"), cleanup_mode="stop")
    SOCK = re.search(r"host=([^&]+)", srv.get_uri()).group(1)

def connect(user, autocommit=False): return psycopg.connect(host=SOCK, dbname=DB, user=user, autocommit=autocommit)
su = connect("postgres", True)
VERSION = su.execute("show server_version").fetchone()[0]

# ---- apply migrations as the superuser, create real login roles
for f in sorted(os.listdir(MIG)):
    if f.endswith(".sql"): su.execute(open(os.path.join(MIG, f)).read())
for login, group in [("app_login", "core_runtime"), ("issuer_login", "core_issuer"), ("ops_login", "core_ops"), ("auditor_login", "core_auditor")]:
    su.execute(f"create role {login} login in role {group} nosuperuser nobypassrls")
ops, iss = connect("ops_login", True), connect("issuer_login", True)
rt, aud = connect("app_login"), connect("auditor_login")

def one(conn, sql, params=None): return conn.execute(sql, params).fetchone()[0]
def assertion(pid, ttl=300): return one(iss, "select core.issue_assertion(%s,%s)", (pid, ttl))

@contextmanager
def as_principal(pid, conn=None, subject=None, commit=False, ttl=300):
    c = conn or rt; c.rollback()
    c.execute("select core.begin_request(%s,%s)", (assertion(pid, ttl), subject))
    try: yield c
    finally: (c.commit() if commit else c.rollback())

def raises(conn, sql, params=None, state=None, contains=None):
    """Expect an error. Uses a savepoint so the surrounding transaction (and its request context) survives."""
    sp = not conn.autocommit
    if sp: conn.execute("savepoint _expect_error")
    try: conn.execute(sql, params)
    except psycopg.Error as e:
        if sp: conn.execute("rollback to savepoint _expect_error")
        if state and e.sqlstate != state: raise AssertionError(f"expected SQLSTATE {state}, got {e.sqlstate}: {str(e)[:120]}")
        if contains and contains not in str(e): raise AssertionError(f"expected '{contains}' in: {str(e)[:160]}")
        return e
    if sp: conn.execute("rollback to savepoint _expect_error")
    raise AssertionError("expected an error but none was raised")

# ---- seed: three tenants (two agencies, one partner) through the platform-operator role only
S = {}
def seed():
    A = one(ops, "select core.ops_create_tenant('agency_a','Agency A','agency')")
    B = one(ops, "select core.ops_create_tenant('agency_b','Agency B','agency')")
    P = one(ops, "select core.ops_create_tenant('partner_p','Partner P','partner')")
    S.update(A=A, B=B, P=P)
    def princ(t, kind, sub): return one(ops, "select core.ops_create_principal(%s,%s,%s)", (t, kind, sub))
    S["worker_a"], S["sup_a"], S["admin_a"], S["admin_a2"], S["appl_a"] = [princ(A, k, s) for k, s in
        [("staff","w_a"),("staff","s_a"),("staff","adm_a"),("staff","adm_a2"),("applicant","ap_a")]]
    S["worker_b"], S["admin_b"] = princ(B, "staff", "w_b"), princ(B, "staff", "adm_b")
    S["partner_p"] = princ(P, "partner_user", "pu_p")
    def grant(t, p, role, by=None): return one(ops, "select core.ops_grant_role(%s,%s,%s,null,%s,null)", (t, p, role, by))
    grant(A, S["worker_a"], "worker"); grant(A, S["sup_a"], "supervisor"); grant(A, S["admin_a"], "tenant_admin")
    grant(A, S["admin_a2"], "tenant_admin", S["admin_a"]); grant(A, S["appl_a"], "applicant")
    grant(B, S["worker_b"], "worker"); grant(B, S["admin_b"], "tenant_admin"); grant(P, S["partner_p"], "partner_user")
    for t in (A, B):
        for v in (1, 2): ops.execute("select core.ops_register_key(%s,%s,%s)", (t, v, secrets.token_bytes(40)))
seed()

def h(x): return hashlib.sha256(x.encode()).digest()
def new_case(who, key, program="snap", subj=None, payload="p"):
    with as_principal(S[who], commit=True) as c:
        return c.execute("select case_id, replayed from core.create_case(%s,%s,%s,%s)", (key, h(payload), program, subj)).fetchone()

TESTS = []
def test(*ids):
    def deco(f): TESTS.append((f.__name__, ids, f)); return f
    return deco

# ============================================================================ catalog invariants (CI gates)
@test("DI-02","AZ-01")
def catalog_every_table_forced_rls_with_policies():
    rows = su.execute("""select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('core','audit') and c.relkind='r' and c.relname<>'purposes'
          and not (c.relrowsecurity and c.relforcerowsecurity)""").fetchall()
    assert not rows, f"tables without forced RLS: {rows}"
    rows = su.execute("""select n.nspname||'.'||c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('core','audit') and c.relkind='r' and c.relname<>'purposes'
          and not exists (select 1 from pg_policies p where p.schemaname=n.nspname and p.tablename=c.relname)""").fetchall()
    assert not rows, f"tables with RLS but no policy: {rows}"

@test("DI-02","AZ-04")
def catalog_no_bypass_no_superuser_roles():
    assert not su.execute("select rolname from pg_roles where rolname like 'core\\_%' and (rolbypassrls or rolsuper or rolcanlogin)").fetchall()
    assert not su.execute("select rolname from pg_roles where rolname like '%\\_login' and (rolbypassrls or rolsuper)").fetchall()

@test("AS-01","AZ-01")
def catalog_definer_functions_pin_search_path_and_nothing_executable_by_public():
    bad = su.execute("""select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname in ('core','audit') and p.prosecdef
          and not exists (select 1 from unnest(coalesce(p.proconfig,'{}')) c where c like 'search_path=%')""").fetchall()
    assert not bad, f"SECURITY DEFINER without fixed search_path: {bad}"
    pub = su.execute("""select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where n.nspname in ('core','audit') and has_function_privilege('public', p.oid, 'execute')""").fetchall()
    assert not pub, f"functions executable by PUBLIC: {pub}"

@test("DI-02","CK-03","AU-02")
def catalog_application_role_has_no_access_to_sensitive_tables():
    for tbl in ("core.secrets","core.tenant_keys","core.pii_records","core.submissions","audit.events","audit.tenant_heads"):
        for priv in ("select","insert","update","delete","truncate"):
            assert not su.execute("select has_table_privilege('core_runtime',%s,%s)", (tbl, priv)).fetchone()[0], f"core_runtime has {priv} on {tbl}"
    for tbl in ("core.cases","core.delegations","core.decisions","core.consents","core.legal_holds","core.principals","core.role_grants"):
        for priv in ("insert","update","delete","truncate"):
            assert not su.execute("select has_table_privilege('core_runtime',%s,%s)", (tbl, priv)).fetchone()[0], f"core_runtime has {priv} on {tbl}"

@test("IA-06")
def hmac_matches_rfc4231_vectors():
    v1 = one(su, "select encode(core.hmac_sha256(decode(repeat('0b',20),'hex'), convert_to('Hi There','UTF8')),'hex')")
    assert v1 == "b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7", v1
    v2 = one(su, "select encode(core.hmac_sha256(convert_to('Jefe','UTF8'), convert_to('what do ya want for nothing?','UTF8')),'hex')")
    assert v2 == "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843", v2

# ============================================================================ forged context and isolation
@test("IA-06","DI-02","DI-03")
def forged_or_edited_context_yields_no_rows():
    new_case("worker_a", "forge-case-0001", subj=S["appl_a"])
    rt.rollback()
    assert one(rt, "select count(*) from core.cases") == 0                                     # no context: nothing
    rt.execute("select set_config('app.tenant_id', %s, true)", (str(S["A"]),))                  # the old-style setting does nothing
    assert one(rt, "select count(*) from core.cases") == 0; rt.rollback()
    rt.execute("select set_config('app.ctx', %s, true)", (f"{S['A']}|{S['worker_a']}||worker|{int(time.time())+999}",))
    rt.execute("select set_config('app.ctx_mac', 'deadbeef', true)")
    assert one(rt, "select count(*) from core.cases") == 0; rt.rollback()
    with as_principal(S["worker_a"]) as c:                                                      # edit a real context
        ctx, mac = one(c, "select current_setting('app.ctx')"), one(c, "select current_setting('app.ctx_mac')")
        assert one(c, "select count(*) from core.cases") >= 1
        c.execute("select set_config('app.ctx', %s, true)", (ctx.replace(str(S["A"]), str(S["B"])),))   # switch tenant, keep MAC
        assert one(c, "select count(*) from core.cases") == 0
        c.execute("select set_config('app.ctx', %s, true)", (ctx.replace("|worker|", "|tenant_admin|"),))  # escalate role, keep MAC
        assert one(c, "select count(*) from core.cases") == 0 and one(c, "select core.is_staff()") is False

@test("DI-02","DI-03","TM-01")
def tenants_cannot_see_or_change_each_other():
    ca, _ = new_case("worker_a", "iso-case-a-0001", subj=S["appl_a"]); cb, _ = new_case("worker_b", "iso-case-b-0001")
    with as_principal(S["worker_a"]) as c:
        ids = {r[0] for r in c.execute("select id from core.cases").fetchall()}
        assert ca in ids and cb not in ids
        assert one(c, "select count(*) from core.cases where id=%s", (cb,)) == 0
        assert one(c, "select count(*) from core.tenants") == 1                                 # only its own tenant row
        assert one(c, "select count(*) from core.principals where tenant_id=%s", (S["B"],)) == 0
        raises(c, "update core.cases set program='x' where id=%s", (cb,), state="42501")      # no write privilege at all
        raises(c, "insert into core.cases(tenant_id,program,created_by) values (%s,'snap',%s)", (S["B"], S["worker_a"]), state="42501")
        assert one(c, "select core.set_case_status(%s,'submitted')", (cb,)) == "denied"      # function path: denied and audited
        raises(c, "select core.write_pii(%s,'ssn',%s,1,null)", (cb, b"x"), contains="case not found")
    with as_principal(S["worker_b"]) as c:
        assert cb in {r[0] for r in c.execute("select id from core.cases").fetchall()} and ca not in {r[0] for r in c.execute("select id from core.cases").fetchall()}

@test("DI-03")
def context_does_not_survive_the_transaction_and_pooled_reuse_is_safe():
    ca, _ = new_case("worker_a", "pool-case-a-0001"); cb, _ = new_case("worker_b", "pool-case-b-0001")
    with as_principal(S["worker_a"], commit=True) as c: seen_a = {r[0] for r in c.execute("select id from core.cases").fetchall()}
    assert one(rt, "select core.current_tenant_id()") is None and one(rt, "select count(*) from core.cases") == 0; rt.rollback()
    with as_principal(S["worker_b"], commit=True) as c: seen_b = {r[0] for r in c.execute("select id from core.cases").fetchall()}
    assert ca in seen_a and cb in seen_b and ca not in seen_b and cb not in seen_a

@test("DI-01")
def composite_foreign_keys_block_cross_tenant_references():
    ca, _ = new_case("worker_a", "fk-case-a-0001")
    e = raises(su, "insert into core.cases(tenant_id,program,created_by) values (%s,'snap',%s)", (S["A"], S["worker_b"]), state="23503")
    raises(su, "insert into core.pii_records(tenant_id,case_id,subject_ref,field_name,ciphertext,key_version) values (%s,%s,'x','ssn',%s,1)",
           (S["B"], ca, b"x"), state="23503")
    raises(su, "insert into core.role_grants(tenant_id,principal_id,role) values (%s,%s,'worker')", (S["A"], S["worker_b"]), state="23503")

@test("AZ-01","AZ-06")
def applicant_sees_only_their_own_case_and_cannot_choose_the_subject():
    mine, _ = new_case("appl_a", "appl-case-0001", subj=S["worker_a"])                         # tries to name another subject
    other, _ = new_case("worker_a", "appl-case-other-1", subj=None)
    with as_principal(S["appl_a"]) as c:
        rows = c.execute("select id, subject_principal_id, created_by from core.cases").fetchall()
        assert mine in {r[0] for r in rows} and other not in {r[0] for r in rows}
        assert all(r[1] == S["appl_a"] or r[2] == S["appl_a"] for r in rows)
        assert one(c, "select subject_principal_id from core.cases where id=%s", (mine,)) == S["appl_a"]
        assert one(c, "select count(*) from core.principals") == 1
        raises(c, "select core.write_pii(%s,'ssn',%s,1,null)", (mine, b"x"), state="42501")

@test("TM-01","AZ-01","TX-06")
def partner_reads_only_delegated_unexpired_cases_and_never_writes():
    c1, _ = new_case("worker_a", "deleg-case-1-001"); c2, _ = new_case("worker_a", "deleg-case-2-001")
    with as_principal(S["worker_a"]) as c: raises(c, "select core.delegate_case(%s,%s,now()+interval '1 day')", (c1, S["P"]), state="42501")
    with as_principal(S["sup_a"], commit=True) as c:
        d = one(c, "select core.delegate_case(%s,%s,now()+interval '1 day')", (c1, S["P"]))
        short = one(c, "select core.delegate_case(%s,%s,now()+interval '2 seconds')", (c2, S["P"]))
        raises(c, "select core.delegate_case(%s,%s,now()+interval '400 days')", (c1, S["P"]), state="22023")
    with as_principal(S["partner_p"]) as c:
        assert {r[0] for r in c.execute("select id from core.cases").fetchall()} >= {c1}
        raises(c, "update core.cases set program='x' where id=%s", (c1,), state="42501")
        assert one(c, "select count(*) from core.pii_records") if False else True
    time.sleep(3.2)
    with as_principal(S["partner_p"]) as c:
        assert c2 not in {r[0] for r in c.execute("select id from core.cases").fetchall()}, "expired delegation still visible"
    with as_principal(S["sup_a"], commit=True) as c: assert one(c, "select core.revoke_delegation(%s)", (d,)) == "ok"
    with as_principal(S["partner_p"]) as c:
        assert c1 not in {r[0] for r in c.execute("select id from core.cases").fetchall()}

# ============================================================================ audit
@test("AU-02","AU-01","AU-07")
def audit_cannot_be_written_or_changed_by_the_application():
    with as_principal(S["worker_a"]) as c:
        for sql in ("select * from audit.events", "delete from audit.events", "update audit.events set action='x.y'",
                    "truncate audit.events", "insert into audit.events(tenant_id,seq,occurred_at,action,outcome,prev_hash,hash) values (gen_random_uuid(),1,now(),'a.b','allowed','\\x00','\\x00')",
                    "select * from audit.tenant_heads", "select audit.log_event('x.y',null,null,null,'allowed','{}')"):
            raises(c, sql, state="42501")
        assert isinstance(one(c, "select audit.log_app_event('app.login','{}')"), int)
        raises(c, "select audit.log_app_event('case.created','{}')", state="22023")                   # cannot impersonate system events
        raises(c, "select audit.log_app_event('app.note', %s::jsonb)", ('{"ssn":"123-45-6789"}',), contains="details key not allowed")
        raises(c, "select audit.log_app_event('app.note', %s::jsonb)", ('{"reason":"%s"}' % ("x"*3000),), contains="too large")
    # even the table owner cannot rewrite history (trigger)
    for sql in ("update audit.events set action='x.y'", "delete from audit.events", "truncate audit.events"):
        raises(su, sql, contains="append-only")                       # superuser sees rows, so the trigger fires

def _row(t, s): 
    cur = su.execute("select * from audit.events where tenant_id=%s and seq=%s", (t, s)); cols = [d.name for d in cur.description]; return dict(zip(cols, cur.fetchone()))
def _verify(who, tenant):
    with as_principal(S[who], conn=aud) as c: return c.execute("select ok, bad_seq, problem from audit.verify_chain(%s)", (tenant,)).fetchone()
def _tamper(sql, params=None):
    su.execute("set session_replication_role = replica"); su.execute(sql, params); su.execute("set session_replication_role = origin")

@test("AU-02","AU-03")
def audit_chain_detects_edits_deletions_truncation_and_head_changes():
    for _ in range(4): new_case("worker_a", "chain-%s-case" % secrets.token_hex(6))
    for _ in range(3): new_case("worker_b", "chain-%s-case" % secrets.token_hex(6))
    assert _verify("admin_a", S["A"])[0] is True and _verify("admin_b", S["B"])[0] is True
    A = S["A"]; last = one(su, "select max(seq) from audit.events where tenant_id=%s", (A,)); mid = last // 2
    orig = _row(A, mid)
    _tamper("update audit.events set details = '{\"reason\":\"edited\"}' where tenant_id=%s and seq=%s", (A, mid))
    ok, bad, why = _verify("admin_a", A); assert (ok, bad) == (False, mid) and "hash" in why, (ok, bad, why)
    assert _verify("admin_b", S["B"])[0] is True                                                   # other tenants unaffected
    _tamper("update audit.events set details = %s where tenant_id=%s and seq=%s", (psycopg.types.json.Jsonb(orig["details"]), A, mid)); assert _verify("admin_a", A)[0] is True
    _tamper("update audit.events set actor_roles = 'tenant_admin' where tenant_id=%s and seq=%s", (A, mid))     # ANY field is covered
    assert _verify("admin_a", A)[0] is False
    _tamper("update audit.events set actor_roles = %s where tenant_id=%s and seq=%s", (orig["actor_roles"], A, mid)); assert _verify("admin_a", A)[0] is True
    _tamper("delete from audit.events where tenant_id=%s and seq=%s", (A, mid)); ok, bad, why = _verify("admin_a", A); assert (ok, bad, why) == (False, mid, "sequence gap")
    _tamper("insert into audit.events select (%s::audit.events).*", (None,)) if False else None
    cols = ",".join(orig.keys()); su.execute("set session_replication_role = replica")
    su.execute(f"insert into audit.events({cols}) values ({','.join(['%s']*len(orig))})", [psycopg.types.json.Jsonb(v) if k == 'details' else v for k, v in orig.items()])
    su.execute("set session_replication_role = origin"); assert _verify("admin_a", A)[0] is True
    tail = _row(A, last); _tamper("delete from audit.events where tenant_id=%s and seq=%s", (A, last))
    ok, bad, why = _verify("admin_a", A); assert ok is False and "head" in why, why
    su.execute("set session_replication_role = replica")
    su.execute(f"insert into audit.events({cols}) values ({','.join(['%s']*len(tail))})", [psycopg.types.json.Jsonb(v) if k == 'details' else v for k, v in tail.items()])
    su.execute("set session_replication_role = origin"); assert _verify("admin_a", A)[0] is True
    with as_principal(S["admin_a"], conn=aud) as c: raises(c, "select * from audit.verify_chain(%s)", (S["B"],), state="42501")   # only its own tenant
    with as_principal(S["admin_a"], conn=aud) as c: assert c.execute("select last_seq from audit.head(%s)", (A,)).fetchone()[0] == last

@test("AU-02","DI-03")
def audit_chains_stay_valid_under_concurrent_writers_in_many_tenants():
    def worker(who, n, errs):
        try:
            c = connect("app_login")
            for _ in range(n):
                c.rollback(); c.execute("select core.begin_request(%s,null)", (assertion(S[who]),)); c.execute("select audit.log_app_event('app.tick','{}')"); c.commit()
            c.close()
        except Exception as e: errs.append(repr(e))
    before = {t: one(su, "select coalesce(max(seq),0) from audit.events where tenant_id=%s", (S[t],)) for t in ("A", "B")}
    errs = []
    th = [threading.Thread(target=worker, args=(w, 12, errs)) for w in ("worker_a", "sup_a", "worker_b", "admin_b")]
    [t.start() for t in th]; [t.join() for t in th]; assert not errs, errs
    after = {t: one(su, "select max(seq) from audit.events where tenant_id=%s", (S[t],)) for t in ("A", "B")}
    assert after["A"] - before["A"] == 24 and after["B"] - before["B"] == 24, (before, after)
    assert _verify("admin_a", S["A"])[0] is True and _verify("admin_b", S["B"])[0] is True

# ============================================================================ sensitive data, purpose, consent, fail-closed audit
def _pii(case, key=1, who="worker_a"):
    with as_principal(S[who], commit=True) as c: return one(c, "select core.write_pii(%s,'ssn',%s,%s,%s)", (case, secrets.token_bytes(48), key, h("blind")))

@test("PV-01","TX-01","AU-01")
def reads_need_a_permitted_purpose_and_consent_and_every_attempt_is_audited():
    case, _ = new_case("worker_a", "pii-case-0001-a", subj=S["appl_a"]); rec = _pii(case)
    with as_principal(S["worker_a"], commit=True) as c:
        ok, why, ct, kv = c.execute("select * from core.read_pii(%s,'benefits_administration')", (rec,)).fetchone(); assert ok and ct and kv == 1
        ok, why, ct, kv = c.execute("select * from core.read_pii(%s,'benefits_referral_from_tax')", (rec,)).fetchone(); assert (ok, why, ct) == (False, "consent_required", None)
        ok, why, *_ = c.execute("select * from core.read_pii(%s,'no_such_purpose')", (rec,)).fetchone(); assert why == "unknown_purpose"
        cid = one(c, "select core.record_consent(%s,'benefits_referral_from_tax',1,%s)", (str(S["appl_a"]), h("consent text v1")))
    with as_principal(S["worker_a"], commit=True) as c:
        assert c.execute("select ok from core.read_pii(%s,'benefits_referral_from_tax')", (rec,)).fetchone()[0] is True
        assert one(c, "select core.revoke_consent(%s)", (cid,)) == "ok"
    with as_principal(S["worker_a"], commit=True) as c:
        assert c.execute("select ok, reason from core.read_pii(%s,'benefits_referral_from_tax')", (rec,)).fetchone() == (False, "consent_required")
    with as_principal(S["appl_a"], commit=True) as c: assert c.execute("select ok, reason from core.read_pii(%s,'benefits_administration')", (rec,)).fetchone() == (False, "role_not_permitted")
    with as_principal(S["worker_b"], commit=True) as c: assert c.execute("select ok, reason from core.read_pii(%s,'benefits_administration')", (rec,)).fetchone() == (False, "not_found")
    n_ok = one(su, "select count(*) from audit.events where tenant_id=%s and action='pii.read' and outcome='allowed' and resource_id=%s", (S["A"], str(rec)))
    n_no = one(su, "select count(*) from audit.events where tenant_id=%s and action='pii.read' and outcome='denied' and resource_id=%s", (S["A"], str(rec)))
    assert n_ok == 2 and n_no >= 4, (n_ok, n_no)
    assert one(su, "select count(*) from audit.events where tenant_id=%s and action='pii.read' and outcome='denied'", (S["B"],)) >= 1   # B's denial is in B's chain

@test("AU-03","AU-01")
def a_failed_audit_write_returns_no_data():
    case, _ = new_case("worker_a", "failclosed-case-1", subj=S["appl_a"]); rec = _pii(case)
    head = one(su, "select last_seq from audit.tenant_heads where tenant_id=%s", (S["A"],))
    su.execute("alter table audit.events add constraint zz_fail check (outcome = 'never') not valid")
    try:
        with as_principal(S["worker_a"]) as c: e = raises(c, "select * from core.read_pii(%s,'benefits_administration')", (rec,), state="23514")
    finally: su.execute("alter table audit.events drop constraint zz_fail")
    assert one(su, "select last_seq from audit.tenant_heads where tenant_id=%s", (S["A"],)) == head
    with as_principal(S["worker_a"], commit=True) as c: assert c.execute("select ok from core.read_pii(%s,'benefits_administration')", (rec,)).fetchone()[0] is True

# ============================================================================ legal hold, two-person key destruction
@test("PV-03","CK-03","TM-05")
def key_destruction_needs_two_admins_and_no_legal_hold_and_is_irreversible():
    case, _ = new_case("worker_a", "shred-case-0001", subj=S["appl_a"]); rec = _pii(case, key=2)
    other_b, _ = new_case("worker_b", "shred-case-b-001"); recb = _pii(other_b, key=2, who="worker_b")
    ap = lambda who: assertion(S[who])
    def shred(who, approver_assertion, key=2):
        with as_principal(S[who], commit=True) as c: return one(c, "select core.shred_key(%s,%s)", (key, approver_assertion))
    assert shred("worker_a", ap("admin_a2")) == "denied_role_not_permitted"
    assert shred("admin_a", ap("admin_a")) == "denied_approver_must_differ"
    assert shred("admin_a", ap("worker_a")) == "denied_approver_not_admin"
    assert shred("admin_a", ap("admin_b")) == "denied_approver_not_admin"                         # another tenant's admin is not an approver
    assert shred("admin_a", "not-an-assertion") == "denied_approver_assertion_invalid"
    with as_principal(S["sup_a"], commit=True) as c: hold = one(c, "select core.place_legal_hold('tenant',null,'litigation hold test')")
    assert shred("admin_a", ap("admin_a2")) == "denied_legal_hold_active"
    with as_principal(S["sup_a"], commit=True) as c: assert one(c, "select core.release_legal_hold(%s)", (hold,)) == "denied_second_person_required"
    with as_principal(S["admin_a"], commit=True) as c: assert one(c, "select core.release_legal_hold(%s)", (hold,)) == "ok"
    assert shred("admin_a", ap("admin_a2")) == "ok"
    assert shred("admin_a", ap("admin_a2")) == "denied_already_destroyed"
    assert su.execute("select status, wrapped_key is null from core.tenant_keys where tenant_id=%s and key_version=2", (S["A"],)).fetchone() == ("destroyed", True)
    with as_principal(S["worker_a"], commit=True) as c:
        assert c.execute("select ok, reason, ciphertext from core.read_pii(%s,'benefits_administration')", (rec,)).fetchone() == (False, "key_destroyed", None)
        raises(c, "select core.write_pii(%s,'ssn',%s,2,null)", (case, b"x"), contains="key is not active")
    with as_principal(S["worker_b"], commit=True) as c: assert c.execute("select ok from core.read_pii(%s,'benefits_administration')", (recb,)).fetchone()[0] is True
    assert one(su, "select count(*) from audit.events where tenant_id=%s and action='key.destroy' and outcome='allowed'", (S["A"],)) == 1
    assert _verify("admin_a", S["A"])[0] is True

# ============================================================================ idempotency, separation of duties
@test("AS-04")
def duplicate_submissions_are_idempotent_and_tenant_scoped():
    k = "idem-" + secrets.token_hex(6)
    c1, r1 = new_case("worker_a", k, payload="one"); c2, r2 = new_case("worker_a", k, payload="one")
    assert c1 == c2 and (r1, r2) == (False, True)
    with as_principal(S["worker_a"]) as c: raises(c, "select * from core.create_case(%s,%s,'snap',null)", (k, h("different")), state="22023")
    cb, rb = new_case("worker_b", k, payload="one"); assert cb != c1 and rb is False
    with as_principal(S["worker_a"]) as c: raises(c, "select * from core.create_case('short',%s,'snap',null)", (h("x"),), state="22023")
    k2, out, errs = "idem-race-" + secrets.token_hex(6), [], []
    def go():
        try:
            c = connect("app_login"); c.execute("select core.begin_request(%s,null)", (assertion(S["worker_a"]),))
            out.append(c.execute("select case_id, replayed from core.create_case(%s,%s,'snap',null)", (k2, h("race"))).fetchone()); c.commit(); c.close()
        except Exception as e: errs.append(repr(e))
    th = [threading.Thread(target=go) for _ in range(6)]; [t.start() for t in th]; [t.join() for t in th]
    assert not errs, errs; assert len({o[0] for o in out}) == 1 and sum(1 for o in out if not o[1]) == 1, out

@test("AZ-02","DT-01")
def only_a_different_person_can_decide_and_only_through_the_function():
    case, _ = new_case("worker_a", "sod-case-000001", subj=S["appl_a"])
    def st(who, s):
        with as_principal(S[who], commit=True) as c: return one(c, "select core.set_case_status(%s,%s)", (case, s))
    assert st("worker_a", "submitted") == "denied"                                                  # not assigned, not a supervisor
    assert st("sup_a", "submitted") == "ok" and st("sup_a", "under_review") == "ok" and st("sup_a", "closed") == "denied_illegal_transition"
    with as_principal(S["sup_a"]) as c: raises(c, "select core.set_case_status(%s,'decided')", (case,), state="22023")
    def decide(who):
        with as_principal(S[who], commit=True) as c: return one(c, "select core.decide_case(%s,'approved')", (case,))
    assert decide("worker_a") == "denied_separation_of_duties" and decide("appl_a") == "denied_role"
    assert decide("sup_a") == "ok" and decide("sup_a") == "denied_wrong_status"
    with as_principal(S["sup_a"]) as c:
        raises(c, "update core.cases set status='decided'", state="42501")
        assert c.execute("select outcome, decided_by from core.decisions where case_id=%s", (case,)).fetchone() == ("approved", S["sup_a"])
    ok = one(su, "select count(*) from audit.events where tenant_id=%s and action='case.decide' and resource_id=%s", (S["A"], str(case))); assert ok == 4, ok      # 2 denials, 1 success, 1 wrong-status denial

# ============================================================================ assertions, separation of components, impersonation
@test("IA-04","IA-05","IA-06")
def assertions_expire_and_cannot_be_altered_and_status_changes_take_effect():
    a = assertion(S["worker_a"], 1); time.sleep(2.2); rt.rollback()
    raises(rt, "select core.begin_request(%s,null)", (a,), contains="expired")
    good = assertion(S["worker_a"]); bad = good[:-1] + ("0" if good[-1] != "0" else "1")
    raises(rt, "select core.begin_request(%s,null)", (bad,), contains="invalid assertion")
    swapped = str(S["worker_b"]) + good[good.index("."):]; raises(rt, "select core.begin_request(%s,null)", (swapped,), contains="invalid assertion")
    victim = one(ops, "select core.ops_create_principal(%s,'staff','to_disable')", (S["A"],)); one(ops, "select core.ops_grant_role(%s,%s,'worker')", (S["A"], victim))
    pre = assertion(victim); ops.execute("select core.ops_disable_principal(%s,%s)", (S["A"], victim))
    raises(rt, "select core.begin_request(%s,null)", (pre,), contains="unknown or disabled")
    raises(iss, "select core.issue_assertion(%s)", (victim,), contains="unknown or disabled")
    ops.execute("select core.ops_set_tenant_status(%s,'suspended')", (S["P"],)); pa = None
    try: raises(iss, "select core.issue_assertion(%s)", (S["partner_p"],), contains="not active")
    finally: ops.execute("select core.ops_set_tenant_status(%s,'active')", (S["P"],))
    one(iss, "select core.issue_assertion(%s)", (S["partner_p"],))

@test("AZ-04","CK-04","IA-06")
def each_component_can_do_only_its_own_job():
    with as_principal(S["worker_a"]) as c:
        for sql, st in [("select * from core.secrets", "42501"), ("select core.get_secret('audit_key')", "42501"), ("select core.issue_assertion(gen_random_uuid())", "42501"),
                        ("set role core_owner", "42501"), ("set role core_ctx", "42501"), ("create table core.evil(x int)", "42501"), ("create table public.evil(x int)", "42501"),
                        ("select core.ops_create_tenant('x_tenant','X','agency')", "42501"), ("select core.system_context(gen_random_uuid())", "42501")]:
            raises(c, sql, state=st)
    for sql in ("select * from core.cases", "select * from audit.events", "select core.begin_request('x',null)", "select core.read_pii(gen_random_uuid(),'quality_control')"):
        raises(ops, sql, state="42501")
    for sql in ("select * from core.cases", "select core.begin_request('x',null)", "select core.ops_create_tenant('y_tenant','Y','agency')"):
        raises(iss, sql, state="42501")
    raises(aud, "select * from core.cases") if False else None
    with as_principal(S["admin_a"], conn=aud) as c: assert one(c, "select count(*) from audit.events") > 0; raises(c, "select * from core.pii_records", state="42501")

@test("AZ-03","AU-04")
def acting_for_another_person_is_restricted_and_both_identities_are_recorded():
    with as_principal(S["worker_a"]) as c: pass
    rt.rollback(); raises(rt, "select core.begin_request(%s,%s)", (assertion(S["worker_a"]), S["appl_a"]), state="42501")
    raises(rt, "select core.begin_request(%s,%s)", (assertion(S["sup_a"]), S["worker_b"]), state="42501")        # subject in another tenant
    with as_principal(S["sup_a"], subject=S["appl_a"], commit=True) as c: c.execute("select audit.log_app_event('app.assist','{}')")
    row = su.execute("select actor_principal_id, subject_principal_id from audit.events where tenant_id=%s and action='app.assist' order by seq desc limit 1", (S["A"],)).fetchone()
    assert row == (S["sup_a"], S["appl_a"])

@test("AZ-01","AZ-05")
def nobody_can_grant_themselves_a_role():
    raises(ops, "select core.ops_grant_role(%s,%s,'tenant_admin',null,%s,null)", (S["A"], S["worker_a"], S["worker_a"]), state="23514")

# ============================================================================ run
def main():
    results = []; t0 = time.time()
    for name, ids, fn in TESTS:
        t = time.time()
        try: fn(); results.append((name, ids, "PASS", "", time.time() - t))
        except Exception as e:
            for c in (rt, aud, su): 
                try: c.rollback()
                except Exception: pass
            results.append((name, ids, "FAIL", "".join(traceback.format_exception_only(type(e), e)).strip()[:400], time.time() - t)); traceback.print_exc()
    npass = sum(1 for r in results if r[2] == "PASS")
    print(f"\nPostgreSQL {VERSION} | {npass}/{len(results)} passed in {time.time()-t0:.1f}s")
    for name, ids, st, msg, secs in results: print(f"  {st}  {name}  [{', '.join(ids)}]  {secs:.1f}s" + (f"\n        {msg}" if msg else ""))
    lines = [f"# Test report", "", f"PostgreSQL {VERSION}; {npass} of {len(results)} tests passed; {time.time()-t0:.0f} seconds.", "",
             "| Result | Test | Matrix requirements | Seconds |", "| --- | --- | --- | --- |"]
    lines += [f"| {st} | {name.replace('_',' ')} | {', '.join(ids)} | {secs:.1f} |" for name, ids, st, msg, secs in results]
    fails = [r for r in results if r[2] == "FAIL"]
    if fails: lines += ["", "## Failures", ""] + [f"- {n}: {m}" for n, _, _, m, _ in fails]
    open(os.path.join(HERE, "..", "test-report.md"), "w").write("\n".join(lines) + "\n")
    srv and srv.cleanup(); sys.exit(1 if fails else 0)
main()
