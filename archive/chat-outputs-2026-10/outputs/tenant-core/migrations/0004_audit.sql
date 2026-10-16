-- 0004: audit. One tamper-evident hash chain per tenant, written only by audit.log_event, never by the
-- application directly. The chain covers EVERY field of the event and is keyed (HMAC) with a secret
-- the application cannot read, so rewriting the table does not let anyone recompute a valid chain.
-- Anchoring audit.head() outside the database (for example in write-once storage) closes the last gap.
set role core_owner;

create table audit.tenant_heads (
  tenant_id uuid primary key references core.tenants(id),
  last_seq bigint not null,
  last_hash bytea not null
);

create table audit.events (
  tenant_id uuid not null references core.tenants(id),
  seq bigint not null,
  occurred_at timestamptz not null,
  actor_principal_id uuid,
  subject_principal_id uuid,
  actor_roles text,
  action text not null,
  resource_type text,
  resource_id text,
  purpose text,
  outcome text not null check (outcome in ('allowed','denied','error')),
  details jsonb not null default '{}'::jsonb,
  prev_hash bytea not null,
  hash bytea not null,
  primary key (tenant_id, seq)
);

create function audit.deny_mutation() returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  raise exception 'audit records are append-only' using errcode = '42501';
end $$;
create trigger events_no_update_delete before update or delete on audit.events
  for each row execute function audit.deny_mutation();
create trigger events_no_truncate before truncate on audit.events
  for each statement execute function audit.deny_mutation();
create trigger heads_no_delete before delete on audit.tenant_heads
  for each row execute function audit.deny_mutation();
create trigger heads_no_truncate before truncate on audit.tenant_heads
  for each statement execute function audit.deny_mutation();

create function audit.canonical(t uuid, s bigint, at timestamptz, actor uuid, subj uuid, roles text,
                                action text, rtype text, rid text, purpose text, outcome text, details jsonb)
returns bytea language sql stable set search_path = pg_catalog as $$
  select convert_to(jsonb_build_object(
    't', t, 's', s, 'at', to_char(at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'a', actor, 'u', subj, 'r', roles, 'act', action, 'rt', rtype, 'rid', rid, 'p', purpose, 'o', outcome, 'd', details
  )::text, 'UTF8')
$$;

create function audit.compute_hash(prev bytea, content bytea) returns bytea
language sql stable set search_path = pg_catalog, core as
$$ select core.hmac_sha256(core.get_secret('audit_key'), prev || content) $$;

-- The only way to write an audit event. Tenant, actor and roles come from the verified context, never from the caller.
create function audit.log_event(p_action text, p_resource_type text, p_resource_id text,
                                p_purpose text, p_outcome text, p_details jsonb default '{}'::jsonb)
returns bigint language plpgsql security definer set search_path = pg_catalog, audit, core, pg_temp as $$
declare
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  subj uuid := core.current_subject_id();
  roles text := core.current_roles_text();
  at timestamptz := clock_timestamp();
  s bigint; h bytea; nh bytea;
begin
  if t is null then raise exception 'audit: no verified tenant context' using errcode = '28000'; end if;
  if p_outcome not in ('allowed','denied','error') then raise exception 'audit: bad outcome' using errcode = '22023'; end if;
  if p_action is null or p_action !~ '^[a-z_]+\.[a-z_.]+$' then raise exception 'audit: bad action name' using errcode = '22023'; end if;
  if p_details is null or jsonb_typeof(p_details) <> 'object' then raise exception 'audit: details must be an object' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_object_keys(p_details) k
              where k <> all (array['reason','case_id','field','key_version','count','request_id','role','code','purpose']))
  then raise exception 'audit: details key not allowed (no free-form data in audit records)' using errcode = '22023'; end if;
  if length(p_details::text) > 2048 then raise exception 'audit: details too large' using errcode = '22023'; end if;

  insert into audit.tenant_heads(tenant_id, last_seq, last_hash)
  values (t, 0, sha256(convert_to('genesis:' || t::text, 'UTF8'))) on conflict (tenant_id) do nothing;
  select last_seq, last_hash into s, h from audit.tenant_heads where tenant_id = t for update;   -- serializes writers per tenant
  s := s + 1;
  nh := audit.compute_hash(h, audit.canonical(t, s, at, actor, subj, roles, p_action, p_resource_type, p_resource_id, p_purpose, p_outcome, p_details));
  insert into audit.events(tenant_id, seq, occurred_at, actor_principal_id, subject_principal_id, actor_roles, action,
                           resource_type, resource_id, purpose, outcome, details, prev_hash, hash)
  values (t, s, at, actor, subj, roles, p_action, p_resource_type, p_resource_id, p_purpose, p_outcome, p_details, h, nh);
  update audit.tenant_heads set last_seq = s, last_hash = nh where tenant_id = t;
  return s;
end $$;

-- Events the application itself may record (login, logout, export...): names must start with 'app.'.
create function audit.log_app_event(p_action text, p_details jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = pg_catalog, audit, core, pg_temp as $$
begin
  if p_action is null or p_action !~ '^app\.[a-z_.]+$' then
    raise exception 'application events must be named app.*' using errcode = '22023';
  end if;
  return audit.log_event(p_action, null, null, null, 'allowed', p_details);
end $$;

create function audit.verify_chain(p_tenant uuid) returns table(ok boolean, bad_seq bigint, problem text)
language plpgsql security definer set search_path = pg_catalog, audit, core, pg_temp as $$
declare ev record; hd record; prev bytea; exp_seq bigint := 1; n bigint := 0; h bytea;
begin
  if p_tenant is distinct from core.current_tenant_id() then
    raise exception 'audit: a chain can only be verified for the current tenant' using errcode = '42501';
  end if;
  prev := sha256(convert_to('genesis:' || p_tenant::text, 'UTF8'));
  for ev in select * from audit.events e where e.tenant_id = p_tenant order by e.seq loop
    if ev.seq <> exp_seq then return query select false, exp_seq, 'sequence gap'::text; return; end if;
    if ev.prev_hash is distinct from prev then return query select false, ev.seq, 'previous-hash mismatch'::text; return; end if;
    h := audit.compute_hash(prev, audit.canonical(ev.tenant_id, ev.seq, ev.occurred_at, ev.actor_principal_id, ev.subject_principal_id,
           ev.actor_roles, ev.action, ev.resource_type, ev.resource_id, ev.purpose, ev.outcome, ev.details));
    if h is distinct from ev.hash then return query select false, ev.seq, 'hash mismatch (content changed)'::text; return; end if;
    prev := ev.hash; exp_seq := exp_seq + 1; n := n + 1;
  end loop;
  select * into hd from audit.tenant_heads where tenant_id = p_tenant;
  if hd.tenant_id is null then
    if n = 0 then return query select true, null::bigint, 'empty'::text; else return query select false, n, 'head missing'::text; end if;
    return;
  end if;
  if hd.last_seq <> n or hd.last_hash is distinct from prev then
    return query select false, n, 'head mismatch (rows removed or head altered)'::text; return;
  end if;
  return query select true, null::bigint, 'ok'::text;
end $$;

-- The current head, to be anchored outside the database on a schedule.
create function audit.head(p_tenant uuid) returns table(last_seq bigint, last_hash bytea)
language plpgsql security definer set search_path = pg_catalog, audit, core, pg_temp as $$
begin
  if p_tenant is distinct from core.current_tenant_id() then
    raise exception 'audit: head only for the current tenant' using errcode = '42501';
  end if;
  return query select h.last_seq, h.last_hash from audit.tenant_heads h where h.tenant_id = p_tenant;
end $$;

reset role;
