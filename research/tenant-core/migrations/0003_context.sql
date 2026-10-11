-- 0003: verified request context.
-- Why: Row-level security keyed on a plain session setting can be defeated by anything that can run
-- set_config(). Here the context is a text value plus a keyed MAC computed with a secret that only the
-- core_ctx role can read. A forged or edited context fails verification and means "no tenant" (no rows).
-- The authentication service (core_issuer) mints short-lived signed assertions; the application can only
-- present them to core.begin_request(). The application therefore cannot choose its own tenant or principal.
set role core_owner;

create function core.hmac_sha256(k bytea, m bytea) returns bytea
language plpgsql immutable set search_path = pg_catalog as $$
declare kk bytea; ipad bytea; opad bytea; i int; b int;
begin
  if length(k) > 64 then kk := sha256(k); else kk := k; end if;
  kk := kk || decode(repeat('00', 64 - length(kk)), 'hex');
  ipad := decode(repeat('00', 64), 'hex'); opad := ipad;
  for i in 0..63 loop
    b := get_byte(kk, i);
    ipad := set_byte(ipad, i, b # 54);   -- 0x36
    opad := set_byte(opad, i, b # 92);   -- 0x5c
  end loop;
  return sha256(opad || sha256(ipad || m));
end $$;

-- core_ctx-owned functions are created while acting as core_ctx (a non-superuser migrator cannot change owners)
grant create on schema core to core_ctx;
reset role;
set role core_ctx;

create function core.get_secret(p_name text) returns bytea
language sql stable security definer set search_path = pg_catalog, core as
$$ select value from core.secrets where name = p_name $$;

create function core.ctx_text() returns text
language plpgsql stable security definer set search_path = pg_catalog, core, pg_temp as $$
declare c text := current_setting('app.ctx', true); m text := current_setting('app.ctx_mac', true); k bytea;
begin
  if c is null or c = '' or m is null or m = '' then return null; end if;
  select value into k from core.secrets where name = 'ctx_mac_key';
  if encode(core.hmac_sha256(k, convert_to(c, 'UTF8')), 'hex') is distinct from m then return null; end if;
  if extract(epoch from now())::bigint >= split_part(c, '|', 5)::bigint then return null; end if;
  return c;
end $$;

reset role;
set role core_owner;

create function core.current_tenant_id() returns uuid language sql stable as
$$ select nullif(split_part(core.ctx_text(), '|', 1), '')::uuid $$;
create function core.current_principal_id() returns uuid language sql stable as
$$ select nullif(split_part(core.ctx_text(), '|', 2), '')::uuid $$;
create function core.current_subject_id() returns uuid language sql stable as
$$ select nullif(split_part(core.ctx_text(), '|', 3), '')::uuid $$;
create function core.current_roles_text() returns text language sql stable as
$$ select nullif(split_part(core.ctx_text(), '|', 4), '') $$;
create function core.current_roles() returns text[] language sql stable as
$$ select coalesce(string_to_array(core.current_roles_text(), ','), '{}'::text[]) $$;
create function core.has_role(p_role text) returns boolean language sql stable as
$$ select p_role = any(core.current_roles()) $$;
create function core.is_staff() returns boolean language sql stable as
$$ select core.current_roles() && array['worker','supervisor','qc_reviewer','tenant_admin']::text[] $$;

reset role;
set role core_ctx;

-- Mint a signed assertion for an authenticated principal. Called only by the authentication service.
create function core.issue_assertion(p_principal uuid, p_ttl_seconds int default 300) returns text
language plpgsql security definer set search_path = pg_catalog, core, pg_temp as $$
declare t uuid; ts text; exp_ts bigint; body text; k bytea;
begin
  if p_ttl_seconds is null or p_ttl_seconds < 1 or p_ttl_seconds > 900 then
    raise exception 'assertion lifetime must be 1 to 900 seconds' using errcode = '22023';
  end if;
  select p.tenant_id into t from core.principals p where p.id = p_principal and p.status = 'active';
  if t is null then raise exception 'unknown or disabled principal' using errcode = '28000'; end if;
  select status into ts from core.tenants where id = t;
  if ts is distinct from 'active' then raise exception 'tenant is not active' using errcode = '28000'; end if;
  exp_ts := extract(epoch from clock_timestamp())::bigint + p_ttl_seconds;
  body := p_principal::text || '.' || exp_ts::text;
  select value into k from core.secrets where name = 'assertion_key';
  return body || '.' || encode(core.hmac_sha256(k, convert_to(body, 'UTF8')), 'hex');
end $$;

create function core.verify_assertion(p_assertion text) returns uuid
language plpgsql stable security definer set search_path = pg_catalog, core, pg_temp as $$
declare parts text[]; k bytea; body text;
begin
  parts := string_to_array(coalesce(p_assertion, ''), '.');
  if array_length(parts, 1) is distinct from 3 then raise exception 'invalid assertion' using errcode = '28000'; end if;
  body := parts[1] || '.' || parts[2];
  select value into k from core.secrets where name = 'assertion_key';
  if encode(core.hmac_sha256(k, convert_to(body, 'UTF8')), 'hex') is distinct from parts[3] then
    raise exception 'invalid assertion' using errcode = '28000';
  end if;
  if extract(epoch from now())::bigint >= parts[2]::bigint then
    raise exception 'assertion expired' using errcode = '28000';
  end if;
  return parts[1]::uuid;
end $$;

-- Start a request: verify the assertion, load tenant and roles from the database, and install a signed context.
-- Call inside a transaction. The context lasts until the transaction ends (safe with transaction-pooling).
create function core.begin_request(p_assertion text, p_subject uuid default null) returns void
language plpgsql security definer set search_path = pg_catalog, core, pg_temp as $$
declare pid uuid; t uuid; ts text; roles text; ctx text; k bytea; exp_ts bigint; subj_ok boolean;
begin
  pid := core.verify_assertion(p_assertion);
  exp_ts := split_part(p_assertion, '.', 2)::bigint;
  select p.tenant_id into t from core.principals p where p.id = pid and p.status = 'active';
  if t is null then raise exception 'unknown or disabled principal' using errcode = '28000'; end if;
  select status into ts from core.tenants where id = t;
  if ts is distinct from 'active' then raise exception 'tenant is not active' using errcode = '28000'; end if;
  select string_agg(distinct g.role, ',' order by g.role) into roles
    from core.role_grants g
   where g.principal_id = pid and g.tenant_id = t and g.revoked_at is null
     and (g.expires_at is null or g.expires_at > now());
  if p_subject is not null then
    if roles is null or not (string_to_array(roles, ',') && array['supervisor','tenant_admin']) then
      raise exception 'not permitted to act for another principal' using errcode = '42501';
    end if;
    select true into subj_ok from core.principals s where s.id = p_subject and s.tenant_id = t and s.status = 'active';
    if subj_ok is null then raise exception 'subject is not an active principal of this tenant' using errcode = '42501'; end if;
  end if;
  ctx := t::text || '|' || pid::text || '|' || coalesce(p_subject::text, '') || '|' || coalesce(roles, '') || '|' || exp_ts::text;
  select value into k from core.secrets where name = 'ctx_mac_key';
  perform set_config('app.ctx', ctx, true);
  perform set_config('app.ctx_mac', encode(core.hmac_sha256(k, convert_to(ctx, 'UTF8')), 'hex'), true);
end $$;

-- Internal use by provisioning functions: a one-minute system context for one tenant (role 'system', no principal).
create function core.system_context(p_tenant uuid) returns void
language plpgsql security definer set search_path = pg_catalog, core, pg_temp as $$
declare ctx text; k bytea;
begin
  ctx := p_tenant::text || '|' || '' || '|' || '' || '|system|' || (extract(epoch from clock_timestamp())::bigint + 60)::text;
  select value into k from core.secrets where name = 'ctx_mac_key';
  perform set_config('app.ctx', ctx, true);
  perform set_config('app.ctx_mac', encode(core.hmac_sha256(k, convert_to(ctx, 'UTF8')), 'hex'), true);
end $$;

reset role;
set role core_owner;

-- Secrets: generated inside the database; never returned to any application role.
insert into core.secrets(name, value)
select n, decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex')
from unnest(array['ctx_mac_key','assertion_key','audit_key']) as n
on conflict (name) do nothing;

revoke create on schema core from core_ctx;
grant select on core.secrets, core.tenants, core.principals, core.role_grants to core_ctx;
reset role;
