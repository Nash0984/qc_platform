"""Apply the migrations in order, each file in its own transaction. Creates schema, roles and security objects only; inserts no data
except the two configuration sets the design needs: the purpose list (5 rows) and three generated signing secrets.
Usage: TENANT_CORE_DSN="postgresql://user:password@host/db?sslmode=require" python tools/apply_migrations.py"""
import os, sys, hashlib, psycopg
HERE = os.path.dirname(os.path.abspath(__file__)); MIG = os.path.join(HERE, "..", "migrations")
dsn = os.environ.get("TENANT_CORE_DSN")
if not dsn: sys.exit("set TENANT_CORE_DSN")
with psycopg.connect(dsn, autocommit=True) as c:
    who = c.execute("select session_user, current_database(), version()").fetchone()
    print(f"connected as {who[0]} to {who[1]} | {who[2][:40]}")
    for f in sorted(x for x in os.listdir(MIG) if x.endswith(".sql")):
        sql = open(os.path.join(MIG, f), encoding="utf-8").read()
        try:
            c.execute("begin"); c.execute(sql); c.execute("commit")
            print(f"  applied {f}  sha256:{hashlib.sha256(sql.encode()).hexdigest()[:12]}")
        except Exception as e:
            try: c.execute("rollback")
            except Exception: pass
            c.execute("reset role")
            sys.exit(f"  FAILED {f}: {str(e).strip()[:400]}")
print("done")
