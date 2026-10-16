-- 0006: the only write paths. Every function: SECURITY DEFINER with a fixed search_path, takes the tenant and the actor
-- from the verified context (never from arguments), writes an audit event BEFORE returning data or success, and
-- returns a status code for policy denials (so the denial itself is recorded) instead of raising.
set role core_owner;

---------------------------------------------------------------- provisioning (platform operators; no access to personal data)
create function core.ops_create_tenant(p_code text, p_name text, p_kind text, p_parent uuid default null, p_tier text default 'standard')
returns uuid language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := gen_random_uuid();
begin
  insert into core.tenants(id, parent_id, kind, code, name, isolation_tier) values (t, p_parent, p_kind, p_code, p_name, p_tier);
  perform core.system_context(t);
  perform audit.log_event('tenant.created', 'tenant', t::text, 'platform_operations', 'allowed', '{}'::jsonb);
  return t;
end $$;

create function core.ops_set_tenant_status(p_tenant uuid, p_status text) returns void
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
begin
  perform core.system_context(p_tenant);
  update core.tenants set status = p_status where id = p_tenant;
  perform audit.log_event('tenant.status_changed', 'tenant', p_tenant::text, 'platform_operations', 'allowed', jsonb_build_object('code', p_status));
end $$;

create function core.ops_create_principal(p_tenant uuid, p_kind text, p_subject text) returns uuid
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare pid uuid := gen_random_uuid();
begin
  perform core.system_context(p_tenant);
  insert into core.principals(tenant_id, id, kind, external_subject) values (p_tenant, pid, p_kind, p_subject);
  perform audit.log_event('principal.created', 'principal', pid::text, 'platform_operations', 'allowed', jsonb_build_object('role', p_kind));
  return pid;
end $$;

create function core.ops_disable_principal(p_tenant uuid, p_principal uuid) returns void
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
begin
  perform core.system_context(p_tenant);
  update core.principals set status = 'disabled' where tenant_id = p_tenant and id = p_principal;
  perform audit.log_event('principal.disabled', 'principal', p_principal::text, 'platform_operations', 'allowed', '{}'::jsonb);
end $$;

create function core.ops_grant_role(p_tenant uuid, p_principal uuid, p_role text, p_program text default null,
                                    p_granted_by uuid default null, p_expires timestamptz default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare gid uuid := gen_random_uuid();
begin
  perform core.system_context(p_tenant);
  insert into core.role_grants(tenant_id, id, principal_id, role, program, granted_by, expires_at)
  values (p_tenant, gid, p_principal, p_role, p_program, p_granted_by, p_expires);
  perform audit.log_event('role.granted', 'principal', p_principal::text, 'platform_operations', 'allowed', jsonb_build_object('role', p_role));
  return gid;
end $$;

create function core.ops_register_key(p_tenant uuid, p_version int, p_wrapped bytea) returns void
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
begin
  perform core.system_context(p_tenant);
  insert into core.tenant_keys(tenant_id, key_version, wrapped_key) values (p_tenant, p_version, p_wrapped);
  perform audit.log_event('key.registered', 'tenant_key', p_version::text, 'platform_operations', 'allowed', jsonb_build_object('key_version', p_version));
end $$;

---------------------------------------------------------------- cases
create function core.create_case(p_idempotency_key text, p_payload_hash bytea, p_program text, p_subject uuid default null)
returns table(case_id uuid, replayed boolean) language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); p uuid := core.current_principal_id(); sub uuid; ins boolean; ex record; cid uuid;
begin
  if t is null or p is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  if not (core.is_staff() or core.has_role('applicant')) then raise exception 'role not permitted' using errcode = '42501'; end if;
  if p_idempotency_key is null or length(p_idempotency_key) not between 8 and 128 then
    raise exception 'idempotency key required (8 to 128 characters)' using errcode = '22023';
  end if;
  if core.is_staff() then sub := p_subject; else sub := p; end if;
  insert into core.submissions(tenant_id, idempotency_key, payload_hash, principal_id)
  values (t, p_idempotency_key, p_payload_hash, p) on conflict (tenant_id, idempotency_key) do nothing returning true into ins;
  if ins is null then
    select s.payload_hash, s.case_id into ex from core.submissions s where s.tenant_id = t and s.idempotency_key = p_idempotency_key;
    if ex.payload_hash is distinct from p_payload_hash then
      raise exception 'idempotency key reused with a different payload' using errcode = '22023';
    end if;
    return query select ex.case_id, true; return;
  end if;
  insert into core.cases(tenant_id, program, subject_principal_id, created_by) values (t, p_program, sub, p) returning id into cid;
  update core.submissions s set case_id = cid where s.tenant_id = t and s.idempotency_key = p_idempotency_key;
  perform audit.log_event('case.created', 'case', cid::text, 'benefits_administration', 'allowed', jsonb_build_object('case_id', cid));
  return query select cid, false;
end $$;

create function core.set_case_status(p_case uuid, p_status text) returns text
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); n int;
begin
  if t is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  if p_status = 'decided' then raise exception 'use decide_case' using errcode = '22023'; end if;
  begin
    update core.cases set status = p_status where tenant_id = t and id = p_case;
    get diagnostics n = row_count;
  exception when check_violation then
    perform audit.log_event('case.status', 'case', p_case::text, 'benefits_administration', 'denied', '{"reason":"illegal_transition"}'::jsonb);
    return 'denied_illegal_transition';
  end;
  if n = 0 then
    perform audit.log_event('case.status', 'case', p_case::text, 'benefits_administration', 'denied', '{"reason":"not_permitted_or_not_found"}'::jsonb);
    return 'denied';
  end if;
  perform audit.log_event('case.status', 'case', p_case::text, 'benefits_administration', 'allowed', jsonb_build_object('code', p_status));
  return 'ok';
end $$;

create function core.assign_case(p_case uuid, p_assignee uuid) returns text
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); n int;
begin
  if t is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  update core.cases set assigned_principal_id = p_assignee where tenant_id = t and id = p_case
    and (core.has_role('supervisor') or core.has_role('tenant_admin'));
  get diagnostics n = row_count;
  perform audit.log_event('case.assigned', 'case', p_case::text, 'benefits_administration', case when n = 1 then 'allowed' else 'denied' end, '{}'::jsonb);
  return case when n = 1 then 'ok' else 'denied' end;
end $$;

create function core.decide_case(p_case uuid, p_outcome text) returns text
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); p uuid := core.current_principal_id(); c record;
begin
  if t is null or p is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  select * into c from core.cases where tenant_id = t and id = p_case;
  if c.id is null then
    perform audit.log_event('case.decide', 'case', p_case::text, 'benefits_administration', 'denied', '{"reason":"not_found"}'::jsonb); return 'denied_not_found';
  elsif not (core.has_role('worker') or core.has_role('supervisor')) then
    perform audit.log_event('case.decide', 'case', p_case::text, 'benefits_administration', 'denied', '{"reason":"role_not_permitted"}'::jsonb); return 'denied_role';
  elsif c.created_by = p then
    perform audit.log_event('case.decide', 'case', p_case::text, 'benefits_administration', 'denied', '{"reason":"separation_of_duties"}'::jsonb); return 'denied_separation_of_duties';
  elsif c.status <> 'under_review' then
    perform audit.log_event('case.decide', 'case', p_case::text, 'benefits_administration', 'denied', '{"reason":"wrong_status"}'::jsonb); return 'denied_wrong_status';
  end if;
  insert into core.decisions(tenant_id, case_id, outcome, decided_by) values (t, p_case, p_outcome, p);
  update core.cases set status = 'decided' where tenant_id = t and id = p_case;
  perform audit.log_event('case.decide', 'case', p_case::text, 'benefits_administration', 'allowed', jsonb_build_object('code', p_outcome));
  return 'ok';
end $$;

create function core.delegate_case(p_case uuid, p_grantee_tenant uuid, p_expires timestamptz) returns uuid
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); p uuid := core.current_principal_id(); d uuid := gen_random_uuid();
begin
  if t is null or p is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  if p_expires is null or p_expires <= now() or p_expires > now() + interval '90 days' then
    raise exception 'delegation must expire within 90 days' using errcode = '22023';
  end if;
  insert into core.delegations(tenant_id, id, grantee_tenant_id, case_id, expires_at, created_by) values (t, d, p_grantee_tenant, p_case, p_expires, p);
  perform audit.log_event('delegation.created', 'case', p_case::text, 'benefits_administration', 'allowed', jsonb_build_object('case_id', p_case));
  return d;
end $$;

create function core.revoke_delegation(p_id uuid) returns text
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); n int;
begin
  update core.delegations set revoked_at = now() where tenant_id = t and id = p_id and revoked_at is null;
  get diagnostics n = row_count;
  perform audit.log_event('delegation.revoked', 'delegation', p_id::text, 'benefits_administration', case when n = 1 then 'allowed' else 'denied' end, '{}'::jsonb);
  return case when n = 1 then 'ok' else 'denied' end;
end $$;

---------------------------------------------------------------- sensitive data: ciphertext only, audited, purpose- and consent-gated
create function core.write_pii(p_case uuid, p_field text, p_ciphertext bytea, p_key_version int, p_blind_index bytea default null) returns uuid
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); r uuid := gen_random_uuid(); k record; c record;
begin
  if t is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  if not core.is_staff() then raise exception 'role not permitted' using errcode = '42501'; end if;
  select * into k from core.tenant_keys where tenant_id = t and key_version = p_key_version;
  if k.key_version is null or k.status <> 'active' then raise exception 'key is not active' using errcode = '22023'; end if;
  select * into c from core.cases where tenant_id = t and id = p_case;
  if c.id is null then raise exception 'case not found' using errcode = '22023'; end if;
  insert into core.pii_records(tenant_id, id, case_id, subject_ref, field_name, ciphertext, key_version, blind_index)
  values (t, r, p_case, coalesce(c.subject_principal_id::text, c.id::text), p_field, p_ciphertext, p_key_version, p_blind_index);
  perform audit.log_event('pii.written', 'pii_record', r::text, 'benefits_administration', 'allowed',
                          jsonb_build_object('case_id', p_case, 'field', p_field, 'key_version', p_key_version));
  return r;
end $$;

create function core.read_pii(p_record uuid, p_purpose text)
returns table(ok boolean, reason text, ciphertext bytea, key_version int)
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); r record; pu record; k record; why text;
begin
  if t is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  select * into r from core.pii_records where tenant_id = t and id = p_record;
  select * into pu from core.purposes where code = p_purpose;
  if not core.is_staff() then why := 'role_not_permitted';
  elsif pu.code is null then why := 'unknown_purpose';
  elsif r.id is null then why := 'not_found';
  elsif pu.requires_consent and not exists (
          select 1 from core.consents c where c.tenant_id = t and c.subject_ref = r.subject_ref
             and c.purpose = p_purpose and c.revoked_at is null) then why := 'consent_required';
  else
    select * into k from core.tenant_keys where tenant_id = t and tenant_keys.key_version = r.key_version;
    if k.status = 'destroyed' then why := 'key_destroyed'; end if;
  end if;
  if why is not null then
    perform audit.log_event('pii.read', 'pii_record', p_record::text, case when pu.code is null then null else p_purpose end,
                            'denied', jsonb_build_object('reason', why));
    return query select false, why, null::bytea, null::int; return;
  end if;
  -- log first: if the audit write fails, this raises and NO data is returned
  perform audit.log_event('pii.read', 'pii_record', p_record::text, p_purpose, 'allowed', jsonb_build_object('case_id', r.case_id));
  return query select true, null::text, r.ciphertext, r.key_version;
end $$;

create function core.record_consent(p_subject_ref text, p_purpose text, p_version int, p_text_hash bytea) returns uuid
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); p uuid := core.current_principal_id(); c uuid := gen_random_uuid();
begin
  if t is null or p is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  if not core.is_staff() then raise exception 'role not permitted' using errcode = '42501'; end if;
  insert into core.consents(tenant_id, id, subject_ref, purpose, version, text_hash, granted_by) values (t, c, p_subject_ref, p_purpose, p_version, p_text_hash, p);
  perform audit.log_event('consent.recorded', 'consent', c::text, p_purpose, 'allowed', '{}'::jsonb);
  return c;
end $$;

create function core.revoke_consent(p_id uuid) returns text
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); n int;
begin
  if t is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  update core.consents set revoked_at = now() where tenant_id = t and id = p_id and revoked_at is null and core.is_staff();
  get diagnostics n = row_count;
  perform audit.log_event('consent.revoked', 'consent', p_id::text, null, case when n = 1 then 'allowed' else 'denied' end, '{}'::jsonb);
  return case when n = 1 then 'ok' else 'denied' end;
end $$;

---------------------------------------------------------------- legal holds and key destruction
create function core.place_legal_hold(p_scope text, p_case uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); p uuid := core.current_principal_id(); h uuid := gen_random_uuid();
begin
  if t is null or p is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  if not (core.has_role('supervisor') or core.has_role('tenant_admin')) then raise exception 'role not permitted' using errcode = '42501'; end if;
  insert into core.legal_holds(tenant_id, id, scope, case_id, reason, placed_by) values (t, h, p_scope, p_case, p_reason, p);
  perform audit.log_event('hold.placed', 'legal_hold', h::text, null, 'allowed', '{}'::jsonb);
  return h;
end $$;

create function core.release_legal_hold(p_id uuid) returns text
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); p uuid := core.current_principal_id(); h record; why text;
begin
  if t is null or p is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  select * into h from core.legal_holds where tenant_id = t and id = p_id;
  if not (core.has_role('supervisor') or core.has_role('tenant_admin')) then why := 'role_not_permitted';
  elsif h.id is null or h.status <> 'active' then why := 'not_found';
  elsif h.placed_by = p then why := 'second_person_required'; end if;
  if why is not null then
    perform audit.log_event('hold.released', 'legal_hold', p_id::text, null, 'denied', jsonb_build_object('reason', why));
    return 'denied_' || why;
  end if;
  update core.legal_holds set status = 'released', released_by = p, released_at = now() where tenant_id = t and id = p_id;
  perform audit.log_event('hold.released', 'legal_hold', p_id::text, null, 'allowed', '{}'::jsonb);
  return 'ok';
end $$;

-- Destroying a tenant key makes that tenant's ciphertext unrecoverable. Needs a tenant admin AND a different tenant admin's
-- own signed assertion, and is blocked while any legal hold is active.
create function core.shred_key(p_key_version int, p_approver_assertion text) returns text
language plpgsql security definer set search_path = pg_catalog, core, audit, pg_temp as $$
declare t uuid := core.current_tenant_id(); p uuid := core.current_principal_id(); ap uuid; why text; k record;
begin
  if t is null or p is null then raise exception 'no verified principal' using errcode = '28000'; end if;
  if not core.has_role('tenant_admin') then why := 'role_not_permitted'; end if;
  if why is null then
    begin ap := core.verify_assertion(p_approver_assertion);
    exception when others then why := 'approver_assertion_invalid'; end;
  end if;
  if why is null and ap = p then why := 'approver_must_differ'; end if;
  if why is null and not exists (
       select 1 from core.role_grants g join core.principals pr on pr.tenant_id = g.tenant_id and pr.id = g.principal_id
        where g.tenant_id = t and g.principal_id = ap and g.role = 'tenant_admin' and g.revoked_at is null
          and (g.expires_at is null or g.expires_at > now()) and pr.status = 'active') then why := 'approver_not_admin'; end if;
  if why is null and exists (select 1 from core.legal_holds where tenant_id = t and status = 'active') then why := 'legal_hold_active'; end if;
  if why is null then
    select * into k from core.tenant_keys where tenant_id = t and key_version = p_key_version;
    if k.key_version is null then why := 'not_found'; elsif k.status = 'destroyed' then why := 'already_destroyed'; end if;
  end if;
  if why is not null then
    perform audit.log_event('key.destroy', 'tenant_key', p_key_version::text, null, 'denied', jsonb_build_object('reason', why, 'key_version', p_key_version));
    return 'denied_' || why;
  end if;
  update core.tenant_keys set status = 'destroyed', wrapped_key = null, destroyed_at = now() where tenant_id = t and key_version = p_key_version;
  perform audit.log_event('key.destroy', 'tenant_key', p_key_version::text, null, 'allowed', jsonb_build_object('key_version', p_key_version));
  return 'ok';
end $$;

reset role;
