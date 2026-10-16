-- 0001: roles and schemas. Run once per cluster as a role that can create roles.
-- Design rule: no role used by the application (or by functions) has BYPASSRLS or superuser.
do $$
declare r text;
begin
  foreach r in array array['core_owner','core_ctx','core_runtime','core_issuer','core_auditor','core_ops'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls', r);
    end if;
  end loop;
end $$;

-- core_owner : owns tables and most functions; used only as the owner of SECURITY DEFINER code
-- core_ctx   : owns the context/secret functions; the only role that can read core.secrets
-- core_runtime : the application's database role (group role; login roles are members)
-- core_issuer  : the authentication service's role; can only mint short-lived assertions
-- core_auditor : reads one tenant's audit chain and verifies it
-- core_ops     : platform operators; can run provisioning functions, cannot read tenant data

-- A role that creates roles receives only ADMIN OPTION on them (PostgreSQL 16+). The migrating role must be able to
-- SET ROLE to the two owner roles, so grant that explicitly. (Works for superusers too.)
do $$
declare r text;
begin
  foreach r in array array['core_owner','core_ctx'] loop
    execute format('grant %I to %I with set true, inherit false', r, session_user);
  end loop;
end $$;

create schema if not exists core  authorization core_owner;
create schema if not exists audit authorization core_owner;
set role core_owner;
revoke all on schema core  from public;
revoke all on schema audit from public;
grant usage on schema core  to core_ctx, core_runtime, core_issuer, core_auditor, core_ops;
grant usage on schema audit to core_runtime, core_auditor, core_ops;
reset role;
