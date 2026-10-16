-- 0005: row-level security. Every tenant-owned table is ENABLED and FORCED (the table owner is constrained too),
-- and each policy compares tenant_id with the VERIFIED context. No verified context means no rows.
-- (select fn()) makes Postgres evaluate the context once per statement.
-- Application roles get SELECT only; every write goes through the audited functions in 0006.
set role core_owner;

do $$
declare t text;
begin
  foreach t in array array['tenants','secrets','principals','role_grants','cases','delegations','decisions',
                           'tenant_keys','pii_records','consents','legal_holds','submissions'] loop
    execute format('alter table core.%I enable row level security', t);
    execute format('alter table core.%I force row level security', t);
  end loop;
  foreach t in array array['events','tenant_heads'] loop
    execute format('alter table audit.%I enable row level security', t);
    execute format('alter table audit.%I force row level security', t);
  end loop;
end $$;

-- secrets: only core_ctx, nobody else, not even the owner
create policy secrets_ctx on core.secrets for select to core_ctx using (true);

-- tenants
create policy tenants_self   on core.tenants for select using (id = (select core.current_tenant_id()));
create policy tenants_ctx    on core.tenants for select to core_ctx using (true);
create policy tenants_insert on core.tenants for insert to core_owner with check (true);
create policy tenants_update on core.tenants for update using (id = (select core.current_tenant_id()) and (select core.has_role('system')))
                                                      with check (id = (select core.current_tenant_id()));

-- principals
create policy principals_select on core.principals for select
  using (tenant_id = (select core.current_tenant_id()) and ((select core.is_staff()) or (select core.has_role('system')) or id = (select core.current_principal_id())));
create policy principals_ctx    on core.principals for select to core_ctx using (true);
create policy principals_insert on core.principals for insert
  with check (tenant_id = (select core.current_tenant_id()) and ((select core.has_role('tenant_admin')) or (select core.has_role('system'))));
create policy principals_update on core.principals for update
  using (tenant_id = (select core.current_tenant_id()) and ((select core.has_role('tenant_admin')) or (select core.has_role('system'))))
  with check (tenant_id = (select core.current_tenant_id()));

-- role grants
create policy grants_select on core.role_grants for select
  using (tenant_id = (select core.current_tenant_id()) and ((select core.is_staff()) or (select core.has_role('system')) or principal_id = (select core.current_principal_id())));
create policy grants_ctx    on core.role_grants for select to core_ctx using (true);
create policy grants_insert on core.role_grants for insert
  with check (tenant_id = (select core.current_tenant_id()) and ((select core.has_role('tenant_admin')) or (select core.has_role('system'))));
create policy grants_update on core.role_grants for update
  using (tenant_id = (select core.current_tenant_id()) and ((select core.has_role('tenant_admin')) or (select core.has_role('system'))))
  with check (tenant_id = (select core.current_tenant_id()));

-- cases: own tenant (staff see all; applicants see their own), or an unexpired, unrevoked read delegation to the caller's tenant
create policy cases_select on core.cases for select using (
  (tenant_id = (select core.current_tenant_id())
     and ((select core.is_staff()) or subject_principal_id = (select core.current_principal_id()) or created_by = (select core.current_principal_id())))
  or ((select core.has_role('partner_user')) and exists (
        select 1 from core.delegations d
         where d.tenant_id = cases.tenant_id and d.case_id = cases.id
           and d.grantee_tenant_id = (select core.current_tenant_id())
           and d.revoked_at is null and d.expires_at > now()))
);
create policy cases_insert on core.cases for insert with check (
  tenant_id = (select core.current_tenant_id()) and created_by = (select core.current_principal_id())
  and ((select core.is_staff()) or subject_principal_id = (select core.current_principal_id())));
create policy cases_update on core.cases for update
  using (tenant_id = (select core.current_tenant_id())
         and ((select core.has_role('supervisor')) or (select core.has_role('tenant_admin')) or assigned_principal_id = (select core.current_principal_id())))
  with check (tenant_id = (select core.current_tenant_id()));

-- delegations (visible to grantor and grantee tenants; changed only by the grantor's supervisors/admins)
create policy deleg_select on core.delegations for select
  using (tenant_id = (select core.current_tenant_id()) or grantee_tenant_id = (select core.current_tenant_id()));
create policy deleg_insert on core.delegations for insert
  with check (tenant_id = (select core.current_tenant_id()) and created_by = (select core.current_principal_id())
              and ((select core.has_role('supervisor')) or (select core.has_role('tenant_admin'))));
create policy deleg_update on core.delegations for update
  using (tenant_id = (select core.current_tenant_id()) and ((select core.has_role('supervisor')) or (select core.has_role('tenant_admin'))))
  with check (tenant_id = (select core.current_tenant_id()));

-- the rest: tenant match plus role
create policy decisions_select on core.decisions for select using (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()));
create policy decisions_insert on core.decisions for insert with check (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()) and decided_by = (select core.current_principal_id()));

create policy keys_select on core.tenant_keys for select using (tenant_id = (select core.current_tenant_id()) and ((select core.is_staff()) or (select core.has_role('system'))));
create policy keys_insert on core.tenant_keys for insert with check (tenant_id = (select core.current_tenant_id()) and (select core.has_role('system')));
create policy keys_update on core.tenant_keys for update using (tenant_id = (select core.current_tenant_id()) and (select core.has_role('tenant_admin')))
                                                       with check (tenant_id = (select core.current_tenant_id()));

create policy pii_select on core.pii_records for select using (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()));
create policy pii_insert on core.pii_records for insert with check (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()));

create policy consents_select on core.consents for select using (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()));
create policy consents_insert on core.consents for insert with check (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()));
create policy consents_update on core.consents for update using (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()))
                                                       with check (tenant_id = (select core.current_tenant_id()));

create policy holds_select on core.legal_holds for select using (tenant_id = (select core.current_tenant_id()) and (select core.is_staff()));
create policy holds_insert on core.legal_holds for insert with check (tenant_id = (select core.current_tenant_id())
                              and ((select core.has_role('supervisor')) or (select core.has_role('tenant_admin'))));
create policy holds_update on core.legal_holds for update using (tenant_id = (select core.current_tenant_id())
                              and ((select core.has_role('supervisor')) or (select core.has_role('tenant_admin'))))
                                                       with check (tenant_id = (select core.current_tenant_id()));

create policy subs_all on core.submissions for all
  using (tenant_id = (select core.current_tenant_id())) with check (tenant_id = (select core.current_tenant_id()));

-- audit
create policy events_select on audit.events for select using (tenant_id = (select core.current_tenant_id()));
create policy events_insert on audit.events for insert with check (tenant_id = (select core.current_tenant_id()));
create policy heads_all     on audit.tenant_heads for all
  using (tenant_id = (select core.current_tenant_id())) with check (tenant_id = (select core.current_tenant_id()));

-- privileges: read-only for the application on its own tenant's rows; nothing at all on sensitive tables
grant select on core.tenants, core.principals, core.role_grants, core.cases, core.delegations,
                core.decisions, core.consents, core.legal_holds, core.purposes to core_runtime;
grant select on audit.events to core_auditor;
grant select on core.purposes to core_ctx, core_ops;
-- no privileges for application roles on: core.secrets, core.tenant_keys, core.pii_records, core.submissions,
-- audit.tenant_heads. Writes happen only inside the SECURITY DEFINER functions.

-- case lifecycle guard: legal transitions only, immutable identity fields, 'decided' only with a recorded decision
create function core.cases_guard() returns trigger language plpgsql set search_path = pg_catalog, core as $$
begin
  if new.tenant_id <> old.tenant_id or new.id <> old.id or new.created_by <> old.created_by then
    raise exception 'case identity fields are immutable' using errcode = '23514';
  end if;
  if new.status <> old.status then
    if not ((old.status, new.status) in (('draft','submitted'),('submitted','under_review'),('under_review','decided'),('decided','closed'))) then
      raise exception 'illegal case status change % -> %', old.status, new.status using errcode = '23514';
    end if;
    if new.status = 'decided' and not exists (select 1 from core.decisions d where d.tenant_id = new.tenant_id and d.case_id = new.id) then
      raise exception 'a case becomes decided only through a recorded decision' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger cases_guard before update on core.cases for each row execute function core.cases_guard();

reset role;
