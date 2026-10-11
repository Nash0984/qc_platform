-- 0007: execution privileges. Nothing is executable by PUBLIC; each role gets exactly what it needs.
-- Grants are issued as the owner of each function (core_owner, or core_ctx for the context and secret functions).

set role core_owner;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('core','audit') and p.proowner = 'core_owner'::regrole loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;

-- context accessors are used inside row-level-security policies, so every role that reads tables needs them
grant execute on function core.current_tenant_id(), core.current_principal_id(), core.current_subject_id(),
  core.current_roles_text(), core.current_roles(), core.has_role(text), core.is_staff()
  to core_runtime, core_auditor, core_ops, core_owner, core_ctx;
grant execute on function core.hmac_sha256(bytea, bytea) to core_owner, core_ctx;

grant execute on function core.create_case(text, bytea, text, uuid), core.set_case_status(uuid, text), core.assign_case(uuid, uuid),
  core.decide_case(uuid, text), core.delegate_case(uuid, uuid, timestamptz), core.revoke_delegation(uuid),
  core.write_pii(uuid, text, bytea, int, bytea), core.read_pii(uuid, text), core.record_consent(text, text, int, bytea),
  core.revoke_consent(uuid), core.place_legal_hold(text, uuid, text), core.release_legal_hold(uuid), core.shred_key(int, text)
  to core_runtime;
grant execute on function audit.log_app_event(text, jsonb) to core_runtime;
grant execute on function audit.verify_chain(uuid), audit.head(uuid) to core_auditor;

grant execute on function core.ops_create_tenant(text, text, text, uuid, text), core.ops_set_tenant_status(uuid, text),
  core.ops_create_principal(uuid, text, text), core.ops_disable_principal(uuid, uuid),
  core.ops_grant_role(uuid, uuid, text, text, uuid, timestamptz), core.ops_register_key(uuid, int, bytea) to core_ops;

-- audit internals: executable only by the code that owns them
grant execute on function audit.log_event(text, text, text, text, text, jsonb), audit.compute_hash(bytea, bytea),
  audit.canonical(uuid, bigint, timestamptz, uuid, uuid, text, text, text, text, text, text, jsonb) to core_owner;
grant execute on function audit.deny_mutation() to core_owner;
reset role;

set role core_ctx;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname in ('core','audit') and p.proowner = 'core_ctx'::regrole loop
    execute format('revoke all on function %s from public', f.sig);
  end loop;
end $$;
grant execute on function core.ctx_text() to core_runtime, core_auditor, core_ops, core_owner, core_ctx;
grant execute on function core.begin_request(text, uuid) to core_runtime, core_auditor;
grant execute on function core.issue_assertion(uuid, int) to core_issuer;
grant execute on function core.get_secret(text), core.verify_assertion(text), core.system_context(uuid) to core_owner;
reset role;
