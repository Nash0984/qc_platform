-- 0002: tenancy tables. Every tenant-owned table has tenant_id NOT NULL, and every reference between
-- tenant-owned tables is a COMPOSITE foreign key that includes tenant_id, so a row can never point at
-- another tenant's row.
set role core_owner;

create table core.tenants (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references core.tenants(id),
  kind text not null check (kind in ('jurisdiction','agency','office','partner')),
  code text not null unique check (code ~ '^[a-z0-9][a-z0-9_-]{1,62}$'),
  name text not null,
  status text not null default 'active' check (status in ('active','suspended','offboarding','closed')),
  isolation_tier text not null default 'standard' check (isolation_tier in ('standard','restricted')),
  created_at timestamptz not null default now()
);

create table core.secrets (
  name text primary key,
  value bytea not null,
  created_at timestamptz not null default now()
);

create table core.purposes (
  code text primary key,
  requires_consent boolean not null,
  description text not null
);
insert into core.purposes(code, requires_consent, description) values
  ('benefits_administration', false, 'Administering a benefits program for the applicant'),
  ('tax_preparation',         false, 'Preparing and filing the taxpayer''s return'),
  ('benefits_referral_from_tax', true, 'Using tax-preparation data to refer the taxpayer to benefits (IRC 7216 consent)'),
  ('quality_control',         false, 'Program quality control review'),
  ('platform_operations',     false, 'Platform provisioning and maintenance without access to personal data');

create table core.principals (
  tenant_id uuid not null references core.tenants(id),
  id uuid not null default gen_random_uuid(),
  kind text not null check (kind in ('staff','applicant','partner_user','service')),
  external_subject text not null,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (id),
  unique (tenant_id, external_subject)
);

create table core.role_grants (
  tenant_id uuid not null,
  id uuid primary key default gen_random_uuid(),
  principal_id uuid not null,
  role text not null check (role in ('applicant','worker','supervisor','qc_reviewer','tenant_admin','partner_user')),
  program text,
  granted_by uuid,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, principal_id) references core.principals(tenant_id, id),
  foreign key (tenant_id, granted_by)   references core.principals(tenant_id, id),
  check (granted_by is null or granted_by <> principal_id)      -- nobody grants themselves a role
);
create index on core.role_grants (principal_id) where revoked_at is null;

create table core.cases (
  tenant_id uuid not null references core.tenants(id),
  id uuid not null default gen_random_uuid(),
  program text not null,
  status text not null default 'draft' check (status in ('draft','submitted','under_review','decided','closed')),
  data_class text not null default 'pii' check (data_class in ('pii','phi','fti','public')),
  subject_principal_id uuid,
  assigned_principal_id uuid,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, subject_principal_id)  references core.principals(tenant_id, id),
  foreign key (tenant_id, assigned_principal_id) references core.principals(tenant_id, id),
  foreign key (tenant_id, created_by)            references core.principals(tenant_id, id)
);

create table core.delegations (          -- a partner tenant is allowed to READ one case until expiry
  tenant_id uuid not null,
  id uuid primary key default gen_random_uuid(),
  grantee_tenant_id uuid not null references core.tenants(id),
  case_id uuid not null,
  scope text not null default 'read' check (scope = 'read'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null,
  foreign key (tenant_id, case_id)    references core.cases(tenant_id, id),
  foreign key (tenant_id, created_by) references core.principals(tenant_id, id),
  check (tenant_id <> grantee_tenant_id)
);

create table core.decisions (            -- the accountable human decision; computed results are not decisions
  tenant_id uuid not null,
  id uuid not null default gen_random_uuid(),
  case_id uuid not null,
  outcome text not null check (outcome in ('approved','denied','pended')),
  decided_by uuid not null,
  decided_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, case_id),
  foreign key (tenant_id, case_id)    references core.cases(tenant_id, id),
  foreign key (tenant_id, decided_by) references core.principals(tenant_id, id)
);

create table core.tenant_keys (          -- per-tenant data keys; the wrapped key comes from the key service
  tenant_id uuid not null references core.tenants(id),
  key_version int not null check (key_version > 0),
  wrapped_key bytea,
  status text not null default 'active' check (status in ('active','retired','destroyed')),
  created_at timestamptz not null default now(),
  destroyed_at timestamptz,
  primary key (tenant_id, key_version),
  check ((status = 'destroyed') = (wrapped_key is null))
);

create table core.pii_records (          -- ciphertext only; encryption happens in the application with the tenant key
  tenant_id uuid not null,
  id uuid not null default gen_random_uuid(),
  case_id uuid not null,
  subject_ref text not null,
  field_name text not null check (field_name in ('ssn','date_of_birth','address','income','document_text')),
  ciphertext bytea not null,
  key_version int not null,
  blind_index bytea,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, case_id)     references core.cases(tenant_id, id),
  foreign key (tenant_id, key_version) references core.tenant_keys(tenant_id, key_version)
);
create index on core.pii_records (tenant_id, blind_index) where blind_index is not null;

create table core.consents (
  tenant_id uuid not null references core.tenants(id),
  id uuid primary key default gen_random_uuid(),
  subject_ref text not null,
  purpose text not null references core.purposes(code),
  version int not null,
  text_hash bytea not null,
  granted_by uuid not null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  foreign key (tenant_id, granted_by) references core.principals(tenant_id, id)
);
create index on core.consents (tenant_id, subject_ref, purpose);

create table core.legal_holds (
  tenant_id uuid not null references core.tenants(id),
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('tenant','case')),
  case_id uuid,
  status text not null default 'active' check (status in ('active','released')),
  reason text not null,
  placed_by uuid not null,
  placed_at timestamptz not null default now(),
  released_by uuid,
  released_at timestamptz,
  foreign key (tenant_id, case_id)     references core.cases(tenant_id, id),
  foreign key (tenant_id, placed_by)   references core.principals(tenant_id, id),
  foreign key (tenant_id, released_by) references core.principals(tenant_id, id),
  check ((scope = 'case') = (case_id is not null)),
  check (released_by is null or released_by <> placed_by)       -- release needs a second person
);

create table core.submissions (          -- idempotency for regulated submissions
  tenant_id uuid not null references core.tenants(id),
  idempotency_key text not null,
  payload_hash bytea not null,
  principal_id uuid not null,
  case_id uuid,
  created_at timestamptz not null default now(),
  primary key (tenant_id, idempotency_key),
  foreign key (tenant_id, principal_id) references core.principals(tenant_id, id),
  foreign key (tenant_id, case_id)      references core.cases(tenant_id, id)
);

reset role;
